<script lang="ts">
  import { ON_TIME_MS, type RunSummary } from '../../core/practice';
  import { chordSymbol, type Chord, type Notation } from '../../core/theory';

  let {
    summary,
    chords,
    notation,
    tempo,
    repeats,
    twoHands = false,
  }: {
    summary: RunSummary;
    /** Los acordes de la progresión, para nombrar los que hay que repasar. */
    chords: readonly Chord[];
    notation: Notation;
    tempo: number;
    repeats: number;
    /** Ejercicio a dos manos: la unidad es el golpe, no el acorde, y hay resultado por mano. */
    twoHands?: boolean;
  } = $props();

  const id = $props.id();

  const percent = (value: number) => `${Math.round(value * 100)} %`;

  const timingText = $derived.by(() => {
    if (summary.meanDeviationMs === null) return 'Sin aciertos que medir';
    const mean = Math.round(summary.meanDeviationMs);
    if (Math.abs(mean) <= ON_TIME_MS / 2) return 'En promedio, a tiempo';
    return mean < 0 ? `En promedio, ${-mean} ms antes` : `En promedio, ${mean} ms después`;
  });

  /** Una sola sugerencia, la más útil según lo que salió. */
  const advice = $derived.by(() => {
    if (summary.total === 0) return '';
    const punctual = summary.timed === 0 || summary.onTime / summary.timed >= 0.8;
    if (summary.accuracy >= 0.9 && punctual) {
      return `Salió limpio a ${tempo} BPM. Sube unos 8 BPM o prueba otra tonalidad.`;
    }
    if (summary.accuracy >= 0.6) {
      return summary.toReview[0]
        ? `Repasa el cambio hacia ${chordSymbol(chords[summary.toReview[0].index] as Chord, notation)} y vuelve a intentarlo al mismo tempo.`
        : 'Repite la pasada al mismo tempo.';
    }
    return `Baja el tempo unos 10 BPM y toca la progresión despacio, un acorde por vez.`;
  });
</script>

<section
  aria-labelledby="{id}-title"
  class="flex flex-col gap-4 rounded-2xl border border-line bg-surface px-4 py-4 shadow-card"
  data-testid="run-summary"
>
  <h3 id="{id}-title" class="text-base font-semibold">Resultado de la pasada</h3>

  <dl class="grid grid-cols-2 gap-3 md:grid-cols-4">
    <div class="rounded-xl bg-surface-2 p-3" data-testid="kpi-accuracy">
      <dt class="text-xs text-muted">Precisión</dt>
      <dd class="text-2xl font-bold">{percent(summary.accuracy)}</dd>
      <dd class="text-xs text-muted">
        {summary.ok} de {summary.total}
        {twoHands ? 'golpes' : 'acordes'}
      </dd>
    </div>
    <div class="rounded-xl bg-surface-2 p-3" data-testid="kpi-timing">
      <dt class="text-xs text-muted">Puntualidad</dt>
      <dd class="text-2xl font-bold">
        {summary.timed === 0 ? '–' : percent(summary.onTime / summary.timed)}
      </dd>
      <dd class="text-xs text-muted">
        {summary.timed === 0
          ? timingText
          : `${summary.onTime} de ${summary.timed} aciertos a ±${ON_TIME_MS} ms. ${timingText}`}
      </dd>
    </div>
    <div class="rounded-xl bg-surface-2 p-3" data-testid="kpi-streak">
      <dt class="text-xs text-muted">Mejor racha</dt>
      <dd class="text-2xl font-bold">{summary.longestStreak}</dd>
      <dd class="text-xs text-muted">
        {summary.longestStreak === 1 ? 'acierto seguido' : 'aciertos seguidos'}
      </dd>
    </div>
    <div class="rounded-xl bg-surface-2 p-3" data-testid="kpi-breakdown">
      <dt class="text-xs text-muted">Desglose</dt>
      <dd class="text-sm">
        <span class="text-ok"><span aria-hidden="true">✓ </span>{summary.ok} correctos</span><br />
        <span class="text-partial"><span aria-hidden="true">≈ </span>{summary.partial} casi</span
        ><br />
        <span class="text-error"><span aria-hidden="true">✕ </span>{summary.error} incorrectos</span
        ><br />
        <span class="text-muted"><span aria-hidden="true">– </span>{summary.empty} sin tocar</span>
      </dd>
    </div>
  </dl>

  {#if summary.perHand.length > 0}
    <div data-testid="kpi-hands">
      <h4 class="text-sm font-semibold">Por mano</h4>
      <ul class="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-sm">
        {#each summary.perHand as item (item.hand)}
          <li>
            <span class={item.hand === 'right' ? 'text-hand-right' : 'text-hand-left'}
              ><span aria-hidden="true">● </span>{item.hand === 'right'
                ? 'Derecha'
                : 'Izquierda'}</span
            >:
            <span class="font-semibold">{percent(item.accuracy)}</span>
            <span class="text-muted">({item.ok} de {item.total} golpes)</span>
          </li>
        {/each}
      </ul>
    </div>
  {/if}

  {#if repeats > 1 && summary.perRepetition.length > 1}
    <div data-testid="kpi-repetitions">
      <h4 class="text-sm font-semibold">Por vuelta</h4>
      <ul class="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-sm">
        {#each summary.perRepetition as item (item.repetition)}
          <li>
            Vuelta {item.repetition + 1}:
            <span class="font-semibold">{percent(item.accuracy)}</span>
            <span class="text-muted">({item.ok} de {item.total})</span>
          </li>
        {/each}
      </ul>
    </div>
  {/if}

  <div data-testid="kpi-review">
    <h4 class="text-sm font-semibold">Acordes a repasar</h4>
    {#if summary.toReview.length === 0}
      <p class="mt-1 text-sm text-muted">Ninguno: todos los acordes salieron bien.</p>
    {:else}
      <ul class="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-sm">
        {#each summary.toReview as item (item.index)}
          <li>
            <span class="font-semibold">{chordSymbol(chords[item.index] as Chord, notation)}</span>
            <span class="text-muted">
              falló {item.failures} de {item.attempts}
              {item.attempts === 1 ? 'vez' : 'veces'}
            </span>
          </li>
        {/each}
      </ul>
    {/if}
  </div>

  {#if advice}
    <p class="rounded-xl bg-accent-soft px-3 py-2 text-sm" data-testid="kpi-advice">{advice}</p>
  {/if}
</section>
