<script lang="ts">
  import { onMount } from 'svelte';
  import { courtBoard, isWaiting } from './lib/core/courts';
  import { screenRound } from './lib/courts-screen.svelte';
  import { loadLocal, onLocalChange } from './lib/persistence';
  import { app } from './lib/store.svelte';
  import CourtCard from './views/CourtCard.svelte';
  import { currentRound } from './views/RoundTabs.svelte';
  import ScreenRoundSelect from './views/ScreenRoundSelect.svelte';

  /** Au-delà, la liste d'attente prendrait la place des terrains. */
  const MAX_WAITING = 6;

  const t = $derived(app.tournament);
  const sync = $derived(!!t.settings.syncRounds);

  const round = $derived(screenRound.chosen(t) ?? currentRound(t));
  const board = $derived(courtBoard(t, sync ? round : undefined));
  const waiting = $derived(t.rounds.filter((r) => !sync || r.number === round).flatMap((r) => r.matches).filter(isWaiting));
  const exempt = $derived(sync ? t.rounds.find((r) => r.number === round)?.matches.find((m) => m.teamB === null) : undefined);

  const teamLabel = (id: string | null) => {
    const team = t.teams.find((team) => team.id === id);
    return team ? `${team.number} · ${team.name}` : '?';
  };

  onMount(() =>
    onLocalChange(() => {
      const next = loadLocal();
      if (next) app.tournament = next;
    }),
  );

  // --- Taille : les terrains remplissent l'écran, avec le plus grand texte possible ---

  let grid = $state<HTMLElement>();
  let width = $state(0);
  let height = $state(0);

  function fits(el: HTMLElement): boolean {
    return [...el.children].every((c) => c.scrollHeight <= c.clientHeight && c.scrollWidth <= c.clientWidth);
  }

  function fit(el: HTMLElement) {
    const count = el.children.length;
    let best = { size: 8, columns: Math.ceil(Math.sqrt(count)) };
    const apply = (size: number, columns: number) => {
      el.style.fontSize = `${size}px`;
      el.style.gridTemplateColumns = `repeat(${columns}, minmax(0, 1fr))`;
    };
    for (let columns = 1; columns <= Math.min(count, 12); columns++) {
      apply(best.size + 0.5, columns);
      if (!fits(el)) continue;
      let low = best.size + 0.5;
      let high = 80;
      while (high - low > 0.5) {
        const size = (low + high) / 2;
        apply(size, columns);
        if (fits(el)) low = size;
        else high = size;
      }
      best = { size: low, columns };
    }
    apply(best.size, best.columns);
  }

  $effect(() => {
    void [board, t.teams.map((team) => `${team.number}${team.name}`), width, height];
    if (grid) fit(grid);
  });

  // --- Plein écran ---

  let fullscreen = $state(false);
  let idle = $state(false);
  let idleTimer: ReturnType<typeof setTimeout> | undefined;

  /** En plein écran, les commandes et le pointeur disparaissent quand la souris ne bouge plus. */
  function wake() {
    idle = false;
    clearTimeout(idleTimer);
    idleTimer = setTimeout(() => (idle = true), 3000);
  }

  function toggleFullscreen() {
    void (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => {});
  }

  /** Empêche la mise en veille de l'écran ; le navigateur lève ce verrou quand la fenêtre est masquée. */
  function keepAwake() {
    if (document.visibilityState === 'visible') navigator.wakeLock?.request('screen').catch(() => {});
  }

  onMount(() => {
    wake();
    keepAwake();
    return () => clearTimeout(idleTimer);
  });
</script>

<svelte:head><title>Terrains · {t.name}</title></svelte:head>
<svelte:window onpointermove={wake} onpointerdown={wake} onkeydown={wake} />
<svelte:document onvisibilitychange={keepAwake} onfullscreenchange={() => (fullscreen = !!document.fullscreenElement)} />

<div class="screen" class:quiet={fullscreen && idle}>
  <header>
    <h1>{sync ? `Partie ${round}` : 'Terrains'}</h1>
    <span class="name">{t.name}</span>
    <div class="controls">
      {#if sync && t.rounds.length}
        <ScreenRoundSelect />
      {/if}
      <button onclick={toggleFullscreen}>{fullscreen ? 'Quitter le plein écran' : 'Plein écran'}</button>
    </div>
  </header>

  <main bind:clientWidth={width} bind:clientHeight={height}>
    <div class="board" bind:this={grid}>
      {#each board as c (c.court)}
        <CourtCard tournament={t} court={c} />
      {/each}
    </div>
  </main>

  {#if waiting.length || exempt}
    <footer>
      {#if waiting.length}
        <span><strong>En attente d'un terrain :</strong></span>
        {#each waiting.slice(0, MAX_WAITING) as m (m.id)}
          <span>{teamLabel(m.teamA)} contre {teamLabel(m.teamB)}</span>
        {/each}
        {#if waiting.length > MAX_WAITING}<span>et {waiting.length - MAX_WAITING} de plus</span>{/if}
      {/if}
      {#if exempt}<span><strong>Exempte :</strong> {teamLabel(exempt.teamA)}</span>{/if}
    </footer>
  {/if}
</div>

<style>
  .screen {
    height: 100vh;
    display: flex;
    flex-direction: column;
    overflow: hidden;
  }

  .quiet {
    cursor: none;
  }

  header {
    display: flex;
    align-items: center;
    gap: 0.4rem 1.5rem;
    padding: 0.8vh 1vw;
    background: var(--accent);
    color: #fff;
  }

  h1 {
    margin: 0;
    font-size: max(1.3rem, 4vh);
    white-space: nowrap;
  }

  .name {
    flex: 1;
    min-width: 0;
    font-size: max(1rem, 2.6vh);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .controls {
    display: flex;
    gap: 0.5rem;
    flex-shrink: 0;
  }

  .quiet .controls {
    visibility: hidden;
  }

  main {
    flex: 1;
    min-height: 0;
    margin: 1vh 1vw;
  }

  .board {
    height: 100%;
    display: grid;
    grid-auto-rows: minmax(0, 1fr);
    gap: 0.8vh;
    line-height: 1.2;
  }

  .board > :global(.court) {
    min-height: 0;
    min-width: 0;
  }

  footer {
    display: flex;
    flex-wrap: wrap;
    gap: 0.2em 1.5em;
    padding: 0.8vh 1vw;
    font-size: max(1rem, 2.4vh);
    background: var(--surface);
    border-top: 1px solid var(--border);
  }
</style>
