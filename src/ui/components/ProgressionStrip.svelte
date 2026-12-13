<script lang="ts">
  import { TONE_INFO } from '../../content/functions';
  import { chordSymbol, type Notation, type ProgressionChord } from '../../core/theory';
  import DualName from './DualName.svelte';
  import FunctionBadge from './FunctionBadge.svelte';

  let {
    chords,
    notation,
    altNotation = null,
    current = null,
  }: {
    chords: ProgressionChord[];
    notation: Notation;
    altNotation?: Notation | null;
    /** Posición del acorde que suena, o null si no suena nada. */
    current?: number | null;
  } = $props();
</script>

<ol
  class="grid grid-cols-4 gap-2 md:grid-cols-6"
  aria-label="Acordes de la progresión"
  data-testid="progression-strip"
>
  {#each chords as entry, index (index)}
    {@const tone = TONE_INFO[entry.tone]}
    <li
      class="flex min-h-20 flex-col items-center justify-center gap-0.5 rounded-xl border border-line px-1 py-2 text-center transition-colors data-[current=true]:ring-4 data-[current=true]:ring-accent"
      style:border-top="4px solid {tone.color}"
      style:background="color-mix(in srgb, {tone.color} 10%, var(--pl-surface))"
      data-current={current === index}
      aria-current={current === index ? 'step' : undefined}
    >
      <span class="text-xs font-semibold text-muted">{entry.numeral}</span>
      <span class="text-lg leading-tight font-bold">
        <DualName
          primary={chordSymbol(entry.chord, notation)}
          secondary={altNotation ? chordSymbol(entry.chord, altNotation) : null}
        />
      </span>
      <FunctionBadge tone={entry.tone} />
      <span class="text-[11px] text-muted">{entry.beats} pulsos</span>
    </li>
  {/each}
</ol>
