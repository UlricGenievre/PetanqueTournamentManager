/**
 * Sauvegarde du tournoi :
 * - copie de secours systématique dans le navigateur (localStorage) ;
 * - fichier .json sur le disque, réécrit à chaque modification quand le navigateur
 *   le permet (File System Access API : Edge, Chrome), de préférence dans un « dossier des
 *   tournois » choisi une fois, dont le contenu fait la liste « Mes tournois » ;
 * - sinon, téléchargement / ouverture manuels du fichier.
 */
import { parseTournament } from './core/tournament';
import type { Tournament } from './core/types';

const LOCAL_KEY = 'petanque.tournament';
const LOCAL_DATE_KEY = 'petanque.tournament.date';
const FILE_DATE_KEY = 'petanque.file.date';

export function loadLocal(): Tournament | null {
  try {
    const json = localStorage.getItem(LOCAL_KEY);
    return json ? parseTournament(json) : null;
  } catch {
    return null;
  }
}

/** Prévient quand une autre fenêtre de l'appli enregistre le tournoi. */
export function onLocalChange(callback: () => void): () => void {
  // `key` est `null` quand tout le stockage est effacé.
  const listener = (e: StorageEvent) => e.key === LOCAL_KEY && e.newValue !== null && callback();
  window.addEventListener('storage', listener);
  return () => window.removeEventListener('storage', listener);
}

/** `date` : date de la modification, montrée si le fichier et le navigateur diffèrent. */
export function saveLocal(json: string, date: number): boolean {
  try {
    if (localStorage.getItem(LOCAL_KEY) === json) return true;
    localStorage.setItem(LOCAL_KEY, json);
    localStorage.setItem(LOCAL_DATE_KEY, String(date));
    return true;
  } catch {
    return false;
  }
}

function readNumber(key: string): number | null {
  try {
    return Number(localStorage.getItem(key)) || null;
  } catch {
    return null;
  }
}

export const localDate = () => readNumber(LOCAL_DATE_KEY);

/** Date du fichier lié à notre dernière lecture ou écriture : si elle a changé, il a été modifié ailleurs. */
export const knownFileDate = () => readNumber(FILE_DATE_KEY);

export function rememberFileDate(date: number): void {
  try {
    localStorage.setItem(FILE_DATE_KEY, String(date));
  } catch {
    // Sans cette date, on demandera quelle version garder si les contenus diffèrent.
  }
}

// --- Fichier sur disque (File System Access API) ---

export const canUseFileSystem = typeof window !== 'undefined' && 'showSaveFilePicker' in window && 'showOpenFilePicker' in window;

export const canPickFolder = canUseFileSystem && 'showDirectoryPicker' in window;

const PICKER_TYPES = [{ description: 'Tournoi de pétanque', accept: { 'application/json': ['.json'] } }];

export function suggestedFileName(tournament: Tournament): string {
  const slug = tournament.name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^A-Za-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  return `${tournament.date}-${slug || 'tournoi'}.json`;
}

/** `null` si l'utilisateur ferme la fenêtre de choix. */
async function pick<T>(open: () => Promise<T>): Promise<T | null> {
  try {
    return await open();
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') return null;
    throw e;
  }
}

export const pickSaveFile = (tournament: Tournament, startIn?: FileSystemHandle | null) =>
  pick(() =>
    window.showSaveFilePicker({ suggestedName: suggestedFileName(tournament), types: PICKER_TYPES, ...(startIn ? { startIn } : {}) }),
  );

export const pickOpenFiles = () => pick(() => window.showOpenFilePicker({ types: PICKER_TYPES, multiple: true }));

export const pickFolder = () => pick(() => window.showDirectoryPicker({ id: 'tournois', mode: 'readwrite' }));

export interface FileContent {
  /** `null` : ce n'est pas une sauvegarde de tournoi. */
  tournament: Tournament | null;
  /** Contenu normalisé, comparable à `JSON.stringify` du tournoi en cours. */
  json: string;
  date: number;
}

export async function readFile(handle: FileSystemFileHandle): Promise<FileContent> {
  const file = await handle.getFile();
  const text = await file.text();
  try {
    const tournament = parseTournament(text);
    return { tournament, json: JSON.stringify(tournament), date: file.lastModified };
  } catch {
    return { tournament: null, json: '', date: file.lastModified };
  }
}

