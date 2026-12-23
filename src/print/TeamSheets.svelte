<script lang="ts">
  import type { Team, Tournament } from '../lib/core/types';

  /**
   * Une feuille par équipe, avec toutes les parties. Seule la partie 1 est remplie (terrain et
   * adversaire) : l'équipe note les suivantes, et les scores, au fur et à mesure.
   */
  let { tournament }: { tournament: Tournament } = $props();

  const teams = $derived(new Map(tournament.teams.map((t) => [t.id, t])));
  const sorted = $derived([...tournament.teams].sort((a, b) => a.number - b.number));
  const first = $derived(tournament.rounds.find((r) => r.number === 1));
  const roundNumbers = $derived(Array.from({ length: tournament.settings.roundCount }, (_, i) => i + 1));
  /** Hauteur d'une partie, espace compris : toutes tiennent sur une feuille A4 (jusqu'à 16), sans dépasser 29 mm. */
  const roundHeight = $derived(Math.max(14, Math.min(29, 230 / roundNumbers.length)));
  const gap = $derived(roundHeight / 10);
  const lineHeight = $derived((roundHeight - gap) / 2);

  function firstMatch(team: Team) {
    const m = first?.matches.find((m) => m.teamA === team.id || m.teamB === team.id);
    if (!m) return null;
    const opponentId = m.teamA === team.id ? m.teamB : m.teamA;
    return { court: m.court, exempt: opponentId === null, opponent: opponentId === null ? undefined : teams.get(opponentId) };
  }
</script>

{#each sorted as team (team.id)}
  {@const match = firstMatch(team)}
  <section class="sheet" style:--line="{lineHeight}mm" style:--gap="{gap}mm">
    <p class="tournament">{tournament.name}</p>
    <h1>{team.number} · {team.name}</h1>
    <table>
      <colgroup><col class="c-round" /><col class="c-court" /><col class="c-number" /><col /><col class="c-score" /></colgroup>
      <thead>
        <tr><th>Partie</th><th>Terrain</th><th>N°</th><th class="name">Équipe</th><th>Score</th></tr>
      </thead>
      {#each roundNumbers as n (n)}
        {@const m = n === 1 ? match : null}
        {#if n > 1}
          <tbody class="gap" aria-hidden="true"><tr><td colspan="5"></td></tr></tbody>
        {/if}
        <tbody class="match">
          <tr class="own">
            <td class="round" rowspan="2">{n}</td>
            <td class="court" rowspan="2">{m?.exempt ? '—' : (m?.court ?? '')}</td>
            <td>{team.number}</td>
            <td class="name">{team.name}</td>
            <td class="score">{m?.exempt ? tournament.settings.bye.scoreFor : ''}</td>
          </tr>
          <tr>
            <td>{m?.opponent?.number ?? ''}</td>
            <td class="name">{#if m?.exempt}<em>exempte</em>{:else}{m?.opponent?.name ?? ''}{/if}</td>
            <td class="score">{m?.exempt ? tournament.settings.bye.scoreAgainst : ''}</td>
          </tr>
        </tbody>
      {/each}
    </table>
  </section>
{/each}

<style>
  .sheet:not(:last-child) {
    break-after: page;
  }

  .tournament {
    margin: 0 0 1mm;
    font-size: 10pt;
    color: #444;
  }

  h1 {
    font-size: 20pt;
    margin-bottom: 4mm;
  }

  table {
    table-layout: fixed;
    /* Un nom long tient sur deux lignes sans agrandir la rangée. */
    font-size: min(13pt, calc(var(--line) * 0.42));
    line-height: 1.1;
  }

  .c-round {
    width: 17mm;
  }

  .c-court {
    width: 24mm;
  }

  .c-number {
    width: 16mm;
  }

  .c-score {
    width: 26mm;
  }

  th,
  td {
    padding: 0 2mm;
    text-align: center;
    border: 0.25mm solid #888;
  }

  th {
    height: 7mm;
    font-size: 10pt;
    background: #eee;
    color: #000;
  }

  .name {
    text-align: left;
  }

  .match {
    border: 0.6mm solid #000;
    break-inside: avoid;
  }

  .match tr {
    height: var(--line);
  }

  .gap td {
    height: var(--gap);
    padding: 0;
    border: none;
    line-height: 0;
  }

  .own {
    font-weight: 700;
  }

  .round {
    color: #444;
    font-weight: 400;
  }

  .court {
    font-size: 20pt;
    font-weight: 700;
  }

  .score {
    border: 0.6mm solid #000;
    font-size: 16pt;
  }
</style>
