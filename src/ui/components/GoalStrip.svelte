<script lang="ts">
  import { progress as defaultProgress, type ProgressState } from '../../state/progress.svelte';

  let { progress = defaultProgress }: { progress?: ProgressState } = $props();

  const goal = $derived(progress.goal);
  const streak = $derived(progress.streak);

  const streakText = $derived(
    streak === 0
      ? 'Sin racha: practica hoy para empezar una'
      : `Racha de ${streak} ${streak === 1 ? 'día' : 'días'}`,
  );

  const goalText = $derived(
    goal.goalMinutes === 0
      ? `Hoy llevas ${goal.minutes} min`
      : goal.reached
        ? `Objetivo de hoy cumplido: ${goal.minutes} de ${goal.goalMinutes} min`
        : `Hoy: ${goal.minutes} de ${goal.goalMinutes} min`,
  );
</script>

<div
  class="flex flex-wrap items-center gap-x-4 gap-y-1.5 rounded-xl border border-line bg-surface px-3 py-2 text-sm"
  data-testid="goal-strip"
>
  <!-- Anuncio educado: cambia al cumplir el objetivo, no en cada minuto. -->
  <p class="sr-only" role="status" data-testid="goal-live">
    {goal.reached ? '¡Objetivo de hoy cumplido!' : ''}
  </p>
  <p class="font-semibold" data-testid="goal-text">
    <span aria-hidden="true">{goal.reached ? '✓' : '⏱'}</span>
    {goalText}
  </p>
  {#if goal.goalMinutes > 0}
    <div
      class="h-2 w-28 overflow-hidden rounded-full bg-surface-2 ring-1 ring-line"
      role="progressbar"
      aria-label="Objetivo de práctica de hoy"
      aria-valuemin={0}
      aria-valuemax={goal.goalMinutes}
      aria-valuenow={Math.min(goal.minutes, goal.goalMinutes)}
      aria-valuetext={goalText}
    >
      <div class="h-full bg-accent" style:width="{goal.percent}%"></div>
    </div>
  {/if}
  <p class="text-muted" data-testid="streak-text">
    <span aria-hidden="true">{streak > 0 ? '🔥' : '·'}</span>
    {streakText}
  </p>
</div>
