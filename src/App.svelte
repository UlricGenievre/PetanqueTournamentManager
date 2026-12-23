<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import { canPickFolder, canUseFileSystem } from './lib/persistence';
  import { progressLabel } from './lib/core/tournament';
  import { app } from './lib/store.svelte';
  import LeaveDialog from './LeaveDialog.svelte';
  import PrintArea from './print/PrintArea.svelte';
  import CourtsView from './views/CourtsView.svelte';
  import LibraryView from './views/LibraryView.svelte';
  import RoundsView from './views/RoundsView.svelte';
  import RulesView from './views/RulesView.svelte';
  import StandingsView from './views/StandingsView.svelte';
  import TeamsView from './views/TeamsView.svelte';
  import TournamentView from './views/TournamentView.svelte';

  type Tab = 'tournament' | 'teams' | 'rounds' | 'courts' | 'standings' | 'rules';
  let tab = $state<Tab>(app.tournament.teams.length ? 'rounds' : 'tournament');

  onMount(() => void app.init());

  // Un autre tournoi est ouvert : on revient à l'onglet utile pour lui.
  let shownId = app.tournament.id;
  $effect(() => {
    if (app.tournament.id === shownId) return;
    shownId = app.tournament.id;
    tab = untrack(() => (app.tournament.teams.length && app.tournament.rounds.length ? 'rounds' : 'tournament'));
  });

  let actionError = $state('');
  async function run(action: () => Promise<unknown>) {
    actionError = '';
    try {
      await action();
    } catch (e) {
      actionError = e instanceof Error ? e.message : String(e);
    }
  }

  async function saveInFolder() {
    if (!app.folder || app.folderReady || (await app.allowFolder())) await app.save();
  }

  const moment = (date: number | null) => (date ? new Date(date).toLocaleString('fr-FR', { dateStyle: 'long', timeStyle: 'short' }) : 'date inconnue');

  // Toute modification du tournoi déclenche une sauvegarde.
  $effect(() => {
    const json = JSON.stringify(app.tournament);
    untrack(() => app.persist(json));
  });

  const tabs: { id: Tab; label: () => string }[] = [
    { id: 'tournament', label: () => 'Tournoi' },
    { id: 'teams', label: () => `Équipes (${app.tournament.teams.length})` },
    { id: 'rounds', label: () => 'Parties & scores' },
    { id: 'courts', label: () => 'Terrains' },
    { id: 'standings', label: () => 'Classement' },
    { id: 'rules', label: () => 'Règles & fichier' },
  ];

  const formattedDate = $derived(
    app.tournament.date
      ? new Date(`${app.tournament.date}T12:00:00`).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
      : '',
  );
</script>

