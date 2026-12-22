import { createTournament, duplicateTournament, today } from './core/tournament';
import type { Tournament } from './core/types';
import * as storage from './persistence';

export type FileStatus = 'none' | 'saving' | 'saved' | 'error';

/** Le fichier a été modifié ailleurs : à l'utilisateur de choisir la version à garder. */
export interface Conflict {
  handle: FileSystemFileHandle;
  file: storage.FileContent & { tournament: Tournament };
  localDate: number | null;
}

/** Une ligne de « Mes tournois ». */
export interface LibraryEntry {
  handle: FileSystemFileHandle;
  /** `null` : fichier que le navigateur n'autorise pas (encore) à lire. */
  tournament: Tournament | null;
  date: number | null;
  inFolder: boolean;
  current: boolean;
}

/** Tournoi en cours de création ; `source` : tournoi dupliqué. */
export interface Draft {
  name: string;
  date: string;
  source: Tournament | null;
}

type LeaveChoice = 'save' | 'discard' | 'cancel';

/** État global de l'appli. Les vues modifient `app.tournament` directement ; la sauvegarde suit. */
class AppStore {
  tournament = $state<Tournament>(storage.loadLocal() ?? createTournament());

  /** Fichier .json lié, réécrit à chaque modification. */
  fileHandle = $state.raw<FileSystemFileHandle | null>(null);
  /** Fichier retrouvé au lancement mais dont le navigateur redemande l'autorisation d'écriture. */
  pendingHandle = $state.raw<FileSystemFileHandle | null>(null);
  conflict = $state.raw<Conflict | null>(null);
  fileStatus = $state<FileStatus>('none');
  fileError = $state('');
  localOk = $state(true);

  /** Dossier des tournois ; `folderReady` : le navigateur nous autorise à y lire et écrire. */
  folder = $state.raw<FileSystemDirectoryHandle | null>(null);
  folderReady = $state(false);

  /** Écran « Mes tournois ». */
  libraryOpen = $state(false);
  entries = $state.raw<LibraryEntry[]>([]);
  /** Fichiers .json du dossier qui ne sont pas des tournois. */
  ignoredCount = $state(0);
  draft = $state<Draft | null>(null);

  /** Question posée avant de quitter un tournoi qui n'est pas dans un fichier. */
  leaveAnswer = $state.raw<((choice: LeaveChoice) => void) | null>(null);

  #writeTimer: ReturnType<typeof setTimeout> | undefined;
  #writing: Promise<void> = Promise.resolve();
  /** Dernier contenu lu dans le fichier lié ou envoyé vers lui : inutile de le réécrire. */
  #sentJson: string | null = null;
  /** Dernier contenu dont on sait qu'il est dans le fichier, et date du fichier à ce moment. */
  #fileJson: string | null = null;
  #fileDate: number | null = null;

  async init() {
    if (!storage.canUseFileSystem) return;
    const [handle, folder] = await Promise.all([storage.recallHandle(), storage.recallFolder()]);
    if (folder) {
      this.folderReady = await storage.hasWritePermission(folder, false);
      this.folder = folder;
    }
    if (!handle) return;
    if (!(await storage.hasWritePermission(handle, false))) this.pendingHandle = handle;
    else await this.#attach(handle).catch(() => this.#link(null)); // fichier déplacé ou supprimé
  }

  // --- Enregistrement ---

  /** Appelé à chaque modification du tournoi (voir l'effet dans App.svelte). */
  persist(json: string) {
    const fromFile = json === this.#sentJson && this.#fileDate !== null;
    this.localOk = storage.saveLocal(json, fromFile ? this.#fileDate! : Date.now());
    if (!this.fileHandle) return;
    this.#cancelTimer();
    if (json === this.#sentJson) return;
    this.fileStatus = 'saving';
    this.#writeTimer = setTimeout(() => this.#writeNow(), 300);
  }

  #cancelTimer() {
    clearTimeout(this.#writeTimer);
    this.#writeTimer = undefined;
  }

  #writeNow() {
    this.#cancelTimer();
    const handle = this.fileHandle;
    if (!handle) return;
    const json = JSON.stringify(this.tournament);
    this.#sentJson = json;
    this.fileStatus = 'saving';
    this.#writing = this.#writing.then(async () => {
      if (handle !== this.fileHandle) return; // une version différente vient d'être trouvée dans le fichier
      try {
        const changed = await this.#changedElsewhere(handle);
        if (changed) {
          this.#raiseConflict(handle, changed);
          return;
        }
        const date = await storage.writeFile(handle, json);
        this.#known(json, date);
        if (json === this.#sentJson) this.fileStatus = 'saved';
      } catch (e) {
        this.#sentJson = null;
        this.fileStatus = 'error';
        this.fileError = errorMessage(e);
      }
    });
  }

