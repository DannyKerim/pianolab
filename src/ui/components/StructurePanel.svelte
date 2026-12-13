<script lang="ts">
  import DualName from './DualName.svelte';
  import {
    chordSteps,
    formatNote,
    intervalLabel,
    noteRoleLabel,
    qualityFormula,
    type Chord,
    type ChordDiff,
    type ChordNote,
    type Notation,
  } from '../../core/theory';

  let {
    chord,
    notation,
    altNotation = null,
    diff,
  }: {
    chord: Chord;
    notation: Notation;
    altNotation?: Notation | null;
    diff: ChordDiff | null;
  } = $props();

  const ROLE_VAR: Record<string, string> = {
    root: 'var(--pl-int-root)',
    third: 'var(--pl-int-third)',
    fifth: 'var(--pl-int-fifth)',
    seventh: 'var(--pl-int-seventh)',
    ext: 'var(--pl-int-ext)',
  };

  function roleName(note: ChordNote): string {
    const label = noteRoleLabel(note).replace(/^la /, '');
    return label.replace(/^./, (c) => c.toUpperCase());
  }

  const steps = $derived(chordSteps(chord));
  const movement = $derived(
    new Map(
      (diff?.changes ?? []).flatMap((change) =>
        change.to ? [[change.to.name, change.movement] as const] : [],
      ),
    ),
  );
</script>

<div class="flex flex-col gap-4">
  <p class="text-sm text-muted">
    Fórmula: <span class="font-mono text-base font-semibold text-fg"
      >{qualityFormula(chord.quality)}</span
    >
    <span class="block text-xs"
      >Se mide contra la escala mayor de la raíz; b baja un semitono y # lo sube.</span
    >
  </p>

  <ol class="grid gap-2">
    {#each chord.notes as note (note.role)}
      {@const moved = movement.get(note.name)}
      <li
        class="grid grid-cols-[5rem_1fr_auto] items-center gap-x-3 rounded-xl border border-line bg-surface px-3 py-2"
        style:border-left="6px solid {ROLE_VAR[note.role]}"
      >
        <span class="text-sm font-semibold">{roleName(note)}</span>
        <span class="text-lg font-bold">
          <DualName
            primary={formatNote(note.name, notation)}
            secondary={altNotation ? formatNote(note.name, altNotation) : null}
          />
        </span>
        {#if moved}
          <span class="rounded-full bg-accent-soft px-2 py-0.5 text-xs font-semibold text-accent">
            <span aria-hidden="true">{moved < 0 ? '▼' : '▲'}</span>
            {moved < 0 ? 'baja' : 'sube'}
            {Math.abs(moved)}
          </span>
        {:else}
          <span></span>
        {/if}
        <span class="col-span-3 text-sm text-muted">
          {intervalLabel(note.interval)}, {note.semitones}
          {note.semitones === 1 ? 'semitono' : 'semitonos'} desde la raíz
        </span>
      </li>
    {/each}
    {#if chord.bass}
      <li
        class="grid grid-cols-[5rem_1fr] items-center gap-x-3 rounded-xl border border-line bg-surface px-3 py-2"
        style:border-left="6px solid var(--pl-int-bass)"
      >
        <span class="text-sm font-semibold">Bajo</span>
        <span class="text-lg font-bold">
          <DualName
            primary={formatNote(chord.bass.name, notation)}
            secondary={altNotation ? formatNote(chord.bass.name, altNotation) : null}
          />
        </span>
        <span class="col-span-2 text-sm text-muted">Nota grave de la mano izquierda</span>
      </li>
    {/if}
  </ol>

  <p class="text-sm text-muted">
    Entre notas consecutivas:
    {#each steps as step, index (step.to.role)}
      <span class="whitespace-nowrap">
        {roleName(step.from).toLowerCase()} a {roleName(step.to).toLowerCase()}
        <strong class="text-fg">{step.semitones} semitonos</strong> ({step.label})
      </span>{index < steps.length - 1 ? ', ' : '.'}
    {/each}
  </p>
</div>
