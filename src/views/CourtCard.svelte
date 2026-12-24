<script lang="ts">
  import type { CourtStatus } from '../lib/core/courts';
  import type { CourtClosure, Tournament } from '../lib/core/types';

  /** Un terrain. Ses dimensions sont en `em` : il s'agrandit avec la police de son conteneur (fenêtre d'affichage, impression). */
  let { tournament, court: c }: { tournament: Tournament; court: CourtStatus } = $props();

  const sync = $derived(!!tournament.settings.syncRounds);

  const teamLabel = (id: string | null) => {
    const team = tournament.teams.find((team) => team.id === id);
    // Espaces insécables : ni le numéro d'équipe ni le chiffre final du nom ne restent seuls sur une ligne.
    return team ? `${team.number}\u00a0· ${team.name.replace(/\s+(\S{1,2})$/, '\u00a0$1')}` : '?';
  };

  function roundsText({ fromRound: from, toRound: to }: CourtClosure): string {
    if (to == null) return from === 1 ? 'pour tout le tournoi' : `dès la partie ${from}`;
    return from === to ? `pour la partie ${from}` : `des parties ${from} à ${to}`;
  }

  function closedText(closure: CourtClosure | null): string {
    if (closure === null) return 'Au-delà du nombre de terrains';
    const text = roundsText(closure);
    return text[0].toUpperCase() + text.slice(1);
  }
</script>

<article class="court" class:done={c.played.length && !c.playing.length} class:busy={c.playing.length} class:closed={!c.open} class:conflict={c.conflict}>
  <header>
    <span class="number">{c.court}</span>
    {#if !c.open}
      <span class="badge closed-badge" title={closedText(c.closure)}>
        <svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="7" /><rect x="3.5" y="6.5" width="9" height="3" rx="0.5" /></svg>
        Neutralisé
      </span>
    {:else if c.closure !== null}
      <span class="badge later-badge">Neutralisé {roundsText(c.closure)}</span>
    {/if}
  </header>
  {#each c.played as m (m.id)}
    {@const scored = m.scoreA !== null && m.scoreB !== null}
    <div class="match played" class:scored>
      <span class="round">Terminée{#if scored}<span class="score">{m.scoreA} – {m.scoreB}</span>{/if}</span>
      <span class="team" class:won={scored && m.scoreA! > m.scoreB!}>{teamLabel(m.teamA)}</span>
      <span class="vs">contre</span>
      <span class="team" class:won={scored && m.scoreB! > m.scoreA!}>{teamLabel(m.teamB)}</span>
    </div>
  {/each}
  {#each c.playing as p (p.match.id)}
    <div class="match">
      <span class="round">{sync ? 'En cours' : `Partie ${p.round}`}</span>
      <span class="team">{teamLabel(p.match.teamA)}</span>
      <span class="vs">contre</span>
      <span class="team">{teamLabel(p.match.teamB)}</span>
    </div>
  {:else}
    {#if !c.played.length}<p class="state">{c.open ? 'Libre' : closedText(c.closure)}</p>{/if}
  {/each}
  {#if c.conflict}
    <p class="note warn-text">Plusieurs rencontres en cours sur ce terrain</p>
  {:else if c.playing.length && !c.open}
    <p class="note">Rencontre en cours : elle peut finir, le terrain n'est pas attribué pendant sa neutralisation</p>
  {/if}
</article>

<style>
  .court {
    border: 1px solid var(--border);
    border-radius: var(--radius);
    padding: 0.6em 0.75em;
    background: var(--surface);
    min-height: 7.5em;
    display: flex;
    flex-direction: column;
    gap: 0.35em;
  }

  .court.done {
    background: var(--surface-2);
  }

  .court.busy {
    border-color: var(--accent);
    background: var(--accent-soft);
  }

  /* Terrain neutralisé : hachures et bordure en tirets, comme un terrain balisé. */
  .court.closed {
    border: 2px dashed var(--danger);
    background: repeating-linear-gradient(-45deg, var(--danger-soft) 0 10px, var(--surface) 10px 20px);
  }

  .court.conflict {
    border-color: var(--warn);
    background: var(--warn-soft);
  }

  header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5em;
  }

  .number {
    font-size: 1.6em;
    font-weight: 700;
    line-height: 1;
    flex-shrink: 0;
  }

  .closed .number {
    color: var(--danger);
    text-decoration: line-through;
  }

  .badge {
    font-size: 0.75em;
    font-weight: 600;
    border-radius: 999px;
    padding: 0.15em 0.6em;
    white-space: nowrap;
  }

  .closed-badge {
    display: inline-flex;
    align-items: center;
    gap: 0.3em;
    background: var(--danger);
    color: #fff;
  }

  /* Panneau « sens interdit » dessiné, pour ne pas dépendre des emoji du système. */
  .closed-badge svg {
    width: 1.1em;
    height: 1.1em;
  }

  .closed-badge circle {
    fill: #fff;
  }

  .closed-badge rect {
    fill: var(--danger);
  }

  /* Texte variable (« des parties 2 à 4 ») : il passe à la ligne plutôt que de déborder du terrain. */
  .later-badge {
    white-space: normal;
    text-align: right;
    border-radius: 0.6em;
    min-width: 0;
    background: var(--warn-soft);
    color: var(--warn);
    border: 1px solid var(--warn);
  }

  .match {
    display: flex;
    flex-direction: column;
  }

  /* Rencontre terminée : grand score, vainqueur en gras. Pas de texte pâli, illisible de loin. */
  .played .round {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    gap: 0.5em;
  }

  .score {
    font-size: 1.75em;
    font-weight: 700;
    line-height: 1.1;
    color: var(--text);
    white-space: nowrap;
  }

  .scored .team:not(.won) {
    font-weight: 400;
  }

  .match.played + .match {
    border-top: 1px dashed var(--border);
    padding-top: 0.3em;
  }

  .round {
    font-size: 0.8em;
    color: var(--muted);
  }

  .team {
    font-size: 0.95em;
    font-weight: 600;
  }

  .vs {
    font-size: 0.8em;
    color: var(--muted);
  }

  .state {
    margin: auto 0;
    color: var(--muted);
    font-style: italic;
  }

  .closed .state {
    color: var(--danger);
    font-style: normal;
    font-weight: 600;
  }

  .note {
    margin: 0;
    font-size: 0.8em;
    color: var(--muted);
  }

  .warn-text {
    color: var(--warn);
  }

  /* Sans les couleurs de fond, que l'impression omet par défaut, le blanc serait illisible. */
  @media print {
    .closed-badge {
      background: none;
      color: var(--danger);
      padding-right: 0;
    }

    .closed-badge circle {
      fill: var(--danger);
    }

    .closed-badge rect {
      fill: #fff;
    }
  }
</style>