  #known(json: string | null, date: number | null) {
    this.#fileJson = json;
    this.#fileDate = date;
    if (date !== null) storage.rememberFileDate(date);
  }

  /** Version du fichier modifiée depuis notre dernière lecture ou écriture (autre appareil, autre onglet…). */
  async #changedElsewhere(handle: FileSystemFileHandle): Promise<Conflict['file'] | null> {
    if (this.#fileDate === null) return null;
    if ((await handle.getFile()).lastModified === this.#fileDate) return null;
    const file = await storage.readFile(handle);
    return isTournamentFile(file) && file.json !== this.#fileJson ? file : null;
  }

  /** Termine l'écriture en cours, pour ne rien perdre en changeant de tournoi. */
  async #flush() {
    if (this.#writeTimer !== undefined) this.#writeNow();
    await this.#writing;
  }

  /** `known` : contenu actuel du fichier ; absent, le fichier est écrit sans vérification à la prochaine sauvegarde. */
  #link(handle: FileSystemFileHandle | null, known?: storage.FileContent) {
    this.#cancelTimer();
    this.fileHandle = handle;
    this.pendingHandle = null;
    this.conflict = null;
    this.fileStatus = handle ? 'saved' : 'none';
    this.#sentJson = known?.json ?? null;
    this.#known(known?.json ?? null, known?.date ?? null);
    void storage.rememberHandle(handle);
    if (handle) void this.#keepLink([handle]);
  }

  #raiseConflict(handle: FileSystemFileHandle, file: Conflict['file']) {
    this.#link(null);
    void storage.rememberHandle(handle); // la question sera reposée au prochain lancement
    this.conflict = { handle, file, localDate: storage.localDate() };
  }

  /** Relie le tournoi en cours à un fichier qui doit déjà le contenir. */
  async #attach(handle: FileSystemFileHandle) {
    const knownDate = storage.knownFileDate();
    const file = await storage.readFile(handle);
    if (isTournamentFile(file)) {
      if (file.tournament.id !== this.tournament.id) {
        // Le fichier contient un autre tournoi : on ne l'écrase pas.
        this.#link(null);
        return;
      }
      const same = file.json === JSON.stringify(this.tournament);
      // Fichier intact depuis notre dernière écriture : le navigateur a seulement pris de l'avance.
      if (!same && file.date !== knownDate) {
        this.#raiseConflict(handle, file);
        return;
      }
    }
    this.#link(handle, file);
    if (file.json !== JSON.stringify(this.tournament)) this.#writeNow();
  }

  /** Redonne l'autorisation d'écrire dans le fichier retrouvé au lancement. */
  async reconnect() {
    const handle = this.pendingHandle;
    if (!handle) return;
    // Autoriser le dossier suffit pour les fichiers qu'il contient : une seule question au lieu de deux.
    if (this.folder && !this.folderReady && (await this.folder.resolve(handle))) {
      if (!(await this.allowFolder())) return;
    }
    if (!(await storage.hasWritePermission(handle, true))) return;
    await this.#attach(handle);
  }

  forgetPending() {
    this.#link(null);
  }

  keepFileVersion() {
    const c = this.conflict;
    if (c) this.#load(c.handle, c.file);
  }

  keepLocalVersion() {
    const c = this.conflict;
    if (!c) return;
    this.#link(c.handle, c.file);
    this.#writeNow();
  }

  /** Enregistre le tournoi en cours dans un nouveau fichier, puis le tient à jour. */
  async save() {
    if (!this.folder || !this.folderReady) return this.saveAs();
    this.#link(await storage.createFileIn(this.folder, this.tournament));
    this.#writeNow();
  }

  /** Idem, en choisissant le fichier. */
  async saveAs() {
    const handle = await storage.pickSaveFile(this.tournament, this.folder);
    if (!handle) return;
    await this.#flush();
    this.#link(handle);
    this.#writeNow();
  }

  downloadBackup() {
    storage.downloadJson($state.snapshot(this.tournament));
  }

  // --- Dossier et liste des tournois ---

  async chooseFolder() {
    const folder = await storage.pickFolder();
    if (!folder) return;
    this.folder = folder;
    this.folderReady = true;
    void storage.rememberFolder(folder);
    await this.refresh();
    if (this.fileHandle || this.conflict || this.tournament.teams.length === 0) return;
    // Le tournoi en cours rejoint le dossier, sauf s'il s'y trouve déjà.
    const existing = this.entries.find((e) => e.inFolder && e.tournament?.id === this.tournament.id);
    if (existing) await this.#attach(existing.handle);
    else if (!this.pendingHandle) await this.save();
    await this.refresh();
  }

  async allowFolder(): Promise<boolean> {
    if (this.folder) this.folderReady = await storage.hasWritePermission(this.folder, true);
    return this.folderReady;
  }

  /** Relit le dossier et les fichiers ouverts ailleurs. */
  async refresh() {
    if (!storage.canUseFileSystem) return;
    await this.#flush();
    const entries: LibraryEntry[] = [];
    let ignored = 0;
    const current = this.fileHandle ?? this.pendingHandle ?? this.conflict?.handle;
    const add = async (handle: FileSystemFileHandle, inFolder: boolean) => {
      let file: storage.FileContent | null = null;
      if (inFolder || (await storage.hasWritePermission(handle, false))) file = await storage.readFile(handle).catch(() => null);
      if (inFolder && file && !file.tournament) ignored++;
      else entries.push({ handle, tournament: file?.tournament ?? null, date: file?.date ?? null, inFolder, current: !!(await current?.isSameEntry(handle)) });
    };

    if (this.folder && this.folderReady) {
      for (const handle of await storage.jsonFilesIn(this.folder)) await add(handle, true);
    }
    for (const handle of await storage.recallFiles()) {
      if (!(await storage.isDirectlyIn(this.folder, handle))) await add(handle, false);
    }
    this.entries = entries.sort((a, b) => (b.date ?? 0) - (a.date ?? 0));
    this.ignoredCount = ignored;
  }

  /** Garde le lien vers des fichiers situés hors du dossier. */
  async #keepLink(handles: FileSystemFileHandle[]) {
    const files = await storage.recallFiles();
    const before = files.length;
    for (const handle of handles) {
      if (await storage.isDirectlyIn(this.folder, handle)) continue;
      const known = await Promise.all(files.map((f) => f.isSameEntry(handle)));
      if (!known.includes(true)) files.push(handle);
    }
    if (files.length > before) await storage.rememberFiles(files);
  }

  /** Oublie un fichier situé hors du dossier, sans le supprimer. */
  async forgetFile(handle: FileSystemFileHandle) {
    const files = await storage.recallFiles();
    const same = await Promise.all(files.map((f) => f.isSameEntry(handle)));
    await storage.rememberFiles(files.filter((_, i) => !same[i]));
    await this.refresh();
  }

  /** Ouvre un ou plusieurs fichiers. Plusieurs : ils rejoignent seulement la liste. */
  async openFiles() {
    const handles = await storage.pickOpenFiles();
    if (!handles?.length) return;
    if (handles.length === 1) return this.open(handles[0]);
    await this.#keepLink(handles);
    await this.refresh();
  }

  async open(handle: FileSystemFileHandle) {
    if (await this.fileHandle?.isSameEntry(handle)) {
      this.libraryOpen = false;
      return;
    }
    // La demande peut être refusée après une fenêtre de choix : le bandeau « Reprendre » prend alors le relais.
    const writable = await storage.hasWritePermission(handle, true).catch(() => false);
    const file = await storage.readFile(handle).catch((e) => {
      throw new Error(errorMessage(e));
    });
    if (!isTournamentFile(file)) throw new Error("Ce fichier n'est pas une sauvegarde de tournoi valide.");

    if (writable && !this.fileHandle && file.tournament.id === this.tournament.id) {
      await this.#attach(handle); // le même tournoi : on compare les deux versions
    } else {
      if (!(await this.#mayLeave())) return;
      this.#load(handle, file);
      if (!writable) {
        this.fileHandle = null;
        this.fileStatus = 'none';
        this.pendingHandle = handle;
      }
    }
    this.libraryOpen = false;
  }

  #load(handle: FileSystemFileHandle, file: Conflict['file']) {
    this.tournament = file.tournament;
    this.#link(handle, file);
  }

  /** Repli sans File System Access API : ouverture d'un fichier choisi via <input type=file>. */
  async importFile(file: File) {
    const tournament = await storage.readJsonFile(file);
    if (!(await this.#mayLeave())) return;
    this.tournament = tournament;
    this.#link(null);
    this.libraryOpen = false;
  }

  /** Ouvre le formulaire de création, vide ou à partir d'un tournoi existant. */
  startDraft(source: Tournament | null = null) {
    this.draft = { name: source?.name ?? createTournament().name, date: today(), source };
    this.libraryOpen = true;
  }

  async createFromDraft() {
    const draft = $state.snapshot(this.draft) as Draft | null;
    if (!draft || !(await this.#mayLeave())) return;
    this.tournament = draft.source ? duplicateTournament(draft.source, draft.name, draft.date) : createTournament(draft.name, draft.date);
    this.#link(null);
    this.draft = null;
    this.libraryOpen = false;
    if (this.folder && this.folderReady) await this.save();
  }

  /** Avant de remplacer le tournoi en cours : propose de l'enregistrer s'il n'est pas dans un fichier. */
  async #mayLeave(): Promise<boolean> {
    await this.#flush();
    if (this.tournament.teams.length === 0 || (this.fileHandle && this.fileStatus === 'saved')) return true;
    const choice = await new Promise<LeaveChoice>((resolve) => (this.leaveAnswer = resolve));
    this.leaveAnswer = null;
    if (choice !== 'save') return choice === 'discard';
    if (!storage.canUseFileSystem) {
      this.downloadBackup();
      return true;
    }
    if (this.pendingHandle) await this.reconnect();
    else await this.save();
    await this.#flush();
    return !!this.fileHandle && this.fileStatus === 'saved';
  }
}

function isTournamentFile(file: storage.FileContent): file is Conflict['file'] {
  return file.tournament !== null;
}

function errorMessage(e: unknown): string {
  if (e instanceof DOMException && e.name === 'NotFoundError') return 'fichier introuvable : il a été déplacé, renommé ou supprimé';
  if (e instanceof DOMException && e.name === 'NotAllowedError') return "le navigateur n'a pas l'autorisation d'accéder à ce fichier";
  return e instanceof Error ? e.message : String(e);
}

export const app = new AppStore();