/** Écrit le tournoi et renvoie la nouvelle date du fichier. */
export async function writeFile(handle: FileSystemFileHandle, json: string): Promise<number> {
  const writable = await handle.createWritable();
  await writable.write(JSON.stringify(JSON.parse(json), null, 1));
  await writable.close();
  return (await handle.getFile()).lastModified;
}

/** Crée un fichier pour ce tournoi, sans jamais reprendre un nom déjà utilisé dans le dossier. */
export async function createFileIn(folder: FileSystemDirectoryHandle, tournament: Tournament): Promise<FileSystemFileHandle> {
  const base = suggestedFileName(tournament).replace(/\.json$/, '');
  for (let i = 1; ; i++) {
    const name = i === 1 ? `${base}.json` : `${base}-${i}.json`;
    try {
      await folder.getFileHandle(name);
    } catch (e) {
      if (!(e instanceof DOMException)) throw e;
      if (e.name === 'NotFoundError') return folder.getFileHandle(name, { create: true });
      if (e.name !== 'TypeMismatchError') throw e; // un sous-dossier porte ce nom : on passe au suivant
    }
  }
}

/** Fichiers .json placés directement dans le dossier. */
export async function jsonFilesIn(folder: FileSystemDirectoryHandle): Promise<FileSystemFileHandle[]> {
  const files: FileSystemFileHandle[] = [];
  for await (const handle of folder.values()) {
    if (handle.kind === 'file' && /\.json$/i.test(handle.name)) files.push(handle as FileSystemFileHandle);
  }
  return files;
}

export async function isDirectlyIn(folder: FileSystemDirectoryHandle | null, handle: FileSystemFileHandle): Promise<boolean> {
  return (await folder?.resolve(handle))?.length === 1;
}

export async function hasWritePermission(handle: FileSystemHandle, ask: boolean): Promise<boolean> {
  const opts = { mode: 'readwrite' } as const;
  if ((await handle.queryPermission(opts)) === 'granted') return true;
  return ask && (await handle.requestPermission(opts)) === 'granted';
}

// Les « liens » vers les fichiers et le dossier sont conservés dans IndexedDB pour être retrouvés au
// prochain lancement. Ils ne s'exportent pas : si le cache est effacé, il faut rechoisir le dossier.

function idb<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest): Promise<T | undefined> {
  return new Promise((resolve) => {
    try {
      const open = indexedDB.open('petanque', 1);
      open.onupgradeneeded = () => open.result.createObjectStore('handles');
      open.onerror = () => resolve(undefined);
      open.onsuccess = () => {
        const req = run(open.result.transaction('handles', mode).objectStore('handles'));
        req.onsuccess = () => resolve(req.result as T);
        req.onerror = () => resolve(undefined);
      };
    } catch {
      resolve(undefined);
    }
  });
}

const remember = (key: string, value: unknown) => idb('readwrite', (s) => (value ? s.put(value, key) : s.delete(key)));
const recall = <T>(key: string) => idb<T>('readonly', (s) => s.get(key));

export const rememberHandle = (handle: FileSystemFileHandle | null) => remember('current', handle);
export const recallHandle = () => recall<FileSystemFileHandle>('current');

export const rememberFolder = (folder: FileSystemDirectoryHandle) => remember('folder', folder);
export const recallFolder = () => recall<FileSystemDirectoryHandle>('folder');

/** Fichiers ouverts ou enregistrés hors du dossier des tournois. */
export const rememberFiles = (files: FileSystemFileHandle[]) => remember('files', files);
export const recallFiles = async () => (await recall<FileSystemFileHandle[]>('files')) ?? [];

// --- Repli manuel (tous navigateurs) ---

export function downloadJson(tournament: Tournament): void {
  const blob = new Blob([JSON.stringify(tournament, null, 1)], { type: 'application/json' });
  downloadBlob(blob, suggestedFileName(tournament));
}

export function downloadBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement('a'), { href: url, download: fileName });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function readJsonFile(file: File): Promise<Tournament> {
  return parseTournament(await file.text());
}
