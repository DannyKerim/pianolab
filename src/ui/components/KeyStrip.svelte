<script lang="ts">
  import { TONE_INFO } from '../../content/functions';
  import {
    chordLongName,
    chordSymbol,
    type Chord,
    type KeyChord,
    type Notation,
  } from '../../core/theory';
  import DualName from './DualName.svelte';
  import FunctionBadge from './FunctionBadge.svelte';

  let {
    chords,
    notation,
    altNotation = null,
    active = null,
    playing = false,
    onselect,
  }: {
    chords: KeyChord[];
    notation: Notation;
    altNotation?: Notation | null;
    /** Acorde que se está explorando; se marca el que coincida. */
    active?: Chord | null;
    /** Hay una progresión sonando: el acorde activo se resalta con más fuerza. */
    playing?: boolean;
    onselect: (entry: KeyChord) => void;
  } = $props();

  function isActive(entry: KeyChord): boolean {
    return (
      active !== null &&
      active.rootPitchClass === entry.chord.rootPitchClass &&
      active.quality === entry.chord.quality
    );
  }
</script>

<div class="@container">
  <ul
    class="grid grid-cols-4 gap-2 @[38rem]:grid-cols-7"
    aria-label="Acordes de la tonalidad"
    data-testid="key-strip"
  >
    {#each chords as entry, index (index)}
      {@const tone = TONE_INFO[entry.tone]}
      <li class="contents">
        <button
          type="button"
          class="flex min-h-20 flex-col items-center justify-center gap-0.5 rounded-xl border border-line px-1 py-2 text-center transition-colors hover:brightness-95 aria-pressed:ring-2 aria-pressed:ring-accent data-[playing=true]:ring-4 data-[playing=true]:ring-accent"
          style:border-top="4px solid {tone.color}"
          style:background="color-mix(in srgb, {tone.color} 10%, var(--pl-surface))"
          aria-pressed={isActive(entry)}
          data-playing={playing && isActive(entry)}
          aria-label="{entry.numeral}: {chordLongName(
            entry.chord,
            notation,
          )}, {tone.label}{playing && isActive(entry) ? ', suena ahora' : ''}"
          onclick={() => onselect(entry)}
        >
          <span class="text-xs font-semibold text-muted">{entry.numeral}</span>
          <span class="text-lg leading-tight font-bold">
            <DualName
              primary={chordSymbol(entry.chord, notation)}
              secondary={altNotation ? chordSymbol(entry.chord, altNotation) : null}
            />
          </span>
          <FunctionBadge tone={entry.tone} />
        </button>
      </li>
    {/each}
  </ul>
</div>
