<script lang="ts">
  import {
    chordSymbol,
    formatNote,
    inversionLabel,
    noteRoleLabel,
    type Chord,
    type ChordNote,
    type Notation,
  } from '../../core/theory';
  import ToggleRow from './ToggleRow.svelte';

  let {
    chord,
    notation,
    inversion,
    max,
    bass,
    raised,
    canSuggest,
    from = null,
    suggestion,
    smooth,
    onchange,
    onsuggest,
    onsmooth,
  }: {
    chord: Chord;
    notation: Notation;
    inversion: number;
    max: number;
    /** Nota que queda más grave en esta inversión. */
    bass: ChordNote;
    /** Nota que acaba de pasar arriba, o null en la fundamental. */
    raised: ChordNote | null;
    /** Hay un acorde anterior con el que comparar. */
    canSuggest: boolean;
    /** Acorde de partida con el que compara la sugerencia, o null si no hay. */
    from?: string | null;
    /** Resultado de la última sugerencia, o null si aún no se ha pedido. */
    suggestion: { inversion: number; movement: number; from: string } | null;
    smooth: boolean;
    onchange: (inversion: number) => void;
    onsuggest: () => void;
    onsmooth: (value: boolean) => void;
  } = $props();

  const id = $props.id();
  const steps = $derived(Array.from({ length: max + 1 }, (_, index) => index));

  function noteName(note: ChordNote): string {
    return `${noteRoleLabel(note)} (${formatNote(note.name, notation)})`;
  }
</script>

<section
  aria-labelledby="{id}-title"
  class="grid gap-x-6 gap-y-3 rounded-2xl border border-line bg-surface p-4 shadow-card md:grid-cols-2"
  data-testid="inversion-control"
>
  <div class="flex flex-col gap-2">
    <div class="flex flex-wrap items-baseline justify-between gap-2">
      <h3 id="{id}-title" class="text-sm font-semibold">Inversión</h3>
      <p class="text-sm font-medium" data-testid="inversion-label">
        {inversionLabel(inversion)}
      </p>
    </div>

    <div>
      <input
        type="range"
        min="0"
        {max}
        step="1"
        value={inversion}
        aria-label="Inversión del acorde"
        aria-valuetext={inversionLabel(inversion)}
        aria-describedby="{id}-hint"
        class="h-9 w-full cursor-pointer accent-accent"
        oninput={(event) => onchange(Number(event.currentTarget.value))}
      />
      <div class="flex justify-between text-xs text-muted" aria-hidden="true">
        {#each steps as step (step)}
          <span class:font-semibold={step === inversion} class:text-fg={step === inversion}>
            {step === 0 ? 'Fund.' : `${step}.ª`}
          </span>
        {/each}
      </div>
    </div>

    <p id="{id}-hint" class="text-sm text-muted" data-testid="inversion-hint">
      En el bajo queda {noteName(bass)}.
      {#if raised}
        <span class="font-medium text-fg">Pasa arriba {noteName(raised)}.</span>
      {:else}
        Todas las notas están en su sitio de partida.
      {/if}
    </p>
  </div>

  <div class="flex flex-col gap-3">
    <div class="flex flex-wrap items-center gap-3">
      <button
        type="button"
        class="min-h-11 rounded-full border border-line bg-surface px-4 text-sm font-medium hover:bg-surface-2 disabled:opacity-50"
        disabled={!canSuggest}
        onclick={onsuggest}
      >
        Sugerir la inversión más cercana{from ? ` desde ${from}` : ''}
      </button>
      {#if suggestion}
        <p class="text-sm" role="status" data-testid="inversion-suggestion">
          Desde {suggestion.from}: {inversionLabel(suggestion.inversion).toLowerCase()}, la mano se
          mueve {suggestion.movement}
          {suggestion.movement === 1 ? 'semitono' : 'semitonos'} en total.
        </p>
      {:else if canSuggest && from}
        <p class="text-sm text-muted" data-testid="inversion-origin">
          El acorde de partida se renueva cuando haces una pausa y cambias de acorde. Su raíz queda
          resaltada en el selector.
        </p>
      {:else if !canSuggest}
        <p class="text-sm text-muted">
          Toca primero otro acorde: la sugerencia compara {chordSymbol(chord, notation)} con el anterior.
        </p>
      {/if}
    </div>

    <ToggleRow
      label="Conducción de voces"
      description="Cada acorde nuevo toma la inversión que menos mueve la mano desde el anterior."
      checked={smooth}
      onchange={onsmooth}
    />
  </div>
</section>
