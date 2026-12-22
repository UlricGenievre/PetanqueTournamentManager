<script lang="ts">
  import { canUseFileSystem } from './lib/persistence';
  import { app } from './lib/store.svelte';

  /** Question posée avant de remplacer un tournoi qui n'est pas à jour dans un fichier. */
  let dialog = $state<HTMLDialogElement>();

  $effect(() => {
    if (app.leaveAnswer) dialog?.showModal();
    else dialog?.close();
  });
</script>

<dialog bind:this={dialog} oncancel={() => app.leaveAnswer?.('cancel')} aria-labelledby="leave-title">
  <h2 id="leave-title">Enregistrer « {app.tournament.name || 'Tournoi sans nom'} » ?</h2>
  <p>Ce tournoi n'est pas à jour dans un fichier. Le navigateur ne garde que le tournoi en cours : sans enregistrement, il sera perdu.</p>
  <div class="actions">
    <button class="primary" onclick={() => app.leaveAnswer?.('save')}>{canUseFileSystem ? 'Enregistrer et continuer' : 'Télécharger et continuer'}</button>
    <button class="danger" onclick={() => app.leaveAnswer?.('discard')}>Continuer sans enregistrer</button>
    <button onclick={() => app.leaveAnswer?.('cancel')}>Annuler</button>
  </div>
</dialog>

<style>
  dialog {
    max-width: 34rem;
    border: 1px solid var(--border);
    border-radius: var(--radius);
    padding: 1.25rem;
    color: var(--text);
    background: var(--surface);
  }

  dialog::backdrop {
    background: rgb(0 0 0 / 0.4);
  }
</style>
