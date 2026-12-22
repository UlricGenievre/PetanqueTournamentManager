<script lang="ts">
  import { onMount } from 'svelte';
  import { progressLabel } from '../lib/core/tournament';
  import { canPickFolder, canUseFileSystem } from '../lib/persistence';
  import { app, type LibraryEntry } from '../lib/store.svelte';
  import Help from '../Help.svelte';

  let error = $state('');
  let loading = $state(true);
  let fileInput = $state<HTMLInputElement>();

  async function run(action: () => Promise<unknown> | void) {
    error = '';
    try {
      await action();
    } catch (e) {
      error = e instanceof Error ? e.message : String(e);
    }
  }

  onMount(async () => {
    await run(() => app.refresh());
    loading = false;
  });

  async function allowFolder() {
    if (await app.allowFolder()) await app.refresh();
  }

  const day = (iso: string) => (iso ? new Date(`${iso}T12:00:00`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }) : '');
  const moment = (date: number) => new Date(date).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' });
  const teams = (n: number) => `${n} équipe${n > 1 ? 's' : ''}`;
</script>

<div class="head">
  <h2>Mes tournois</h2>
  <button onclick={() => ((app.libraryOpen = false), (app.draft = null))}>Fermer</button>
</div>

{#if error}
  <div class="notice error" role="alert">{error}</div>
{/if}

{#if app.draft}
  <form
    class="card"
    onsubmit={(e) => {
      e.preventDefault();
      run(() => app.createFromDraft());
    }}
  >
    <h3>{app.draft.source ? `Dupliquer « ${app.draft.source.name} »` : 'Nouveau tournoi'}</h3>
    {#if app.draft.source}
      <p class="muted">Mêmes équipes et mêmes réglages, sans les parties.</p>
    {/if}
    <div class="row">
      <label class="grow">Nom<input bind:value={app.draft.name} required /></label>
      <label>Date<input type="date" bind:value={app.draft.date} required /></label>
      <button class="primary">Créer</button>
      <button type="button" onclick={() => (app.draft = null)}>Annuler</button>
    </div>
  </form>
{:else}
  <div class="actions bar">
    <button class="primary" onclick={() => app.startDraft()}>Nouveau tournoi</button>
    {#if canUseFileSystem}
      <button onclick={() => run(() => app.openFiles())}>Ouvrir un fichier…</button>
    {:else}
      <button onclick={() => fileInput?.click()}>Ouvrir une sauvegarde…</button>
      <button onclick={() => app.downloadBackup()}>Télécharger une sauvegarde</button>
      <button onclick={() => app.startDraft($state.snapshot(app.tournament))}>Dupliquer le tournoi en cours</button>
      <input
        bind:this={fileInput}
        type="file"
        accept=".json,application/json"
        hidden
        onchange={(e) => {
          const file = e.currentTarget.files?.[0];
          if (file) run(() => app.importFile(file));
          e.currentTarget.value = '';
        }}
      />
    {/if}
  </div>
{/if}

{#if !canUseFileSystem}
  <div class="notice warn">
    Ce navigateur ne permet pas de lister ni de tenir à jour des fichiers. Il ne garde que le tournoi en cours : téléchargez une sauvegarde
    avant d'en changer, ou utilisez Edge ou Chrome.
  </div>
{:else}
  {#if canPickFolder}
    <section class="card folder">
      <div>
        <h3>
          Dossier des tournois
          <Help>
            Chaque nouveau tournoi y est enregistré dans son propre fichier, et la liste montre tous les tournois du dossier. Si les données du
            navigateur sont effacées, choisissez de nouveau ce dossier pour tout retrouver.
          </Help>
        </h3>
        {#if !app.folder}
          <span class="muted">Choisissez un dossier réservé aux tournois, par exemple « Pétanque » dans vos documents.</span>
        {:else if app.folderReady}
          <strong>« {app.folder.name} »</strong>
        {:else}
          <span>Le navigateur redemande l'autorisation d'ouvrir <strong>« {app.folder.name} »</strong>.</span>
        {/if}
      </div>
      <div class="actions">
        {#if app.folder && !app.folderReady}
          <button class="primary" onclick={() => run(allowFolder)}>Autoriser l'accès</button>
        {/if}
        <button class:primary={!app.folder} onclick={() => run(() => app.chooseFolder())}>{app.folder ? 'Changer de dossier…' : 'Choisir le dossier…'}</button>
      </div>
    </section>
  {/if}

  <ul class="card">
    {#each app.entries as entry (entry)}
      {@render row(entry)}
    {:else}
      <li class="muted">{loading ? 'Lecture des fichiers…' : 'Aucun tournoi enregistré dans un fichier pour le moment.'}</li>
    {/each}
  </ul>
  {#if app.ignoredCount > 0}
    <p class="muted small">
      {app.ignoredCount === 1 ? "1 fichier .json du dossier n'est pas un tournoi et n'est pas affiché." : `${app.ignoredCount} fichiers .json du dossier ne sont pas des tournois et ne sont pas affichés.`}
    </p>
  {/if}
{/if}

{#snippet row(entry: LibraryEntry)}
  <li class:current={entry.current}>
    <div class="info">
      {#if entry.tournament}
        <strong>{entry.tournament.name || 'Tournoi sans nom'}</strong>
        {#if entry.current}<span class="badge">En cours</span>{/if}
        <div>{[day(entry.tournament.date), teams(entry.tournament.teams.length), progressLabel(entry.tournament)].filter(Boolean).join(' · ')}</div>
      {:else}
        <strong>{entry.handle.name}</strong>
        <div>Ouvrez-le pour redonner l'autorisation de le lire.</div>
      {/if}
      <div class="muted small">
        {entry.handle.name}{entry.inFolder ? '' : ' (hors du dossier)'}{entry.date ? `, modifié le ${moment(entry.date)}` : ''}
      </div>
    </div>
    <div class="actions">
      <button onclick={() => run(() => app.open(entry.handle))}>Ouvrir</button>
      {#if entry.tournament}
        <button onclick={() => app.startDraft(entry.tournament)}>Dupliquer</button>
      {/if}
      {#if !entry.inFolder && !entry.current}
        <button class="link" onclick={() => run(() => app.forgetFile(entry.handle))} title="Retirer de la liste, sans supprimer le fichier">Retirer</button>
      {/if}
    </div>
  </li>
{/snippet}

<style>
  .head {
    display: flex;
    justify-content: space-between;
    align-items: center;
    margin-bottom: 1rem;
  }

  .head h2,
  .folder h3 {
    margin: 0;
  }

  .bar {
    margin-bottom: 1rem;
  }

  .grow {
    flex: 1 1 14em;
  }

  .folder,
  li {
    display: flex;
    flex-wrap: wrap;
    gap: 0.75rem 1rem;
    align-items: center;
    justify-content: space-between;
  }

  .folder > :first-child,
  .info {
    flex: 1 1 16em;
    min-width: 0;
    overflow-wrap: anywhere;
  }

  ul {
    list-style: none;
    padding: 0;
  }

  li {
    padding: 0.8rem 1.25rem;
  }

  li + li {
    border-top: 1px solid var(--border);
  }

  li.current {
    background: var(--accent-soft);
  }

  .badge {
    background: var(--accent);
    color: #fff;
    border-radius: 1em;
    padding: 0.1em 0.7em;
    margin-left: 0.4em;
    font-size: 0.8rem;
  }

  .small {
    font-size: 0.85rem;
  }
</style>