<div class="app">
  <header>
    <div class="title">
      <h1>{app.tournament.name || 'Tournoi sans nom'}</h1>
      <span class="muted">{formattedDate}</span>
    </div>
    <div class="side">
      <div class="save-status" title={app.fileHandle?.name ?? ''}>
        {#if app.fileHandle}
          {#if app.fileStatus === 'error'}
            <span class="dot error"></span> Erreur d'enregistrement dans « {app.fileHandle.name} »
          {:else}
            <span class="dot ok"></span> Enregistré dans « {app.fileHandle.name} »
          {/if}
        {:else if app.localOk}
          <span class="dot local"></span> Enregistré dans ce navigateur
        {:else}
          <span class="dot error"></span> Sauvegarde impossible
        {/if}
      </div>
      <button class="library" onclick={() => (app.libraryOpen = true)}>Mes tournois</button>
    </div>
  </header>

  <nav>
    {#each tabs as t (t.id)}
      <button class:active={!app.libraryOpen && tab === t.id} onclick={() => ((tab = t.id), (app.libraryOpen = false), (app.draft = null))}>{t.label()}</button>
    {/each}
  </nav>

  <main class:wide={tab === 'teams' && !app.libraryOpen}>
    {#if actionError}
      <div class="notice error" role="alert">{actionError}</div>
    {/if}
    {#if app.conflict}
      <div class="notice warn conflict">
        <div>
          <strong>« {app.conflict.handle.name} » a été modifié ailleurs. Quelle version garder ?</strong>
          <ul>
            <li>Fichier : {app.conflict.file.tournament.name}, {progressLabel(app.conflict.file.tournament).toLowerCase()}, modifié le {moment(app.conflict.file.date)}</li>
            <li>Navigateur : {app.tournament.name}, {progressLabel(app.tournament).toLowerCase()}, modifié le {moment(app.conflict.localDate)}</li>
          </ul>
          En attendant votre choix, le fichier n'est plus mis à jour. La version écartée sera perdue.
        </div>
        <span class="actions">
          <button onclick={() => app.keepFileVersion()}>Garder celle du fichier</button>
          <button onclick={() => app.keepLocalVersion()}>Garder celle du navigateur</button>
        </span>
      </div>
    {:else if app.pendingHandle}
      <div class="notice info">
        <span>Reprendre l'enregistrement automatique dans « {app.pendingHandle.name} » ?</span>
        <span class="actions">
          <button class="primary" onclick={() => run(() => app.reconnect())}>Reprendre</button>
          <button onclick={() => app.forgetPending()}>Non merci</button>
        </span>
      </div>
    {:else if app.fileStatus === 'error'}
      <div class="notice error">
        <span>Le fichier n'a pas pu être mis à jour ({app.fileError}). Le tournoi reste enregistré dans ce navigateur.</span>
        <button onclick={() => run(() => app.saveAs())}>Choisir un autre fichier</button>
      </div>
    {:else if !app.fileHandle && app.tournament.teams.length > 0}
      <div class="notice warn">
        {#if canUseFileSystem}
          <span>Le tournoi n'est enregistré que dans ce navigateur. Enregistrez-le dans un fichier pour ne rien perdre.</span>
          <span class="actions">
            {#if canPickFolder && !app.folder}
              <button class="primary" onclick={() => run(() => app.chooseFolder())}>Choisir le dossier des tournois…</button>
              <button onclick={() => run(() => app.saveAs())}>Enregistrer dans un fichier…</button>
            {:else}
              <button class="primary" onclick={() => run(() => saveInFolder())}>
                {app.folder ? `Enregistrer dans « ${app.folder.name} »` : 'Enregistrer dans un fichier…'}
              </button>
            {/if}
          </span>
        {:else}
          <span>Ce navigateur ne peut pas tenir un fichier à jour automatiquement : pensez à télécharger une sauvegarde régulièrement.</span>
          <button class="primary" onclick={() => app.downloadBackup()}>Télécharger une sauvegarde</button>
        {/if}
      </div>
    {/if}

    {#if app.libraryOpen}
      <LibraryView />
    {:else if tab === 'tournament'}
      <TournamentView />
    {:else if tab === 'teams'}
      <TeamsView />
    {:else if tab === 'rounds'}
      <RoundsView />
    {:else if tab === 'courts'}
      <CourtsView />
    {:else if tab === 'standings'}
      <StandingsView />
    {:else}
      <RulesView />
    {/if}
  </main>
</div>

<LeaveDialog />
<PrintArea />

<style>
  header {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: center;
    gap: 0.5rem 1.5rem;
    padding: 1rem 1.5rem 0.6rem;
    background: var(--accent);
    color: #fff;
  }

  h1 {
    font-size: 1.4rem;
    margin: 0;
  }

  .title .muted {
    color: rgb(255 255 255 / 0.8);
  }

  .side {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.5rem 1rem;
  }

  button.library {
    background: transparent;
    border-color: rgb(255 255 255 / 0.6);
    color: #fff;
  }

  button.library:hover {
    background: rgb(255 255 255 / 0.12);
  }

  .conflict ul {
    margin: 0.4rem 0;
    padding-left: 1.2rem;
  }

  .save-status {
    font-size: 0.9rem;
    display: flex;
    align-items: center;
    gap: 0.4em;
  }

  .dot {
    width: 0.65em;
    height: 0.65em;
    border-radius: 50%;
    display: inline-block;
  }

  .dot.ok {
    background: #7be0a8;
  }

  .dot.local {
    background: #ffd27a;
  }

  .dot.error {
    background: #ff8a80;
  }

  nav {
    display: flex;
    gap: 0.25rem;
    padding: 0 1.5rem;
    background: var(--accent);
    overflow-x: auto;
  }

  nav button {
    border: none;
    border-radius: 8px 8px 0 0;
    background: transparent;
    color: rgb(255 255 255 / 0.85);
    padding: 0.6em 1.1em;
    font-size: 1rem;
    white-space: nowrap;
  }

  nav button:hover:not(.active) {
    background: rgb(255 255 255 / 0.12);
  }

  nav button.active {
    background: var(--bg);
    color: var(--text);
    font-weight: 600;
  }

  main {
    max-width: 1100px;
    margin: 0 auto;
    padding: 1.25rem 1rem 3rem;
  }

  /* Le tableau des équipes a besoin de place pour les noms longs. */
  main.wide {
    max-width: 1500px;
  }
</style>
