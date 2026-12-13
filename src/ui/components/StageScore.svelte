<script lang="ts">
  import type { Advance, SessionMetrics, VerdictStatus } from '../../core/practice';
  import type { StageAttempt } from '../../state/stage.svelte';

  let {
    metrics,
    advance,
    windowMs,
    last,
    lastLabel = null,
    waiting = false,
    waitingLabel = null,
    canForce = false,
    onforce,
  }: {
    metrics: SessionMetrics;
    advance: Advance;
    windowMs: number;
    /** Último intento cerrado. */
    last: StageAttempt | null;
    /** Nombre del acorde del último intento, en la notación elegida. */
    lastLabel?: string | null;
    /** Modo estricto: la canción espera al acorde que se pide. */
    waiting?: boolean;
    waitingLabel?: string | null;
    /** Se puede dar por bueno el acorde (micrófono en modo estricto). */
    canForce?: boolean;
    onforce?: () => void;
  } = $props();

  const STATUS: Record<VerdictStatus, { glyph: string; text: string; tone: string }> = {
    ok: { glyph: '✓', text: 'correcto', tone: 'text-ok' },
    partial: { glyph: '≈', text: 'casi', tone: 'text-partial' },
    error: { glyph: '✕', text: 'fallado', tone: 'text-error' },
    empty: { glyph: '–', text: 'sin tocar', tone: 'text-muted' },
  };

  const percent = (value: number) => `${Math.round(value * 100)} %`;
  const seconds = (ms: number) =>
    `${(ms / 1000).toLocaleString('es', { maximumFractionDigits: 1, minimumFractionDigits: 1 })} s`;

  /** Puntualidad del último intento: nunca solo color, siempre flecha y texto. */
  const timing = $derived.by(() => {
    if (!last) return null;
    if (advance === 'wait') {
      if (last.reactionMs === null) return null;
      const tries =
        last.tries > 0 ? `, tras ${last.tries} ${last.tries === 1 ? 'fallo' : 'fallos'}` : '';
      return {
        glyph: last.forced ? '☐' : '⏱',
        text: last.forced ? 'dado por bueno' : `en ${seconds(last.reactionMs)}${tries}`,
        tone: last.tries > 0 || last.forced ? 'text-partial' : 'text-ok',
      };
    }
    if (last.deviationMs === null || last.timing === null) return null;
    const ms = Math.abs(last.deviationMs);
    if (last.timing === 'onTime') {
      const sign = last.deviationMs === 0 ? '' : last.deviationMs > 0 ? ' (+' : ' (−';
      return {
        glyph: '●',
        text: `a tiempo${sign ? `${sign}${ms} ms)` : ''}`,
        tone: 'text-ok',
      };
    }
    return last.timing === 'early'
      ? { glyph: '◀', text: `adelantado ${ms} ms`, tone: 'text-partial' }
      : { glyph: '▶', text: `atrasado ${ms} ms`, tone: 'text-partial' };
  });

  const status = $derived(last ? STATUS[last.status] : null);
  const spoken = $derived(
    last && status
      ? `${lastLabel ?? last.symbol}: ${status.text}${timing ? `, ${timing.text}` : ''}`
      : '',
  );
</script>

<section
  aria-label="Marcador"
  class="flex flex-col gap-2 rounded-xl border border-line bg-surface px-3 py-2 shadow-card"
  data-testid="stage-score"
>
  <dl class="flex flex-wrap items-baseline gap-x-5 gap-y-1">
    <div class="flex items-baseline gap-1.5" data-testid="score-accuracy">
      <dt class="text-xs text-muted">Precisión</dt>
      <dd class="text-lg font-bold tabular-nums">
        {metrics.total === 0 ? '–' : percent(metrics.accuracy)}
      </dd>
      <dd class="text-xs text-muted">{metrics.ok} de {metrics.total}</dd>
    </div>
    <div class="flex items-baseline gap-1.5" data-testid="score-streak">
      <dt class="text-xs text-muted">Racha</dt>
      <dd class="text-lg font-bold tabular-nums">{metrics.currentStreak}</dd>
      <dd class="text-xs text-muted">mejor {metrics.longestStreak}</dd>
    </div>
    <div class="flex items-baseline gap-1.5" data-testid="score-points">
      <dt class="text-xs text-muted">Puntos</dt>
      <dd class="text-lg font-bold tabular-nums">{metrics.total === 0 ? '–' : metrics.score}</dd>
    </div>
    <div class="flex min-w-0 items-baseline gap-1.5" data-testid="score-timing">
      <dt class="text-xs text-muted">{advance === 'wait' ? 'Reacción' : 'Puntualidad'}</dt>
      <dd class="truncate text-sm">
        {#if last && status}
          <span class="font-semibold">{lastLabel ?? last.symbol}</span>
          <span class={status.tone}
            ><span aria-hidden="true">{status.glyph}</span> {status.text}</span
          >{#if timing}<span aria-hidden="true">&nbsp;·&nbsp;</span><span
              class={timing.tone}
              data-timing={last.timing ?? 'reaction'}
              ><span aria-hidden="true">{timing.glyph}</span> {timing.text}</span
            >{/if}
        {:else}
          <span class="text-muted">
            {advance === 'wait' ? 'Sin presión de tiempo' : `Ventana ±${windowMs} ms`}
          </span>
        {/if}
      </dd>
    </div>
  </dl>

  {#if waiting}
    <div class="flex flex-wrap items-center gap-2 text-sm" data-testid="stage-waiting">
      <span class="font-semibold"
        ><span aria-hidden="true">‖ </span>La canción espera{waitingLabel
          ? `: toca ${waitingLabel}`
          : ''}.</span
      >
      {#if canForce}
        <button
          type="button"
          class="min-h-11 rounded-full border border-line bg-surface px-4 text-sm font-semibold hover:bg-surface-2"
          data-testid="stage-force"
          onclick={() => onforce?.()}
        >
          Dar por bueno
        </button>
        <span class="text-xs text-muted">Si el micrófono no reconoce un acorde bien tocado.</span>
      {/if}
    </div>
  {/if}

  <p class="sr-only" aria-live="polite">{spoken}</p>
</section>
