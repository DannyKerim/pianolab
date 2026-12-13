<script lang="ts">
  import { chordSymbol, type Notation } from '../../core/theory';
  import type { Song } from '../../core/song';

  let {
    song,
    notation,
    currentIndex = null,
    visibleLines: size,
    class: className = '',
  }: {
    song: Song;
    notation: Notation;
    currentIndex?: number | null;
    /** Cuántas líneas se muestran a la vez. Sin él se ve toda la letra, con desplazamiento que sigue al acorde. */
    visibleLines?: number;
    class?: string;
  } = $props();

  let container = $state<HTMLElement>();

  const hasLyrics = $derived(
    song.lines.some(
      (line) => line.lead.trim() !== '' || line.parts.some((part) => part.text.trim() !== ''),
    ),
  );

  /** La línea donde está el acorde actual; antes de empezar, la primera. */
  const currentLine = $derived.by(() => {
    if (currentIndex === null) return 0;
    const found = song.lines.findIndex((line) =>
      line.parts.some((part) => part.event === currentIndex),
    );
    if (found >= 0) return found;
    // Un acorde sin letra propia: la última línea que empezó antes.
    const event = song.events[currentIndex];
    let last = 0;
    song.lines.forEach((line, index) => {
      if (event && line.line <= event.line) last = index;
    });
    return last;
  });

  const shown = $derived.by(() => {
    if (size === undefined) return song.lines.map((line, index) => ({ line, index }));
    const start = Math.max(0, Math.min(currentLine - 1, song.lines.length - size));
    return song.lines
      .slice(start, start + size)
      .map((line, offset) => ({ line, index: start + offset }));
  });

  // Con toda la letra a la vista, la línea actual se mantiene en el primer tercio del recuadro.
  $effect(() => {
    const box = container;
    if (!box || size !== undefined || typeof box.scrollTo !== 'function') return;
    const row = box.querySelector<HTMLElement>(`[data-line="${currentLine}"]`);
    if (!row) return;
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    box.scrollTo({
      top: Math.max(0, row.offsetTop - box.offsetTop - box.clientHeight / 3),
      behavior: reduce ? 'auto' : 'smooth',
    });
  });

  function symbolOf(eventIndex: number): string {
    const event = song.events[eventIndex];
    return event?.chord ? chordSymbol(event.chord, notation) : (event?.symbol ?? '');
  }
</script>

<section
  bind:this={container}
  aria-label="Letra"
  class="relative flex flex-col gap-3 rounded-2xl border border-line bg-surface p-4 shadow-card {size ===
  undefined
    ? 'overflow-y-auto'
    : ''} {className}"
  data-testid="lyrics"
>
  {#if !hasLyrics}
    <p class="text-sm text-muted">
      Esta canción no tiene letra: solo se ven los acordes en el carril.
    </p>
  {:else}
    {#each shown as { line, index } (index)}
      <p
        class="flex flex-wrap items-end gap-y-1 text-lg leading-tight transition-opacity data-[current=true]:font-semibold data-[past=true]:opacity-50 motion-reduce:transition-none"
        data-line={index}
        data-current={index === currentLine && currentIndex !== null}
        data-past={index < currentLine}
      >
        {#if line.lead.trim() !== ''}
          <span class="pt-5 whitespace-pre-wrap">{line.lead}</span>
        {/if}
        {#each line.parts as part (part.event)}
          <span class="inline-flex flex-col">
            <span
              class="min-h-5 pr-2 text-sm font-bold text-accent data-[current=true]:rounded data-[current=true]:bg-accent data-[current=true]:px-1 data-[current=true]:text-on-accent"
              data-current={part.event === currentIndex}
            >
              {symbolOf(part.event)}
            </span>
            <span class="whitespace-pre-wrap">{part.text === '' ? ' ' : part.text}</span>
          </span>
        {/each}
      </p>
    {/each}
  {/if}
</section>
