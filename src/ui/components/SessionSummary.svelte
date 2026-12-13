<script lang="ts">
  import {
    barHeat,
    compareSessions,
    troubleChords,
    type HeatLevel,
    type VerdictStatus,
  } from '../../core/practice';
  import { parseChordSymbol, type Song } from '../../core/song';
  import { chordSymbol, type Notation } from '../../core/theory';
  import type { PracticeSessionRecord } from '../../data/practice-repo';

  let {
    session,
    attempts,
    previous = null,
    song,
    notation,
    onpractice,
    onclose,
  }: {
    session: PracticeSessionRecord;
    attempts: readonly { bar: number; symbol: string; status: VerdictStatus }[];
    /** La sesión anterior de la misma canción, para comparar. */
    previous?: PracticeSessionRecord | null;
    song: Song;
    notation: Notation;
    /** Abre el Laboratorio en modo Tocar con el acorde (símbolo americano). */
    onpractice: (symbol: string) => void;
    onclose: () => void;
  } = $props();

  const id = $props.id();

  const HEAT: Record<HeatLevel, { glyph: string; text: string; color: string | null }> = {
    good: { glyph: '✓', text: 'bien', color: 'var(--pl-ok)' },
    fair: { glyph: '≈', text: 'regular', color: 'var(--pl-partial)' },
    poor: { glyph: '✕', text: 'a repasar', color: 'var(--pl-error)' },
    none: { glyph: '–', text: 'sin tocar', color: null },
  };

  const metrics = $derived(session.metrics);
  const heat = $derived(barHeat(attempts, song.bars.length));
  const trouble = $derived(troubleChords(attempts));
  const comparison = $derived(
    metrics && previous?.metrics && previous.score !== null
      ? compareSessions(
          { score: metrics.score, accuracy: metrics.accuracy },
          { score: previous.score, accuracy: previous.metrics.accuracy },
        )
      : null,
  );
  const wait = $derived(session.mode.advance === 'wait');
  const percent = (value: number) => `${Math.round(value * 100)} %`;

  function label(symbol: string): string {
    const parsed = parseChordSymbol(symbol);
    return parsed?.chord ? chordSymbol(parsed.chord, notation) : symbol;
  }

  const modeName = $derived(
    session.mode.preset === 'strict'
      ? 'estricto'
      : session.mode.preset === 'fluid'
        ? 'fluido'
        : 'a medida',
  );

  const comparisonText = $derived.by(() => {
    if (!comparison) return 'Es tu primera sesión terminada con esta canción.';
    const delta = comparison.scoreDelta;
    const points = Math.abs(delta) === 1 ? 'punto' : 'puntos';
    if (delta === 0) return `Igual que la sesión anterior (${comparison.previousScore} puntos).`;
    return delta > 0
      ? `▲ ${delta} ${points} más que la sesión anterior (${comparison.previousScore}).`
      : `▼ ${-delta} ${points} menos que la sesión anterior (${comparison.previousScore}).`;
  });

  const timingText = $derived.by(() => {
    if (!metrics) return '';
    if (wait) {
      return metrics.meanReactionMs === null
        ? 'Sin aciertos que medir'
        : `${(metrics.meanReactionMs / 1000).toLocaleString('es', { maximumFractionDigits: 1 })} s de media hasta acertar`;
    }
    if (metrics.meanDeviationMs === null) return 'Sin aciertos que medir';
    const mean = Math.round(metrics.meanDeviationMs);
    const spread = Math.round(metrics.deviationSpreadMs ?? 0);
    const where = mean === 0 ? 'centrado' : mean < 0 ? `${-mean} ms antes` : `${mean} ms después`;
    return `${metrics.onTime} de ${metrics.timed} a tiempo · ${where}, ±${spread} ms`;
  });
</script>

<section
  aria-labelledby="{id}-title"
  class="flex flex-col gap-4 rounded-2xl border border-line bg-surface px-4 py-4 shadow-card"
  data-testid="session-summary"
