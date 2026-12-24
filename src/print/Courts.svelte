<script lang="ts">
  import { courtBoard, isWaiting } from '../lib/core/courts';
  import type { Tournament } from '../lib/core/types';
  import CourtCard from '../views/CourtCard.svelte';

  /** `round` : partie vue, ou `null` pour toutes les rencontres en cours. */
  let { tournament: t, round }: { tournament: Tournament; round: number | null } = $props();

  const teams = $derived(new Map(t.teams.map((team) => [team.id, team])));
  const board = $derived(courtBoard(t, round ?? undefined));
  const waiting = $derived(
    t.rounds.filter((r) => round === null || r.number === round).flatMap((r) => r.matches.filter(isWaiting).map((match) => ({ match, round: r.number }))),
  );

  const teamLabel = (id: string | null) => {
    const team = id ? teams.get(id) : undefined;
    return team ? `${team.number} · ${team.name}` : '?';
  };
</script>

<div class="courts">
  <h1>{t.name}</h1>
  <h2>Terrains{round === null ? '' : ` — partie ${round}`}</h2>
  <div class="board">
    {#each board as c (c.court)}
      <CourtCard tournament={t} court={c} />
    {/each}
  </div>
  {#if waiting.length}
    <h3>En attente d'un terrain</h3>
    <ul>
      {#each waiting as w (w.match.id)}
        <li>{round === null ? `Partie ${w.round} : ` : ''}{teamLabel(w.match.teamA)} contre {teamLabel(w.match.teamB)}</li>
      {/each}
    </ul>
  {/if}
</div>

<style>
  /* Page nommée sans format imposé : portrait ou paysage au choix dans la fenêtre d'impression. */
  @page courts {
    size: auto;
    margin: 12mm;
  }

  .courts {
    page: courts;
  }

  h1 {
    font-size: 16pt;
    margin-bottom: 1mm;
  }

  h2 {
    font-size: 13pt;
    margin-bottom: 3mm;
  }

  h3 {
    font-size: 12pt;
    margin: 4mm 0 1mm;
    break-after: avoid;
  }

  .board {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(44mm, 1fr));
    gap: 2mm;
    font-size: 9.5pt;
    line-height: 1.25;
  }

  ul {
    margin: 0;
    padding-left: 5mm;
    columns: 2;
    font-size: 10pt;
  }
</style>
