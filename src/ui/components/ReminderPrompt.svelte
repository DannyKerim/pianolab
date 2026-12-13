<script lang="ts">
  import { progress as defaultProgress, type ProgressState } from '../../state/progress.svelte';

  let { progress = defaultProgress }: { progress?: ProgressState } = $props();
</script>

{#if progress.reminderVisible}
  <div
    role="status"
    class="fixed inset-x-3 bottom-24 z-20 mx-auto flex max-w-md items-center gap-3 rounded-2xl border border-line bg-surface p-4 shadow-card md:bottom-24"
    data-testid="reminder-prompt"
  >
    <p class="flex-1 text-sm">
      <strong>Hora de tu práctica.</strong>
      Te faltan {progress.goal.remainingMinutes} min para el objetivo de hoy ({progress.goal
        .goalMinutes} min).
    </p>
    <button
      type="button"
      class="min-h-11 rounded-lg px-3 py-1.5 text-sm font-medium text-muted hover:bg-surface-2"
      onclick={() => progress.dismissReminder()}
    >
      Cerrar
    </button>
  </div>
{/if}
