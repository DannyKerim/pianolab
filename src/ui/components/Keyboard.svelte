<script lang="ts" module>
  export type KeyRole = 'root' | 'third' | 'fifth' | 'seventh' | 'ext' | 'bass';

  export interface KeyHighlight {
    midi: number;
    role: KeyRole;
    /** Texto corto sobre la tecla, por ejemplo el nombre de la nota. */
    label?: string;
    /** Marca adicional sobre la tecla, por ejemplo "3" para la tercera. */
    badge?: string;
    /** Descripción para lectores de pantalla ("tercera del acorde"). */
    description?: string;
    /** Tecla donde estaba esta nota antes del último cambio. Se dibuja un aro fantasma. */
    fromMidi?: number;
    /** Símbolo sobre la etiqueta, por ejemplo "▲" para la nota más aguda. Decorativo. */
    mark?: string;
    /** Color propio (variable CSS de los tokens) en lugar del color por rol. */
    color?: string;
  }

  /** Marca pequeña en la parte alta de una tecla, por ejemplo el grado de la escala. */
  export interface KeyMark {
    midi: number;
    label: string;
    glyph?: string;
    color: string;
    /** Para lectores de pantalla. */
    description?: string;
  }

  export type KeySource = 'touch' | 'pc-keyboard' | 'keyboard';
</script>