>
  <div class="flex flex-wrap items-start justify-between gap-2">
    <div>
      <h2 id="{id}-title" class="text-base font-semibold">Resumen de la sesión</h2>
      <p class="text-xs text-muted">
        Modo {modeName} · {session.tempo} BPM{session.startBpm !== session.tempo
          ? ` (empezó a ${session.startBpm})`
          : ''}{session.completed ? '' : ' · parada antes del final'}
      </p>
    </div>
    <button
      type="button"
      class="min-h-11 rounded-full border border-line bg-surface px-4 text-sm font-semibold hover:bg-surface-2"
      onclick={onclose}
    >
      Cerrar resumen
    </button>
  </div>

  {#if metrics}
    <div class="flex flex-wrap items-baseline gap-x-4 gap-y-1">
      <p class="text-3xl font-bold tabular-nums" data-testid="summary-score">
        {metrics.score}<span class="text-base font-semibold text-muted"> / 100</span>
      </p>
      <p class="text-sm" data-testid="summary-comparison">{comparisonText}</p>
    </div>

    <dl class="grid grid-cols-2 gap-3 md:grid-cols-4">
      <div class="rounded-xl bg-surface-2 p-3" data-testid="summary-accuracy">
        <dt class="text-xs text-muted">Precisión</dt>
        <dd class="text-xl font-bold">{percent(metrics.accuracy)}</dd>
        <dd class="text-xs text-muted">
          {metrics.ok} bien, {metrics.partial} casi, {metrics.error + metrics.empty}
          {metrics.error + metrics.empty === 1 ? 'fallado' : 'fallados'}
        </dd>
      </div>
      <div class="rounded-xl bg-surface-2 p-3" data-testid="summary-timing">
        <dt class="text-xs text-muted">{wait ? 'Reacción' : 'Puntualidad'}</dt>
        <dd class="text-xl font-bold">{percent(metrics.factors.timing)}</dd>
        <dd class="text-xs text-muted">{timingText}</dd>
      </div>
      <div class="rounded-xl bg-surface-2 p-3" data-testid="summary-clean">
        <dt class="text-xs text-muted">Limpieza</dt>
        <dd class="text-xl font-bold">{percent(metrics.factors.cleanliness)}</dd>
        <dd class="text-xs text-muted">
          {metrics.extraPerChord === null
            ? 'Nada tocado'
            : `${metrics.extraPerChord.toLocaleString('es', { maximumFractionDigits: 1 })} notas de más por acorde`}
        </dd>
      </div>
      <div class="rounded-xl bg-surface-2 p-3" data-testid="summary-streak">
        <dt class="text-xs text-muted">Mejor racha</dt>
        <dd class="text-xl font-bold">{metrics.longestStreak}</dd>
        <dd class="text-xs text-muted">
          {metrics.longestStreak === 1 ? 'acorde seguido' : 'acordes seguidos'}
        </dd>
      </div>
    </dl>
  {/if}

  <div>
    <h3 class="text-sm font-semibold">Mapa por compás</h3>
    <ol class="mt-2 flex flex-wrap gap-1" data-testid="summary-heat">
      {#each heat as item (item.bar)}
        {@const look = HEAT[item.level]}
        <li
          class="flex min-w-11 flex-col items-center rounded-md border border-line px-1 py-1 text-xs"
          style:background={look.color
            ? `color-mix(in srgb, ${look.color} 22%, var(--pl-surface))`
            : 'var(--pl-surface)'}
          data-level={item.level}
          aria-label="Compás {item.bar + 1}: {item.accuracy === null
            ? 'sin tocar'
            : `${percent(item.accuracy)}, ${look.text}`}"
        >
          <span class="text-muted" aria-hidden="true">{item.bar + 1}</span>
          <span class="font-bold" aria-hidden="true">
            {look.glyph}
            {item.accuracy === null ? '' : Math.round(item.accuracy * 100)}
          </span>
        </li>
      {/each}
    </ol>
    <p class="mt-1 text-xs text-muted">
      ✓ desde el 80 %, ≈ desde el 50 %, ✕ por debajo; las vueltas del bucle se suman.
    </p>
  </div>

  <div data-testid="summary-review">
    <h3 class="text-sm font-semibold">Acordes a repasar</h3>
    {#if trouble.length === 0}
      <p class="mt-1 text-sm text-muted">Ninguno: todos los acordes salieron bien.</p>
    {:else}
      <ul class="mt-2 flex flex-col gap-2">
        {#each trouble as item (item.symbol)}
          <li class="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span class="min-w-12 text-lg font-bold">{label(item.symbol)}</span>
            <span class="text-sm text-muted">
              falló {item.failures} de {item.attempts}
              {item.attempts === 1 ? 'vez' : 'veces'}
            </span>
            <button
              type="button"
              class="min-h-11 rounded-full bg-accent px-4 text-sm font-semibold text-on-accent hover:opacity-90"
              aria-label="Practicar {label(item.symbol)} en el Laboratorio"
              onclick={() => onpractice(item.symbol)}
            >
              Practicar este acorde
            </button>
          </li>
        {/each}
      </ul>
    {/if}
  </div>
</section>
