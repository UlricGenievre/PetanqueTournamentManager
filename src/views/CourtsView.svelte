<script lang="ts">
  import { courtBoard, isWaiting } from '../lib/core/courts';
  import { openCourtsScreen } from '../lib/courts-screen.svelte';
  import { app } from '../lib/store.svelte';
  import { printer } from '../print.svelte';
  import CourtCard from './CourtCard.svelte';
  import RoundTabs, { currentRound } from './RoundTabs.svelte';
  import ScreenRoundSelect from './ScreenRoundSelect.svelte';

  const t = $derived(app.tournament);

  /** Parties synchronisées : les terrains se lisent partie par partie. */
  let selected = $state(currentRound(app.tournament));
  const sync = $derived(!!t.settings.syncRounds);
  const board = $derived(courtBoard(t, sync ? selected : undefined));
  const busyCount = $derived(board.filter((c) => c.playing.length).length);
  const freeCount = $derived(board.filter((c) => c.open && !c.playing.length).length);
  const closedCount = $derived(board.filter((c) => !c.open).length);
  const waitingCount = $derived(
    t.rounds.filter((r) => !sync || r.number === selected).flatMap((r) => r.matches).filter(isWaiting).length,
  );

  let blocked = $state(false);
  function openScreen() {
    blocked = !openCourtsScreen();
  }
</script>

{#if sync}
  <RoundTabs {selected} selectable={(n) => t.rounds.some((r) => r.number === n)} onselect={(n) => (selected = n)} />
{/if}

<section class="card">
  <div class="heading">
    <h2>Terrains{sync ? ` · partie ${selected}` : ''}</h2>
    <div class="actions">
      <button onclick={openScreen} title="Une fenêtre à placer sur un 2e écran ; elle suit le tournoi en direct">Afficher sur un autre écran</button>
      <button onclick={() => printer.print({ kind: 'courts', round: sync ? selected : null })}>Imprimer les terrains</button>
    </div>
  </div>
  {#if blocked}
    <div class="notice warn" role="alert">Le navigateur a bloqué la fenêtre. Autorisez les fenêtres pop-up pour cette page, puis réessayez.</div>
  {/if}
  <p class="summary">
    <span><strong>{busyCount}</strong> occupé{busyCount > 1 ? 's' : ''}</span>
    <span><strong>{freeCount}</strong> libre{freeCount > 1 ? 's' : ''}</span>
    {#if closedCount}<span><strong>{closedCount}</strong> neutralisé{closedCount > 1 ? 's' : ''}</span>{/if}
    {#if waitingCount}<span><strong>{waitingCount}</strong> rencontre{waitingCount > 1 ? 's' : ''} en attente d'un terrain</span>{/if}
  </p>

  {#if sync && t.rounds.length}
    <p class="screen-round">Sur l'autre écran : <ScreenRoundSelect /></p>
  {/if}

  <div class="board">
    {#each board as c (c.court)}
      <CourtCard tournament={t} court={c} />
    {/each}
  </div>
</section>

<style>
  .heading {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: flex-start;
    gap: 0 1rem;
    margin-bottom: 0.8rem;
  }

  .heading h2 {
    margin: 0.2em 0;
  }

  .summary {
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem 1.5rem;
  }

  .screen-round {
    font-size: 0.95rem;
    color: var(--muted);
  }

  .board {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(190px, 1fr));
    gap: 0.75rem;
  }
</style>
