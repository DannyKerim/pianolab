<script lang="ts">
  import { LEFT_OCTAVES, RIGHT_OCTAVES, type Hand, type HandOctaves } from '../../core/practice';
  import type { Notation } from '../../core/theory';
  import SegmentedControl from './SegmentedControl.svelte';

  let {
    octaves,
    notation,
    name,
    disabled = false,
    onchange,
  }: {
    octaves: HandOctaves;
    notation: Notation;
    /** Prefijo único de los grupos de opciones. */
    name: string;
    disabled?: boolean;
    onchange: (hand: Hand, octave: number) => void;
  } = $props();

  const root = $derived(notation === 'latina' ? 'Do' : 'C');
  const range = (min: number, max: number) =>
    Array.from({ length: max - min + 1 }, (_, index) => min + index);

  const rows = $derived([
    {
      hand: 'right' as const,
      legend: 'Octava de la mano derecha',
      values: range(RIGHT_OCTAVES.min, RIGHT_OCTAVES.max),
    },
    {
      hand: 'left' as const,
      legend: 'Octava de la mano izquierda',
      values: range(LEFT_OCTAVES.min, LEFT_OCTAVES.max),
    },
  ]);
</script>

<div class="flex flex-col gap-3" data-testid="hand-octaves">
  {#each rows as row (row.hand)}
    <SegmentedControl
      legend={row.legend}
      name="{name}-{row.hand}"
      options={row.values.map((octave) => ({
        value: String(octave),
        label: String(octave),
        title: `${root}${octave} es el ${root} de esta octava`,
        disabled,
      }))}
      value={String(octaves[row.hand])}
      onchange={(value) => onchange(row.hand, Number(value))}
    />
  {/each}
  <p class="text-xs text-muted">
    La octava 4 es la del {root} central (el {root} más cercano al centro del piano). La izquierda siempre
    queda por debajo de la derecha.
  </p>
</div>
