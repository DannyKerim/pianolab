<script lang="ts">
  import { onDestroy } from 'svelte';
  import {
    NO_NOTES,
    PILL_HEIGHT,
    STAFF_HEIGHT,
    soundingNotes,
    xAtBeat,
    type LaidChord,
    type LaidNote,
    type ScoreLayout,
  } from '../../core/notation';

  type Mark = 'ok' | 'partial' | 'error' | 'empty';

  const MARKS: Record<Mark, { glyph: string; text: string; color: string }> = {
    ok: { glyph: '✓', text: 'correcto', color: 'var(--pl-ok)' },
    partial: { glyph: '≈', text: 'casi', color: 'var(--pl-partial)' },
    error: { glyph: '✕', text: 'fallado', color: 'var(--pl-error)' },
    empty: { glyph: '–', text: 'sin tocar', color: 'var(--pl-muted)' },
  };

  let {
    layout,
    label = 'Partitura',
    position = null,
    running = false,
    currentRef = null,
    selectedRef = null,
    marks = null,
    focusBeat = null,
    loop = null,
    startBar = null,
    onselectchord,
    onselectbar,
  }: {
    layout: ScoreLayout;
    label?: string;
    /** Pulso que suena ahora (con fracción), o null si no suena nada. Se lee en cada fotograma. */
    position?: (() => number | null) | null;
    /** La canción o la progresión está en marcha: la barra avanza y la partitura pasa página. */
    running?: boolean;
    /** Cifrado del acorde que suena y del que se pulsó con todo parado. */
    currentRef?: number | null;
    selectedRef?: number | null;
    /** Resultado de cada acorde en la sesión, por su posición. */
    marks?: Record<number, Mark> | null;
    /** Pulso al que ir mientras no suena nada (el compás de salida o el acorde elegido). */
    focusBeat?: number | null;
    loop?: { from: number; to: number } | null;
    startBar?: number | null;
    onselectchord?: (ref: number) => void;
    onselectbar?: (bar: number) => void;
  } = $props();

  /** Escala de dibujo: un espacio del pentagrama son 12 px. */
  const SCALE = 1.2;

  let scroller = $state<HTMLDivElement>();
  let playX = $state<number | null>(null);
  let active = $state<ReadonlySet<number>>(NO_NOTES);
  let frame: number | null = null;

  const staves = $derived(layout.staves);
  const firstTop = $derived(staves[0]?.top ?? 0);
  const lastBottom = $derived((staves.at(-1)?.top ?? 0) + STAFF_HEIGHT);
  const grand = $derived(staves.length > 1);
  const playTop = $derived(firstTop - 16);
  const playBottom = $derived(lastBottom + 16);
  const gradientId = `pl-play-${Math.random().toString(36).slice(2, 8)}`;

  function staffColor(index: number): string {
    const staff = staves[index];
    if (!staff) return 'var(--pl-accent)';
    if (staff.id === 'right') return 'var(--pl-hand-right)';
    if (staff.id === 'left') return 'var(--pl-hand-left)';
    return staff.clef === 'bass' ? 'var(--pl-hand-left)' : 'var(--pl-hand-right)';
  }

  function sameSet(a: ReadonlySet<number>, b: ReadonlySet<number>): boolean {
    if (a.size !== b.size) return false;
    for (const id of a) if (!b.has(id)) return false;
    return true;
  }

  function reduceMotion(): boolean {
    return globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
  }

  /** Pasa página: cuando la barra llega a las tres cuartas partes, la deja en el primer quinto. */
  function follow(x: number) {
    const container = scroller;
    if (!container) return;
    const px = x * SCALE;
    const view = container.clientWidth;
    const left = container.scrollLeft;
    if (px < left + view * 0.08 || px > left + view * 0.75) {
      container.scrollTo?.({
        left: Math.max(0, px - view * 0.2),
        behavior: reduceMotion() ? 'auto' : 'smooth',
      });
    }
  }

  function tick() {
    frame = null;
    const beat = position?.() ?? null;
    if (beat === null) {
      if (playX !== null) playX = null;
      if (active.size > 0) active = NO_NOTES;
    } else {
      const x = xAtBeat(layout, beat);
      playX = x;
      const next = soundingNotes(layout, beat);
      if (!sameSet(next, active)) active = next;
      if (x !== null) follow(x);
    }
    if (running) frame = requestAnimationFrame(tick);
  }

  $effect(() => {
    void layout;
    if (!running) {
      playX = null;
      active = NO_NOTES;
      return;
    }
    if (frame === null) frame = requestAnimationFrame(tick);
    return () => {
      if (frame !== null) cancelAnimationFrame(frame);
      frame = null;
    };
  });

  // Parado, la partitura va al compás de salida o al acorde elegido.
  $effect(() => {
    if (running || focusBeat === null) return;
    const x = xAtBeat(layout, focusBeat);
    const container = scroller;
    if (x === null || !container) return;
    container.scrollTo?.({
      left: Math.max(0, x * SCALE - container.clientWidth * 0.2),
      behavior: reduceMotion() ? 'auto' : 'smooth',
    });
  });

  onDestroy(() => {
    if (frame !== null) cancelAnimationFrame(frame);
  });

  function onChordKey(event: KeyboardEvent, ref: number) {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    onselectchord?.(ref);
  }

  function inLoop(start: number): boolean {
    return loop !== null && start >= loop.from - 1e-6 && start < loop.to - 1e-6;
  }

  const filled = (note: LaidNote) => note.value >= 4;
  const lineYs = (top: number) => [0, 1, 2, 3, 4].map((line) => top + line * 10);
  const restPath = (note: LaidNote) => {
    const x = note.x;
    const y = note.restY;
    if (note.value === 4)
      return `M${x - 2} ${y - 12} L${x + 3} ${y - 6} L${x - 1.5} ${y - 1} L${x + 3} ${y + 5} C${x - 3} ${y + 2} ${x - 4} ${y + 8} ${x + 1} ${y + 11}`;
    const flagCount = note.value === 16 ? 2 : 1;
    let path = `M${x + 3} ${y - 6} L${x - 2} ${y + (flagCount === 2 ? 14 : 9)}`;
    for (let flag = 0; flag < flagCount; flag++) {
      const fy = y - 6 + flag * 7;
      path += ` M${x + 3} ${fy} C${x + 1} ${fy + 3} ${x - 2} ${fy + 3} ${x - 4} ${fy + 1}`;
    }
    return path;
  };
  const flagPath = (note: LaidNote, index: number) => {
    const stem = note.stem;
    if (!stem) return '';
    const sx = stem.x;
    const offset = index * 7;
    if (note.up) {
      const y = stem.y2 + offset;
      return `M${sx} ${y} C${sx + 1} ${y + 7} ${sx + 9} ${y + 9} ${sx + 6} ${y + 19}`;
    }
    const y = stem.y2 - offset;
    return `M${sx} ${y} C${sx + 1} ${y - 7} ${sx + 9} ${y - 9} ${sx + 6} ${y - 19}`;
  };
  const accidentalPath = (glyph: string, x: number, y: number) => {
    if (glyph === '♯')
      return `M${x - 1.8} ${y - 7} V${y + 8} M${x + 1.8} ${y - 8} V${y + 7} M${x - 3.6} ${y - 1.4} L${x + 3.6} ${y - 3.4} M${x - 3.6} ${y + 3.4} L${x + 3.6} ${y + 1.4}`;
    if (glyph === '♭')
      return `M${x - 2.4} ${y - 11} V${y + 4} C${x + 5} ${y + 0.5} ${x + 4.5} ${y - 5} ${x - 2.4} ${y - 1.6}`;
    if (glyph === '♮')
      return `M${x - 2} ${y - 8} V${y + 3.2} L${x + 2} ${y + 2} M${x + 2} ${y + 8} V${y - 3.2} L${x - 2} ${y - 2}`;
    return `M${x - 2.8} ${y - 2.8} L${x + 2.8} ${y + 2.8} M${x + 2.8} ${y - 2.8} L${x - 2.8} ${y + 2.8}`;
  };
  const tiePath = (x1: number, x2: number, y: number, up: boolean) => {
    const bend = up ? -5 : 5;
    const mid = (x1 + x2) / 2;
    return `M${x1} ${y} Q${mid} ${y + bend * 1.6} ${x2} ${y} Q${mid} ${y + bend * 1.2} ${x1} ${y}`;
  };

  /** Clave de sol estilizada sobre un pentagrama cuya línea de arriba está en `top`. */
  const trebleClef = (top: number) =>
    `M14 ${top + 33} C20 ${top + 33} 21 ${top + 26} 16 ${top + 24} C10 ${top + 22} 6 ${top + 27} 8 ${top + 32} C10 ${top + 38} 19 ${top + 39} 22 ${top + 34} C25 ${top + 28} 22 ${top + 20} 16 ${top + 16} C9 ${top + 11} 9 ${top + 3} 12 ${top - 4} C14 ${top - 9} 18 ${top - 11} 18 ${top - 6} C18 ${top - 1} 13 ${top + 3} 12 ${top + 10} L15 ${top + 46} C16 ${top + 52} 11 ${top + 54} 8 ${top + 51}`;
  const bassClef = (top: number) =>
    `M6 ${top + 10} C6 ${top + 2} 20 ${top - 1} 22 ${top + 10} C24 ${top + 21} 14 ${top + 31} 4 ${top + 37}`;
