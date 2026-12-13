<script lang="ts">
  import { TONE_INFO } from '../../content/functions';
  import {
    eventIndexIn,
    type BeatRange,
    type Bar,
    type ChordEvent,
    type Song,
  } from '../../core/song';
  import { chordSymbol, type KeyChord, type Notation } from '../../core/theory';
  import DualName from './DualName.svelte';

  type Hand = 'right' | 'left';
  type Mark = 'ok' | 'partial' | 'error' | 'empty';

  const MARKS: Record<Mark, { glyph: string; text: string; tone: string }> = {
    ok: { glyph: '✓', text: 'correcto', tone: 'text-ok' },
    partial: { glyph: '≈', text: 'casi', tone: 'text-partial' },
    error: { glyph: '✕', text: 'fallado', tone: 'text-error' },
    empty: { glyph: '–', text: 'sin tocar', tone: 'text-muted' },
  };

  let {
    song,
    analysis,
    notation,
    altNotation = null,
    currentIndex = null,
    nextIndex = null,
    loop = null,
    startBar = null,
    maxBars = Infinity,
    label = 'Carril de acordes',
    onselectbar,
    onselectchord,
    selectedIndex = null,
    hands = null,
    rightIndex = null,
    leftIndex = null,
    focusBar = null,
    marks = null,
  }: {
    song: Song;
    /** Grado, número romano y función de cada acorde, alineados con `song.events`. */
    analysis: (KeyChord | null)[];
    notation: Notation;
    altNotation?: Notation | null;
    currentIndex?: number | null;
    nextIndex?: number | null;
    loop?: BeatRange | null;
    /** Compás por el que empezará la reproducción, si se puede elegir. */
    startBar?: number | null;
    /** Solo se dibujan los primeros compases (vista previa del editor). */
    maxBars?: number;
    label?: string;
    onselectbar?: (bar: number) => void;
    /** Pulsar un acorde: si se indica, cada acorde es un botón (para verlo en el piano y oírlo). */
    onselectchord?: (eventIndex: number) => void;
    /** Acorde que se pulsó con todo parado. */
    selectedIndex?: number | null;
    /** Con dos manos, lo que toca cada una: dos filas de acordes con su propio ritmo bajo la armonía. */
    hands?: Record<Hand, ChordEvent[]> | null;
    /** Posición, en la lista de cada mano, del acorde que suena ahora. */
    rightIndex?: number | null;
    leftIndex?: number | null;
    /** Compás al que ir mientras no suena ninguno (la cuenta previa), para ver dónde empieza la canción. */
    focusBar?: number | null;
    /** Resultado de cada acorde en la sesión (por su posición en `song.events`). */
    marks?: Record<number, Mark> | null;
  } = $props();

  /** Ancho de un pulso y el mínimo de un acorde, en rem: el compás mide lo que sus pulsos o sus golpes. */
  const BEAT_REM = 3.1;
  const CELL_REM = 2.7;

  const LANES: { hand: Hand; label: string; short: string }[] = [
    { hand: 'right', label: 'Mano derecha', short: 'Derecha' },
    { hand: 'left', label: 'Mano izquierda', short: 'Izquierda' },
  ];

  let rail = $state<HTMLElement>();

  const bars = $derived(song.bars.slice(0, maxBars));
  const currentBar = $derived(
    currentIndex === null ? null : (song.events[currentIndex]?.bar ?? null),
  );

  /** Los acordes de cada mano agrupados por compás, con su posición en la lista de la mano. */
  const handsByBar = $derived.by(() => {
    const result: Record<Hand, Map<number, { event: ChordEvent; index: number }[]>> = {
      right: new Map(),
      left: new Map(),
    };
    if (!hands) return result;
    for (const hand of ['right', 'left'] as const) {
      hands[hand].forEach((event, index) => {
        const list = result[hand].get(event.bar) ?? [];
        list.push({ event, index });
        result[hand].set(event.bar, list);
      });
    }
    return result;
  });

  function widthOf(bar: Bar): number {
    const strikes = Math.max(
      bar.events.length,
      handsByBar.right.get(bar.index)?.length ?? 0,
      handsByBar.left.get(bar.index)?.length ?? 0,
    );
    return Math.max(bar.beats * BEAT_REM, strikes * CELL_REM);
  }

  /**
   * El carril sigue al compás que suena y, en la cuenta previa, va ya al compás de salida: lo deja
   * en el primer tercio sin mover la página. La posición sale de la geometría de los dos
   * elementos, porque `offsetLeft` cuenta desde el elemento posicionado más cercano y no desde el carril.
   */
  $effect(() => {
    const container = rail;
    const bar = currentBar ?? focusBar;
    if (!container || bar === null) return;
    const cell = container.querySelector<HTMLElement>(`[data-bar="${bar}"]`);
    if (!cell) return;
    const offset =
      cell.getBoundingClientRect().left -
      container.getBoundingClientRect().left +
      container.scrollLeft;
    const reduce = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    container.scrollTo?.({
      left: Math.max(0, offset - container.clientWidth / 3),
      behavior: reduce ? 'auto' : 'smooth',
    });
  });

  function inLoop(beat: number): boolean {
    return loop !== null && beat >= loop.from && beat < loop.to;
  }

  function mainIndexAt(beat: number): number {
    return eventIndexIn(song.events, beat);
  }

  const symbolOf = (event: ChordEvent) => (event.chord ? chordSymbol(event.chord, notation) : '');
