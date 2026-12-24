<script lang="ts">
  import { screenRound } from '../lib/courts-screen.svelte';
  import { app } from '../lib/store.svelte';
  import { currentRound } from './RoundTabs.svelte';

  /** Choix de la partie montrée dans la fenêtre d'affichage. */
  const t = $derived(app.tournament);
  const rounds = $derived([...t.rounds].sort((a, b) => a.number - b.number));
</script>

<select
  aria-label="Partie affichée sur l'autre écran"
  value={screenRound.chosen(t) ?? 0}
  onchange={(e) => screenRound.choose(t, Number(e.currentTarget.value) || null)}
>
  <option value={0}>Partie en cours ({currentRound(t)})</option>
  {#each rounds as r (r.number)}<option value={r.number}>Partie {r.number}</option>{/each}
</select>
