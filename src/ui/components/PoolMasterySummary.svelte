<script lang="ts">
  import type { PoolMastery } from '../../core/practice';

  let {
    summary,
    noun = 'elementos',
  }: {
    summary: PoolMastery;
    /** Qué se cuenta, en plural: «acordes», «ejercicios». */
    noun?: string;
  } = $props();

  const percent = $derived(
    summary.total === 0 ? 0 : Math.round((summary.dominated / summary.total) * 100),
  );
</script>

<div class="flex flex-col gap-1" data-testid="pool-mastery">
  <p class="text-sm">
    Dominas <strong>{summary.dominated} de {summary.total}</strong>
    {noun}
    <span class="text-muted">
      · {summary.seen}
      {summary.seen === 1 ? 'practicado' : 'practicados'}{summary.due > 0
        ? ` · ${summary.due} por repasar`
        : ''}
    </span>
  </p>
  <div
    class="h-2 overflow-hidden rounded-full bg-surface-2 ring-1 ring-line"
    role="progressbar"
    aria-label="{noun} dominados"
    aria-valuemin={0}
    aria-valuemax={summary.total}
    aria-valuenow={summary.dominated}
    aria-valuetext="{summary.dominated} de {summary.total} {noun}"
  >
    <div class="h-full bg-accent" style:width="{percent}%"></div>
  </div>
</div>
