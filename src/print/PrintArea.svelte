<script lang="ts">
  import { app } from '../lib/store.svelte';
  import { printer } from '../print.svelte';
  import StandingsTable from '../views/StandingsTable.svelte';
  import Courts from './Courts.svelte';
  import MatchList from './MatchList.svelte';
  import MatchSlips from './MatchSlips.svelte';
  import TeamSheets from './TeamSheets.svelte';

  const t = $derived(app.tournament);
  const job = $derived(printer.job);
  const round = $derived(job && 'round' in job ? t.rounds.find((r) => r.number === job.round) : undefined);
</script>

<div class="print-area">
  {#if job?.kind === 'match-list' && round}
    <MatchList tournament={t} {round} />
  {:else if job?.kind === 'match-slips' && round}
    <MatchSlips tournament={t} {round} />
  {:else if job?.kind === 'team-sheets'}
    <TeamSheets tournament={t} />
  {:else if job?.kind === 'courts'}
    <Courts tournament={t} round={job.round} />
  {:else if job?.kind === 'standings'}
    <h1>{t.name}</h1>
    <h2>
      {#if job.upToRound === null}Classement{:else}Classement après la partie {job.upToRound}{/if}
    </h2>
    <StandingsTable tournament={t} upToRound={job.upToRound ?? undefined} />
  {/if}
</div>

<style>
  h1 {
    font-size: 16pt;
    margin-bottom: 2mm;
  }

  h2 {
    font-size: 13pt;
    margin-bottom: 4mm;
  }
</style>