</script>

{#snippet harmony(event: ChordEvent, entry: KeyChord | null, full: boolean)}
  <span class="flex items-center gap-1 text-[11px] leading-none font-semibold text-muted">
    {#if !full && entry}
      <span aria-hidden="true" style:color={TONE_INFO[entry.tone].color}>
        {TONE_INFO[entry.tone].glyph}
      </span>
    {/if}
    {entry?.numeral ?? '·'}
  </span>
  {#if full}
    <span
      class="text-lg leading-tight font-bold"
      title={event.simplified ? `Escrito ${event.symbol}` : undefined}
    >
      {#if event.chord}
        <DualName
          primary={chordSymbol(event.chord, notation)}
          secondary={altNotation ? chordSymbol(event.chord, altNotation) : null}
        />
      {:else}
        {event.symbol}
      {/if}
    </span>
    {#if entry}
      {@const tone = TONE_INFO[entry.tone]}
      <span class="text-[11px] leading-none font-medium">
        <span aria-hidden="true" style:color={tone.color}>{tone.glyph}</span>
        {tone.label}
      </span>
    {/if}
  {:else if entry}
    <span class="sr-only">{TONE_INFO[entry.tone].label}</span>
  {/if}
{/snippet}

<section aria-label={label} class="rounded-xl border border-line bg-surface px-2 py-2 shadow-card">
  <div class="flex">
    {#if hands}
      <!-- Etiquetas de las filas: fijas a la izquierda mientras el carril se desplaza. -->
      <div
        class="z-10 flex w-[4.5rem] shrink-0 flex-col bg-surface pr-1 text-[11px] font-semibold"
        aria-hidden="true"
      >
        <span class="h-5"></span>
        <span class="flex h-5 items-center text-muted">Armonía</span>
        {#each LANES as lane (lane.hand)}
          <span
            class="flex h-10 items-center gap-1 {lane.hand === 'right'
              ? 'text-hand-right'
              : 'text-hand-left'}"
          >
            <span>●</span>{lane.short}
          </span>
        {/each}
      </div>
    {/if}

    <div bind:this={rail} class="min-w-0 flex-1 overflow-x-auto pb-1" data-testid="chord-rail">
      <ol class="flex w-max">
        {#each bars as bar (bar.index)}
          {@const first = bar.index === 0 || bars[bar.index - 1]?.section !== bar.section}
          <li
            class="flex shrink-0 flex-col border-l border-line data-[loop=true]:bg-accent-soft/40 data-[start=true]:bg-surface-2 {first &&
            bar.index > 0
              ? 'ml-2 border-l-2 border-l-muted'
              : ''}"
            style:width="{widthOf(bar)}rem"
            data-bar={bar.index}
            data-loop={inLoop(bar.startBeat)}
            data-start={startBar === bar.index}
          >
            <div class="flex h-5 items-center justify-between gap-1 px-1 text-[11px] text-muted">
              <span class="flex min-w-0 items-center gap-1">
                {#if onselectbar}
                  <button
                    type="button"
                    class="min-h-5 rounded px-1 hover:bg-surface-2 hover:text-fg aria-pressed:bg-accent aria-pressed:text-on-accent"
                    aria-label="Empezar desde el compás {bar.index + 1}"
                    aria-pressed={startBar === bar.index}
                    onclick={() => onselectbar(bar.index)}
                  >
                    {bar.index + 1}
                  </button>
                {:else}
                  <span class="px-1">{bar.index + 1}</span>
                {/if}
                {#if first}
                  <span class="truncate font-semibold text-fg">
                    {song.sections[bar.section]?.name ?? ''}
                  </span>
                {/if}
              </span>
              <span class="flex shrink-0 items-center gap-1">
                {#if loop && bar.startBeat === loop.from}
                  <span
                    class="rounded bg-accent px-1 font-bold text-on-accent"
                    title="Inicio del bucle">A</span
                  >
                {/if}
                {#if loop && bar.startBeat + bar.beats === loop.to}
                  <span
                    class="rounded bg-accent px-1 font-bold text-on-accent"
                    title="Final del bucle">B</span
                  >
                {/if}
                {#if currentBar === bar.index}
                  <span class="sr-only">compás actual</span>
                {/if}
              </span>
            </div>

            <ol class="flex {hands ? 'h-5' : 'min-h-[4.25rem]'} gap-px px-px">
              {#each bar.events as eventIndex (eventIndex)}
                {@const event = song.events[eventIndex]}
                {@const entry = analysis[eventIndex] ?? null}
                {@const tone = entry ? TONE_INFO[entry.tone] : null}
                {#if event}
                  {@const mark = marks?.[eventIndex] ?? null}
                  <li
                    class="relative flex min-w-0 flex-col items-center justify-center rounded-md border-t-4 text-center data-[current=true]:ring-2 data-[current=true]:ring-accent data-[next=true]:outline-2 data-[next=true]:outline-dashed data-[next=true]:outline-accent data-[selected=true]:ring-2 data-[selected=true]:ring-accent/60 {hands
                      ? 'px-0.5'
                      : 'gap-0.5 px-1 py-1'}"
                    style:flex-grow={event.beats}
                    style:flex-basis="0"
                    style:border-color={tone?.color ?? 'var(--pl-line)'}
                    style:background={tone
                      ? `color-mix(in srgb, ${tone.color} 12%, var(--pl-surface))`
                      : 'var(--pl-surface)'}
                    data-event={eventIndex}
                    data-current={currentIndex === eventIndex}
                    data-next={nextIndex === eventIndex && currentIndex !== eventIndex}
                    data-selected={selectedIndex === eventIndex}
                    data-mark={mark}
                    aria-current={currentIndex === eventIndex ? 'step' : undefined}
                  >
                    {#if mark}
                      <span
                        class="pointer-events-none absolute top-0 right-0.5 text-xs leading-none font-bold {MARKS[
                          mark
                        ].tone}"
                        data-testid="rail-mark"
                        ><span aria-hidden="true">{MARKS[mark].glyph}</span><span class="sr-only"
                          >{MARKS[mark].text}</span
                        ></span
                      >
                    {/if}
                    {#if onselectchord && !hands}
                      <button
                        type="button"
                        class="flex min-h-11 w-full min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-md enabled:hover:bg-surface-2/60 disabled:cursor-default"
                        aria-label="Ver y oír {event.chord
                          ? chordSymbol(event.chord, notation)
                          : event.symbol}"
                        aria-pressed={selectedIndex === eventIndex}
                        disabled={!event.chord}
                        onclick={() => onselectchord(eventIndex)}
                      >
                        {@render harmony(event, entry, true)}
                      </button>
                    {:else}
                      {@render harmony(event, entry, !hands)}
                    {/if}
                    {#if nextIndex === eventIndex && currentIndex !== eventIndex}
                      <span class="sr-only">siguiente acorde</span>
                    {/if}
                  </li>
                {/if}
              {/each}
            </ol>

            {#if hands}
              {#each LANES as lane (lane.hand)}
                {@const items = handsByBar[lane.hand].get(bar.index) ?? []}
                {@const active = lane.hand === 'right' ? rightIndex : leftIndex}
                <ol
                  class="flex h-10 gap-px px-px pt-px"
                  data-lane={lane.hand}
                  aria-label="{lane.label}, compás {bar.index + 1}"
                >
                  {#each items as { event, index } (index)}
                    <li
                      class="flex min-w-0 items-center justify-center rounded-md border-t-4 text-center data-[current=true]:ring-2 data-[current=true]:ring-accent data-[selected=true]:ring-2 data-[selected=true]:ring-accent/60"
                      style:flex-grow={event.beats}
                      style:flex-basis="0"
                      style:border-color="var(--pl-hand-{lane.hand})"
                      style:background={event.chord
                        ? `color-mix(in srgb, var(--pl-hand-${lane.hand}) 12%, var(--pl-surface))`
                        : 'var(--pl-surface)'}
                      data-hand-event={index}
                      data-hand={lane.hand}
                      data-current={active === index}
                      data-selected={selectedIndex !== null &&
                        selectedIndex === mainIndexAt(event.startBeat)}
                      aria-current={active === index ? 'step' : undefined}
                    >
                      {#if onselectchord && event.chord}
                        <button
                          type="button"
                          class="flex h-full min-h-8 w-full min-w-0 items-center justify-center rounded-md px-0.5 text-base leading-none font-bold hover:bg-surface-2/60"
                          aria-label="Ver y oír {symbolOf(event)}, {lane.label.toLowerCase()}"
                          onclick={() => onselectchord(mainIndexAt(event.startBeat))}
                        >
                          {symbolOf(event)}
                        </button>
                      {:else if event.chord}
                        <span class="text-base leading-none font-bold">{symbolOf(event)}</span>
                      {:else}
                        <span class="text-xs text-muted" title="Silencio">
                          <span aria-hidden="true">·</span><span class="sr-only">silencio</span>
                        </span>
                      {/if}
                    </li>
                  {/each}
                </ol>
              {/each}
            {/if}
          </li>
        {/each}
      </ol>
    </div>
  </div>
  {#if maxBars < song.bars.length}
    <p class="mt-1 text-xs text-muted">
      Se muestran los primeros {maxBars} compases de {song.bars.length}.
    </p>
  {/if}
</section>
