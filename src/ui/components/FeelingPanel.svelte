<script lang="ts">
  import { BASS_FEELING, COMPARE_WITH, feelingOf } from '../../content/feelings';
  import {
    chordSymbol,
    describeDiff,
    qualityLabel,
    type Chord,
    type ChordDiff,
    type ChordQuality,
    type Notation,
  } from '../../core/theory';

  let {
    chord,
    notation,
    compared,
    oncompare,
  }: {
    chord: Chord;
    notation: Notation;
    /** Comparación en curso: calidad con la que se contrasta y qué voces cambian. */
    compared: { quality: ChordQuality; diff: ChordDiff } | null;
    oncompare: (quality: ChordQuality) => void;
  } = $props();

  const feeling = $derived(feelingOf(chord.quality));
  const others = $derived(COMPARE_WITH[chord.quality]);
  const plain = $derived({ ...chord, bass: null });
</script>

<div class="flex flex-col gap-4">
  <ul class="flex flex-wrap gap-2" aria-label="Sensaciones">
    {#each feeling.moods as mood (mood)}
      <li class="rounded-full bg-accent-soft px-3 py-1 text-sm font-medium text-accent">{mood}</li>
    {/each}
  </ul>

  <p>{feeling.description}</p>

  {#if chord.bass}
    <p class="rounded-xl bg-surface-2 p-3 text-sm" data-testid="bass-feeling">
      {BASS_FEELING.description}
    </p>
  {/if}

  <section aria-labelledby="refs-title">
    <h3 id="refs-title" class="mb-1 text-sm font-semibold">Dónde suena</h3>
    <ul class="text-sm text-muted">
      {#each feeling.references as reference (reference.title)}
        <li><span class="font-medium text-fg">{reference.title}</span>, {reference.artist}</li>
      {/each}
    </ul>
  </section>

  <section aria-labelledby="compare-title">
    <h3 id="compare-title" class="mb-2 text-sm font-semibold">Compara y escucha la diferencia</h3>
    <div class="flex flex-wrap gap-2">
      {#each others as quality (quality)}
        <button
          type="button"
          class="min-h-11 rounded-full border border-line bg-surface px-4 text-sm font-medium hover:bg-surface-2"
          onclick={() => oncompare(quality)}
        >
          {chordSymbol(plain, notation)} frente a {qualityLabel(quality)}
        </button>
      {/each}
    </div>
    {#if compared}
      <p class="mt-3 rounded-xl bg-surface-2 p-3 text-sm" role="status">
        Suena {chordSymbol(compared.diff.from, notation)} y después {chordSymbol(
          compared.diff.to,
          notation,
        )}:
        {describeDiff(compared.diff, notation).join('; ')}.
      </p>
    {/if}
  </section>
</div>