<script lang="ts">
  import { untrack } from 'svelte';
  import { SvelteMap, SvelteSet } from 'svelte/reactivity';
  import { formatNote, midiNoteName, sharpName, type Notation } from '../../core/theory';
  import {
    PC_KEY_OFFSETS,
    PIANO_HIGH_MIDI,
    PIANO_LOW_MIDI,
    buildKeys,
    centeredStart,
    countWhiteKeys,
    includeRange,
    visibleWhiteKeys,
  } from './keyboard-layout';

  let {
    lowMidi = PIANO_LOW_MIDI,
    highMidi = PIANO_HIGH_MIDI,
    highlights = [],
    morphId = 0,
    label = 'Teclado de piano',
    labelFor = midiNoteName,
    pcKeyboard = true,
    pcBaseMidi = 60,
    pcLowerShift = 0,
    marks = [],
    heightClass = 'h-44 md:h-56',
    fixedCenter,
    showHint = true,
    externalPressed = [],
    followPlayed = false,
    followNotes = [],
    stickers = null,
    onnoteon,
    onnoteoff,
    onpressedchange,
  }: {
    lowMidi?: number;
    highMidi?: number;
    highlights?: KeyHighlight[];
    /** Cambia con cada transición para reiniciar la animación de las notas que se mueven. */
    morphId?: number;
    label?: string;
    /** Nombre accesible de una tecla sin resaltar. */
    labelFor?: (midi: number) => string;
    pcKeyboard?: boolean;
    pcBaseMidi?: number;
    /** Semitonos que baja una nota del teclado del ordenador si se pulsa con Mayús (para la mano izquierda). */
    pcLowerShift?: number;
    /** Marcas por tecla (grados de la escala) que acompañan al resaltado del acorde. */
    marks?: KeyMark[];
    /** Clases de Tailwind para la altura del teclado. */
    heightClass?: string;
    /** Si se indica, la ventana se centra siempre en esta nota y no sigue a las resaltadas. */
    fixedCenter?: number;
    /** Muestra la ayuda del teclado del ordenador bajo el piano. */
    showHint?: boolean;
    /** Notas que suenan fuera del teclado (un MIDI), dibujadas como pulsadas. */
    externalPressed?: readonly number[];
    /**
     * La ventana se centra en lo último que se tocó: con dos manos, en el punto medio entre las
     * notas de ambas. La guía (`highlights`) nunca queda fuera de la ventana si cabe.
     */
    followPlayed?: boolean;
    /** Notas que suenan desde otras entradas (un MIDI), solo para seguirlas; no se dibujan pulsadas. */
    followNotes?: readonly number[];
    /** Pegatina con el nombre de la nota al pie de cada tecla blanca, en esta notación, o null. */
    stickers?: Notation | null;
    onnoteon?: (midi: number, source: KeySource) => void;
    onnoteoff?: (midi: number, source: KeySource) => void;
    /** Avisa con todas las notas que suenan ahora, de grave a aguda, tras cada pulsar o soltar. */
    onpressedchange?: (midis: number[]) => void;
  } = $props();

  const ROLE_VAR: Record<KeyRole, string> = {
    root: 'var(--pl-int-root)',
    third: 'var(--pl-int-third)',
    fifth: 'var(--pl-int-fifth)',
    seventh: 'var(--pl-int-seventh)',
    ext: 'var(--pl-int-ext)',
    bass: 'var(--pl-int-bass)',
  };

  const keys = $derived(buildKeys(lowMidi, highMidi));
  const total = $derived(countWhiteKeys(lowMidi, highMidi));
  const byMidi = $derived(new Map(highlights.map((h) => [h.midi, h])));
  const markByMidi = $derived(new Map(marks.map((m) => [m.midi, m])));
  const ghosts = $derived(
    new Map(
      highlights.flatMap((h) => (h.fromMidi !== undefined ? [[h.fromMidi, h] as const] : [])),
    ),
  );

  let width = $state(0);
  const visible = $derived(visibleWhiteKeys(width, total));
  /** Notas más grave y más aguda de lo último que se tocó, o null mientras no se haya tocado nada. */
  let playedSpan = $state<[number, number] | null>(null);
  const autoStart = $derived.by(() => {
    const reference =
      playedSpan ?? (fixedCenter === undefined ? highlights.map((h) => h.midi) : [fixedCenter]);
    const centered = centeredStart(keys, reference, visible, total);
    return playedSpan
      ? includeRange(
          centered,
          keys,
          highlights.map((h) => h.midi),
          visible,
          total,
        )
      : centered;
  });
  let manualStart = $state<number | null>(null);
  const start = $derived(Math.min(Math.max(0, total - visible), manualStart ?? autoStart));

  // Al cambiar de acorde la ventana vuelve a centrarse en sus notas.
  $effect(() => {
    void highlights;
    if (fixedCenter === undefined) manualStart = null;
  });

  // Con centro fijo, un centro nuevo (otro acorde pedido) también recoloca la ventana.
  $effect(() => {
    void fixedCenter;
    manualStart = null;
  });

  const pressed = new SvelteSet<number>();
  const externalSet = $derived(new Set(externalPressed));
  const isPressed = (midi: number) => pressed.has(midi) || externalSet.has(midi);
  const holders = new SvelteMap<string, { midi: number; source: KeySource }>();
  let focusMidi = $state<number | null>(null);
  const tabStop = $derived(
    focusMidi ??
      highlights[0]?.midi ??
      keys.find((k) => !k.isBlack && k.midi >= 60)?.midi ??
      lowMidi,
  );

  // Seguir lo tocado: las notas de los últimos dos segundos (las dos manos) fijan el centro, y se
  // recoloca al soltar para que ninguna tecla se mueva bajo un dedo que sigue pulsando.
  const FOLLOW_WINDOW_MS = 2000;
  const SETTLE_MS = 180;
  const recent: { midi: number; t: number }[] = [];
  let settleTimer: ReturnType<typeof setTimeout> | null = null;

  function logOnset(midi: number) {
    if (followPlayed) recent.push({ midi, t: performance.now() });
  }

  function settle() {
    settleTimer = null;
    if (!followPlayed || recent.length === 0) return;
    if ([...holders.values()].some((held) => held.source === 'touch')) return;
    const last = Math.max(...recent.map((entry) => entry.t));
    const group = recent.filter((entry) => last - entry.t <= FOLLOW_WINDOW_MS);
    recent.splice(0, recent.length, ...group);
    const midis = group.map((entry) => entry.midi);
    playedSpan = [Math.min(...midis), Math.max(...midis)];
    manualStart = null;
  }

  function scheduleSettle() {
    if (!followPlayed) return;
    if (settleTimer !== null) clearTimeout(settleTimer);
    settleTimer = setTimeout(settle, SETTLE_MS);
  }

  let previousFollow = new Set<number>();
  $effect(() => {
    const current = new Set([...externalPressed, ...followNotes]);
    untrack(() => {
      for (const midi of current)
        if (!previousFollow.has(midi) && !pressed.has(midi)) logOnset(midi);
      if ([...previousFollow].some((midi) => !current.has(midi))) scheduleSettle();
      previousFollow = current;
    });
  });

  $effect(() => () => {
    if (settleTimer !== null) clearTimeout(settleTimer);
  });

  function notifyPressed() {
    onpressedchange?.([...pressed].sort((a, b) => a - b));
  }

  function press(holder: string, midi: number, source: KeySource) {
    if (holders.has(holder)) return;
    holders.set(holder, { midi, source });
    if (!pressed.has(midi)) {
      pressed.add(midi);
      logOnset(midi);
      onnoteon?.(midi, source);
      notifyPressed();
    }
  }

  function release(holder: string) {
    const held = holders.get(holder);
    if (!held) return;
    holders.delete(holder);
    const stillHeld = [...holders.values()].some((other) => other.midi === held.midi);
    if (!stillHeld) {
      pressed.delete(held.midi);
      scheduleSettle();
      onnoteoff?.(held.midi, held.source);
      notifyPressed();
    }
  }

  function releaseAll() {
    for (const holder of [...holders.keys()]) release(holder);
  }

  function onPointerDown(event: PointerEvent, midi: number) {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    event.preventDefault();
    press(`pointer:${event.pointerId}`, midi, 'touch');
  }

  function onPointerEnd(event: PointerEvent) {
    release(`pointer:${event.pointerId}`);
  }

  function shiftWindow(deltaWhites: number) {
    manualStart = Math.min(Math.max(0, total - visible), start + deltaWhites);
  }

  function ensureVisible(midi: number) {
    const key = keys.find((k) => k.midi === midi);
    if (!key) return;
    if (key.whiteIndex < start) manualStart = Math.max(0, key.whiteIndex);
    else if (key.whiteIndex >= start + visible) manualStart = key.whiteIndex - visible + 1;
  }

  function moveFocus(from: number, delta: number | 'start' | 'end') {
    const target =
      delta === 'start'
        ? lowMidi
        : delta === 'end'
          ? highMidi
          : Math.min(highMidi, Math.max(lowMidi, from + delta));
    focusMidi = target;
    ensureVisible(target);
    queueMicrotask(() =>
      document
        .querySelector<HTMLElement>(`[data-key-midi="${target}"]`)
        ?.focus({ preventScroll: true }),
    );
  }

  function onKeyDown(event: KeyboardEvent, midi: number) {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      if (!event.repeat) press(`key:${midi}`, midi, 'keyboard');
    } else if (event.key === 'ArrowRight' || event.key === 'ArrowUp') {
      event.preventDefault();
      moveFocus(midi, 1);
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowDown') {
      event.preventDefault();
      moveFocus(midi, -1);
    } else if (event.key === 'Home') {
      event.preventDefault();
      moveFocus(midi, 'start');
    } else if (event.key === 'End') {
      event.preventDefault();
      moveFocus(midi, 'end');
    }
  }

  function onKeyUp(event: KeyboardEvent, midi: number) {
    if (event.key === 'Enter' || event.key === ' ') release(`key:${midi}`);
  }

  /** Campos donde las letras son texto. Un radio, un deslizador o un botón con el foco no cuentan. */
  const NON_TEXT_INPUTS = new Set(['radio', 'checkbox', 'range', 'button', 'submit', 'reset']);

  function isTypingTarget(target: EventTarget | null): boolean {
    if (!(target instanceof HTMLElement)) return false;
    if (target.isContentEditable) return true;
    if (target instanceof HTMLInputElement) return !NON_TEXT_INPUTS.has(target.type);
    return target.tagName === 'TEXTAREA' || target.tagName === 'SELECT';
  }

  function onWindowKeyDown(event: KeyboardEvent) {
    if (!pcKeyboard || event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
    const offset = PC_KEY_OFFSETS[event.code];
    if (offset === undefined || isTypingTarget(event.target)) return;
    const midi = pcBaseMidi + offset - (event.shiftKey ? pcLowerShift : 0);
    if (midi < lowMidi || midi > highMidi) return;
    press(`code:${event.code}`, midi, 'pc-keyboard');
  }

  function onWindowKeyUp(event: KeyboardEvent) {
    release(`code:${event.code}`);
  }

  function nameOf(midi: number): string {
    const highlight = byMidi.get(midi);
    const extra = highlight?.description ? `, ${highlight.description}` : '';
    const ghost = ghosts.has(midi) ? ', posición anterior de una nota' : '';
    const mark = markByMidi.get(midi)?.description;
    return `${labelFor(midi)}${extra}${ghost}${mark ? `, ${mark}` : ''}`;
  }

  const atStart = $derived(start <= 0);
  const atEnd = $derived(start >= total - visible);
</script>

<svelte:window
  onkeydown={onWindowKeyDown}
  onkeyup={onWindowKeyUp}
  onblur={releaseAll}
  onpointerup={onPointerEnd}
  onpointercancel={onPointerEnd}
/>

<div class="flex flex-col gap-2">
  {#if visible < total}
    <div class="flex items-center justify-between text-xs text-muted">
      <button
        type="button"
        class="inline-flex min-h-11 items-center gap-1 rounded-full px-3 hover:bg-surface-2 disabled:opacity-40"
        disabled={atStart}
        aria-label="Mover el teclado a los graves"
        onclick={() => shiftWindow(-7)}
      >
        <span aria-hidden="true">◀</span> Graves
      </button>
      <button
        type="button"
        class="inline-flex min-h-11 items-center gap-1 rounded-full px-3 hover:bg-surface-2 disabled:opacity-40"
        disabled={atEnd}
        aria-label="Mover el teclado a los agudos"
        onclick={() => shiftWindow(7)}
      >
        Agudos <span aria-hidden="true">▶</span>
      </button>
    </div>
  {/if}

  <div
    role="group"
    aria-label={label}
    bind:clientWidth={width}
    class="relative overflow-hidden rounded-xl border border-line bg-surface-2 select-none {heightClass}"
    style="touch-action: none; -webkit-touch-callout: none;"
    oncontextmenu={(event) => event.preventDefault()}
  >
    <div
      class="track absolute inset-y-0 left-0"
      style:width="{(total / visible) * 100}%"
      style:transform="translateX(-{(start / total) * 100}%)"
    >
      {#each keys as key (key.midi)}
        {@const highlight = byMidi.get(key.midi)}
        {@const ghost = ghosts.get(key.midi)}
        <button
          type="button"
          data-key-midi={key.midi}
          tabindex={tabStop === key.midi ? 0 : -1}
          aria-label={nameOf(key.midi)}
          aria-pressed={isPressed(key.midi)}
          class="key absolute top-0 flex flex-col items-center justify-end gap-0.5 text-[10px] leading-none font-semibold {stickers &&
          !key.isBlack
            ? 'pb-6'
            : 'pb-2'}"
          class:black={key.isBlack}
          class:white={!key.isBlack}
          class:is-pressed={isPressed(key.midi)}
          class:is-highlight={highlight !== undefined}
          class:is-ghost={ghost !== undefined}
          class:morph-a={highlight?.fromMidi !== undefined && morphId % 2 === 0}
          class:morph-b={highlight?.fromMidi !== undefined && morphId % 2 === 1}
          style:left="{(key.left / total) * 100}%"
          style:width="{(key.width / total) * 100}%"
          style:--role={highlight
            ? (highlight.color ?? ROLE_VAR[highlight.role])
            : ghost
              ? ROLE_VAR[ghost.role]
              : undefined}
          onpointerdown={(event) => onPointerDown(event, key.midi)}
          onkeydown={(event) => onKeyDown(event, key.midi)}
          onkeyup={(event) => onKeyUp(event, key.midi)}
          onfocus={() => (focusMidi = key.midi)}
        >
          {#if highlight && (highlight.badge || highlight.label)}
            <span class="pill">
              {#if highlight.mark}<span class="mark" aria-hidden="true">{highlight.mark}</span>{/if}
              {#if highlight.badge}<span class="badge">{highlight.badge}</span>{/if}
              {#if highlight.label}<span>{highlight.label}</span>{/if}
            </span>
          {/if}
          {#if stickers && !key.isBlack}
            <span class="sticker" aria-hidden="true" data-testid="key-sticker"
              >{formatNote(sharpName(key.midi % 12), stickers)}</span
            >
          {/if}
        </button>
      {/each}

      {#each keys as key (key.midi)}
        {@const mark = markByMidi.get(key.midi)}
        {#if mark}
          <span
            class="scale-mark"
            class:on-black={key.isBlack}
            class:over-pill={!key.isBlack && byMidi.has(key.midi)}
            aria-hidden="true"
            style:left="{((key.left + key.width / 2) / total) * 100}%"
            style:--mark={mark.color}
          >
            {#if mark.glyph}<span class="glyph">{mark.glyph}</span>{/if}
            <span>{mark.label}</span>
          </span>
        {/if}
      {/each}
    </div>
  </div>

  {#if pcKeyboard && showHint}
    <p class="text-xs text-muted">
      Con el teclado del ordenador: <kbd class="font-mono">A S D F G H J K L Ñ {'{'}</kbd> son las
      teclas blancas y <kbd class="font-mono">W E T Y U O P</kbd> las negras. Con el teclado de piano
      enfocado, usa las flechas y Enter.
    </p>
  {/if}
</div>

<style>
  .track {
    transition: transform 220ms ease-out;
  }

  .key {
    border: 1px solid var(--pl-line);
    padding-inline: 0;
    cursor: pointer;
    color: var(--pl-fg);
    transition:
      background-color 160ms ease-out,
      box-shadow 160ms ease-out;
  }

  .key.white {
    height: 100%;
    background-color: var(--pl-key-white);
    border-radius: 0 0 0.375rem 0.375rem;
  }

  .key.black {
    z-index: 2;
    height: 62%;
    background-color: var(--pl-key-black);
    border-color: var(--pl-key-black);
    border-radius: 0 0 0.25rem 0.25rem;
  }

  .key.is-pressed {
    background-color: var(--pl-key-pressed);
  }

  .key.is-highlight {
    background-color: var(--role);
  }

  .key.is-highlight.is-pressed {
    box-shadow: inset 0 0 0 3px var(--pl-fg);
  }

  /* Posición anterior de una nota: relleno suave, aro del color del rol. */
  .key.is-ghost:not(.is-highlight) {
    background-color: color-mix(in srgb, var(--role) 30%, var(--pl-key-white));
    box-shadow: inset 0 0 0 3px var(--role);
  }

  .key.black.is-ghost:not(.is-highlight) {
    background-color: color-mix(in srgb, var(--role) 70%, var(--pl-key-black));
    border-color: var(--role);
  }

  .pill {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 2px;
    max-width: 100%;
    padding: 3px 4px;
    border-radius: 999px;
    background: var(--pl-surface);
    color: var(--pl-fg);
    box-shadow: 0 0 0 2px var(--role);
  }

  /* Chuleta: el nombre de la tecla blanca pegado a su pie, siempre legible sobre cualquier color. */
  .sticker {
    position: absolute;
    bottom: 3px;
    left: 50%;
    max-width: calc(100% - 2px);
    overflow: hidden;
    padding: 2px 2px;
    border-radius: 4px;
    background: var(--pl-surface-2);
    color: var(--pl-muted);
    font-size: 9px;
    font-weight: 700;
    line-height: 1;
    white-space: nowrap;
    pointer-events: none;
    transform: translateX(-50%);
  }

  .key.is-highlight .sticker,
  .key.is-pressed .sticker {
    background: var(--pl-surface);
    color: var(--pl-fg);
  }

  /* Capa por encima de las teclas negras; deja pasar el toque a la tecla de debajo. */
  .scale-mark {
    position: absolute;
    bottom: 8px;
    z-index: 3;
    display: flex;
    flex-direction: column;
    align-items: center;
    padding: 2px 3px;
    border-radius: 9px;
    background: var(--pl-surface);
    color: var(--pl-fg);
    font-size: 9px;
    font-weight: 700;
    line-height: 1.1;
    white-space: nowrap;
    pointer-events: none;
    transform: translateX(-50%);
    box-shadow: 0 0 0 2px var(--mark);
  }

  .scale-mark.over-pill {
    bottom: 52px;
  }

  .scale-mark.on-black {
    top: 6px;
    bottom: auto;
  }

  .glyph {
    font-size: 8px;
  }

  .badge {
    font-size: 11px;
  }

  .mark {
    font-size: 9px;
    line-height: 1;
  }

  .morph-a {
    animation: pl-morph-a 520ms ease-out;
  }

  .morph-b {
    animation: pl-morph-b 520ms ease-out;
  }

  @keyframes pl-morph-a {
    0% {
      filter: brightness(1.6);
      transform: scaleY(0.96);
    }
    100% {
      filter: none;
      transform: none;
    }
  }

  @keyframes pl-morph-b {
    0% {
      filter: brightness(1.6);
      transform: scaleY(0.96);
    }
    100% {
      filter: none;
      transform: none;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .track,
    .key {
      transition: none;
    }

    .morph-a,
    .morph-b {
      animation: none;
    }
  }
</style>