</script>

{#snippet staffLines(width: number)}
  {#each staves as staff, index (index)}
    {#each lineYs(staff.top) as y (y)}
      <line x1="0" x2={width} y1={y} y2={y} class="ink-line" />
    {/each}
  {/each}
{/snippet}

{#snippet chordLabel(chord: LaidChord, current: boolean, selected: boolean)}
  {@const mark = marks?.[chord.ref] ?? null}
  {#if current || selected}
    <rect
      x={chord.x - 8}
      y={layout.chordY - 16}
      width={chord.root.length * 8.6 + chord.suffix.length * 5.6 + 10}
      height="21"
      rx="5"
      class={current ? 'chord-current' : 'chord-selected'}
    />
  {/if}
  <text x={chord.x - 4} y={layout.chordY} class="chord-text">
    <tspan class="chord-root">{chord.root}</tspan><tspan class="chord-suffix" dy="-1"
      >{chord.suffix}</tspan
    >
  </text>
  {#if mark}
    <text
      x={chord.x + chord.root.length * 8.6 + chord.suffix.length * 5.6}
      y={layout.chordY - 9}
      class="chord-mark"
      fill={MARKS[mark].color}
      data-testid="staff-mark"
      aria-label={MARKS[mark].text}>{MARKS[mark].glyph}</text
    >
  {/if}
{/snippet}

<section
  aria-label={label}
  class="staff-card overflow-hidden rounded-xl border border-line shadow-card"
  data-testid="staff"
>
  <div class="flex">
    <!-- Cabecera fija: llave, claves, armadura y compás. -->
    <svg
      class="shrink-0"
      width={layout.header.width * SCALE}
      height={layout.height * SCALE}
      viewBox="0 0 {layout.header.width} {layout.height}"
      aria-hidden="true"
    >
      {@render staffLines(layout.header.width)}
      {#if grand}
        <path
          d="M5 {firstTop} C-1 {firstTop + 10} 7 {(firstTop + lastBottom) / 2 - 12} 1 {(firstTop +
            lastBottom) /
            2} C7 {(firstTop + lastBottom) / 2 + 12} -1 {lastBottom - 10} 5 {lastBottom}"
          class="ink-stroke"
          stroke-width="2"
          fill="none"
        />
        <line x1="6" x2="6" y1={firstTop} y2={lastBottom} class="ink-line" stroke-width="1.4" />
      {/if}
      {#each staves as staff, index (index)}
        <g transform="translate({grand ? 6 : 0} 0)">
          {#if staff.clef === 'treble'}
            <path
              d={trebleClef(staff.top)}
              class="ink-stroke"
              stroke-width="2.3"
              fill="none"
              stroke-linecap="round"
            />
            <circle cx="9.6" cy={staff.top + 49.6} r="2.6" class="ink-fill" />
          {:else}
            <path
              d={bassClef(staff.top)}
              class="ink-stroke"
              stroke-width="2.8"
              fill="none"
              stroke-linecap="round"
            />
            <circle cx="7" cy={staff.top + 10} r="3.2" class="ink-fill" />
            <circle cx="27" cy={staff.top + 5} r="1.7" class="ink-fill" />
            <circle cx="27" cy={staff.top + 15} r="1.7" class="ink-fill" />
          {/if}
        </g>
        <text
          x={layout.header.timeX + 7}
          y={staff.top + 14}
          class="ink-fill time-digit"
          text-anchor="middle">{layout.header.time.numerator}</text
        >
        <text
          x={layout.header.timeX + 7}
          y={staff.top + 34}
          class="ink-fill time-digit"
          text-anchor="middle">{layout.header.time.denominator}</text
        >
      {/each}
      {#each layout.header.keyAccidentals as accidental, index (index)}
        <path
          d={accidentalPath(accidental.glyph, accidental.x + 4, accidental.y)}
          class="ink-stroke"
          stroke-width="1.3"
          fill="none"
        />
      {/each}
    </svg>

    <div bind:this={scroller} class="min-w-0 flex-1 overflow-x-auto" data-testid="staff-scroll">
      <svg
        width={layout.width * SCALE}
        height={layout.height * SCALE}
        viewBox="0 0 {layout.width} {layout.height}"
        role="group"
        aria-label="{label}: {layout.bars.length} compases"
      >
        <defs>
          <linearGradient id={gradientId} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stop-color="var(--pl-hand-right)" />
            <stop offset={grand ? '42%' : '45%'} stop-color="var(--pl-hand-right)" />
            <stop offset={grand ? '58%' : '55%'} stop-color="var(--pl-hand-left)" />
            <stop offset="100%" stop-color="var(--pl-hand-left)" />
          </linearGradient>
        </defs>

        {#each layout.bars as bar (bar.index)}
          {#if inLoop(bar.start)}
            <rect
              x={bar.x}
              y={playTop}
              width={bar.width}
              height={playBottom - playTop}
              class="loop-fill"
            />
          {/if}
          {#if startBar === bar.index && !running}
            <rect
              x={bar.x}
              y={playTop}
              width={bar.width}
              height={playBottom - playTop}
              class="start-fill"
            />
          {/if}
        {/each}

        {@render staffLines(layout.width)}

        {#each layout.bars as bar (bar.index)}
          {#if bar.index > 0}
            <line
              x1={bar.x}
              x2={bar.x}
              y1={firstTop}
              y2={lastBottom}
              class="ink-line"
              stroke-width={bar.section ? 2.4 : 1.1}
            />
          {/if}
          {#if bar.section}
            {@const width = bar.section.length * 5.6 + 10}
            <g aria-hidden="true">
              <rect
                x={bar.x + 4}
                y={layout.sectionY - 9}
                {width}
                height="13"
                rx="2"
                class="section-box"
              />
              <text x={bar.x + 9} y={layout.sectionY + 0.5} class="section-text"
                >{bar.section.toUpperCase()}</text
              >
            </g>
          {/if}
          {#if onselectbar}
            <g
              role="button"
              tabindex="0"
              class="bar-number"
              aria-label="Empezar desde el compás {bar.index + 1}"
              aria-pressed={startBar === bar.index}
              onclick={() => onselectbar(bar.index)}
              onkeydown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault();
                  onselectbar(bar.index);
                }
              }}
            >
              <rect
                x={bar.x + 1}
                y={firstTop - 15}
                width="16"
                height="12"
                rx="3"
                fill="transparent"
              />
              <text x={bar.x + 3} y={firstTop - 6} class="bar-number-text">{bar.index + 1}</text>
            </g>
          {/if}
        {/each}
        {#if layout.bars.length > 0}
          {@const end = layout.width - 1}
          <line x1={end - 4} x2={end - 4} y1={firstTop} y2={lastBottom} class="ink-line" />
          <line x1={end} x2={end} y1={firstTop} y2={lastBottom} class="ink-line" stroke-width="3" />
        {/if}

        <!-- Cifrado sobre el pentagrama. -->
        {#each layout.chords as chord, index (index)}
          {@const current = currentRef === chord.ref}
          {@const selected = selectedRef === chord.ref}
          {#if onselectchord}
            <g
              class="chord"
              role="button"
              tabindex="0"
              aria-label="Ver y oír {chord.label}"
              aria-pressed={selected}
              aria-current={current ? 'step' : undefined}
              data-testid="staff-chord"
              onclick={() => onselectchord(chord.ref)}
              onkeydown={(event) => onChordKey(event, chord.ref)}
            >
              {@render chordLabel(chord, current, selected)}
            </g>
          {:else}
            <g
              class="chord"
              aria-label={chord.label}
              aria-current={current ? 'step' : undefined}
              data-testid="staff-chord"
            >
              {@render chordLabel(chord, current, selected)}
            </g>
          {/if}
        {/each}

        <!-- Letra en gris, entre los pentagramas (o bajo el único). -->
        {#each layout.lyrics as lyric, index (index)}
          <text x={lyric.x - 4} y={layout.lyricY} class="lyric">{lyric.text}</text>
        {/each}

        <!-- Barra que avanza con lo que suena: naranja en la derecha y cian en la izquierda. -->
        {#if playX !== null}
          <rect
            x={playX - 5}
            y={playTop}
            width="10"
            height={playBottom - playTop}
            fill="url(#{gradientId})"
            class="playhead"
            data-testid="staff-playhead"
          />
        {/if}

        <!-- Figuras. -->
        {#each layout.ties as tie, index (index)}
          <path
            d={tiePath(tie.x1, tie.x2, tie.y, tie.up)}
            class="ink-fill ink-stroke"
            stroke-width="0.6"
          />
        {/each}
        {#each layout.tuplets as tuplet, index (index)}
          {@const mid = (tuplet.x1 + tuplet.x2) / 2}
          {@const hook = tuplet.up ? 3 : -3}
          <path
            d="M{tuplet.x1} {tuplet.y + hook} V{tuplet.y} H{mid - 5} M{mid +
              5} {tuplet.y} H{tuplet.x2} V{tuplet.y + hook}"
            class="ink-stroke"
            stroke-width="0.9"
            fill="none"
          />
          <text x={mid} y={tuplet.y + 3} class="tuplet-text" text-anchor="middle">3</text>
        {/each}
        {#each layout.beams as beam, index (index)}
          {@const t = beam.up ? 4.4 : -4.4}
          <polygon
            points="{beam.x1},{beam.y1} {beam.x2},{beam.y2} {beam.x2},{beam.y2 +
              t} {beam.x1},{beam.y1 + t}"
            class="ink-fill"
          />
        {/each}
        {#each layout.notes as note (note.id)}
          {@const on = active.has(note.id)}
          {@const color = on ? staffColor(note.staff) : null}
          <g class="note" class:on data-active={on} style:--hand={color}>
            {#if note.rest}
              {#if note.value === 1 || note.wholeBar}
                <rect x={note.x - 5} y={note.restY - 10} width="10" height="5" class="ink-fill" />
              {:else if note.value === 2}
                <rect x={note.x - 5} y={note.restY - 5} width="10" height="5" class="ink-fill" />
              {:else}
                <path
                  d={restPath(note)}
                  class="ink-stroke"
                  stroke-width="2"
                  fill="none"
                  stroke-linejoin="round"
                />
                {#if note.value >= 8}
                  {#each { length: note.value === 16 ? 2 : 1 }, flag (flag)}
                    <circle
                      cx={note.x - 3.5}
                      cy={note.restY - 5 + flag * 7}
                      r="1.9"
                      class="ink-fill"
                    />
                  {/each}
                {/if}
              {/if}
              {#if note.dots}
                <circle cx={note.x + 9} cy={note.restY - 3} r="1.5" class="ink-fill" />
              {/if}
            {:else}
              {#each note.heads as head, index (index)}
                {#each head.ledgers as y (y)}
                  <line
                    x1={note.x + head.dx - head.width / 2 - 3}
                    x2={note.x + head.dx + head.width / 2 + 3}
                    y1={y}
                    y2={y}
                    class="ink-line"
                    stroke-width="1.2"
                  />
                {/each}
              {/each}
              {#if note.stem}
                <line
                  x1={note.stem.x}
                  x2={note.stem.x}
                  y1={note.stem.y1}
                  y2={note.stem.y2}
                  class="ink-line stem"
                  stroke-width="1.25"
                />
              {/if}
              {#each { length: note.flags }, flag (flag)}
                <path d={flagPath(note, flag)} class="ink-stroke" stroke-width="1.9" fill="none" />
              {/each}
              {#each note.heads as head, index (index)}
                {@const hx = note.x + head.dx}
                {#if head.accidental}
                  <path
                    d={accidentalPath(head.accidental, hx + head.accDx, head.y)}
                    class="ink-stroke"
                    stroke-width="1.3"
                    fill="none"
                  />
                {/if}
                {#if layout.labels}
                  <rect
                    x={hx - head.width / 2}
                    y={head.y - PILL_HEIGHT / 2}
                    width={head.width}
                    height={PILL_HEIGHT}
                    rx={PILL_HEIGHT / 2}
                    class={filled(note) ? 'pill-filled' : 'pill-hollow'}
                  />
                  <text
                    x={hx}
                    y={head.y + 0.4}
                    class={filled(note) ? 'pill-text-filled' : 'pill-text-hollow'}
                    text-anchor="middle"
                    dominant-baseline="central">{head.label}</text
                  >
                {:else if note.value === 1}
                  <ellipse
                    cx={hx}
                    cy={head.y}
                    rx="6.2"
                    ry="4.2"
                    class="head-hollow"
                    stroke-width="2.2"
                  />
                {:else}
                  <ellipse
                    cx={hx}
                    cy={head.y}
                    rx="5.6"
                    ry="3.9"
                    transform="rotate(-20 {hx} {head.y})"
                    class={filled(note) ? 'head-filled' : 'head-hollow'}
                    stroke-width="1.6"
                  />
                {/if}
                {#if note.dots}
                  <circle cx={hx + head.width / 2 + 4} cy={head.dotY} r="1.5" class="ink-fill" />
                {/if}
              {/each}
            {/if}
          </g>
        {/each}
      </svg>
    </div>
  </div>
</section>

<style>
  .staff-card {
    background: var(--pl-staff-paper);
    color: var(--pl-staff-ink);
  }

  .ink-line {
    stroke: var(--pl-staff-ink);
    stroke-width: 1;
  }

  .ink-stroke {
    stroke: var(--pl-staff-ink);
  }

  .ink-fill {
    fill: var(--pl-staff-ink);
  }

  .tuplet-text {
    fill: var(--pl-staff-ink);
    font-size: 8.5px;
    font-style: italic;
    font-weight: 800;
  }

  .time-digit {
    font-size: 20px;
    font-weight: 900;
  }

  .section-box {
    fill: var(--pl-staff-paper);
    stroke: var(--pl-staff-ink);
    stroke-width: 1.2;
  }

  .section-text {
    fill: var(--pl-staff-ink);
    font-size: 8.5px;
    font-weight: 800;
    letter-spacing: 0.04em;
  }

  .bar-number {
    cursor: pointer;
    outline: none;
  }

  .bar-number-text {
    fill: var(--pl-staff-lyric);
    font-size: 7.5px;
    font-weight: 700;
  }

  .bar-number[aria-pressed='true'] .bar-number-text {
    fill: var(--pl-accent);
  }

  .bar-number:focus-visible rect,
  .chord:focus-visible .chord-text {
    outline: 2px solid var(--pl-accent);
  }

  .chord[role='button'] {
    cursor: pointer;
    outline: none;
  }

  .chord:focus-visible .chord-text {
    text-decoration: underline;
    text-decoration-color: var(--pl-accent);
  }

  .chord-text {
    fill: var(--pl-staff-ink);
    font-weight: 800;
  }

  .chord-root {
    font-size: 15px;
  }

  .chord-suffix {
    font-size: 10px;
  }

  .chord-mark {
    font-size: 10px;
    font-weight: 800;
  }

  .chord-current {
    fill: var(--pl-accent-soft);
    stroke: var(--pl-accent);
    stroke-width: 1.2;
  }

  .chord-selected {
    fill: var(--pl-accent-soft);
  }

  .lyric {
    fill: var(--pl-staff-lyric);
    font-size: 8px;
    font-weight: 500;
  }

  .loop-fill {
    fill: var(--pl-accent-soft);
    opacity: 0.55;
  }

  .start-fill {
    fill: var(--pl-surface-2);
    opacity: 0.7;
  }

  .playhead {
    opacity: 0.78;
  }

  .pill-filled {
    fill: var(--pl-staff-ink);
  }

  .pill-hollow {
    fill: var(--pl-staff-paper);
    stroke: var(--pl-staff-ink);
    stroke-width: 1.3;
  }

  .pill-text-filled {
    fill: var(--pl-staff-pill-ink);
    font-size: 7.2px;
    font-weight: 800;
  }

  .pill-text-hollow {
    fill: var(--pl-staff-ink);
    font-size: 7.2px;
    font-weight: 800;
  }

  .head-filled {
    fill: var(--pl-staff-ink);
  }

  .head-hollow {
    fill: var(--pl-staff-paper);
    stroke: var(--pl-staff-ink);
  }

  /* La nota que suena toma el color de su mano. */
  .note.on .pill-filled,
  .note.on .head-filled {
    fill: var(--hand);
  }

  .note.on .pill-hollow,
  .note.on .head-hollow {
    stroke: var(--hand);
    fill: color-mix(in srgb, var(--hand) 22%, var(--pl-staff-paper));
  }

  .note.on .stem {
    stroke: var(--hand);
  }
</style>
