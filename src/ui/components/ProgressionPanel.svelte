<script lang="ts">
  import { PROGRESSIONS, type ProgressionDef } from '../../content/progressions';
  import {
    keyName,
    progressionNumerals,
    type Key,
    type Notation,
    type ProgressionChord,
  } from '../../core/theory';
  import { layoutScore, progressionScore } from '../../core/notation';
  import { formatNote, voiceChord, voiceLead } from '../../core/theory';
  import { MAX_BPM, MIN_BPM } from '../../engines/sequencer';
  import { settings } from '../../state/settings.svelte';
  import ProgressionStrip from './ProgressionStrip.svelte';
  import Staff from './Staff.svelte';
  import ToggleRow from './ToggleRow.svelte';

  let {
    open,
    selected,
    keySelected,
    chords,
    notation,
    altNotation = null,
    tempo,
    loop,
    running,
    current,
    smooth,
    note,
    ontoggle,
    onselect,
    ontempo,
    onloop,
    onplay,
    ontranspose,
  }: {
    open: boolean;
    selected: ProgressionDef | null;
    keySelected: Key | null;
    chords: ProgressionChord[];
    notation: Notation;
    altNotation?: Notation | null;
    tempo: number;
    loop: boolean;
    running: boolean;
    current: number | null;
    smooth: boolean;
    /** Aviso cuando la tonalidad cambió de modo para encajar con la progresión. */
    note: string;
    ontoggle: () => void;
    onselect: (id: string) => void;
    ontempo: (bpm: number) => void;
    onloop: (value: boolean) => void;
    onplay: () => void;
    ontranspose: (semitones: number) => void;
  } = $props();

  const id = $props.id();

  /** La progresión en pentagrama, si se pidió en los ajustes (ADR 0029). */
  const staffLayout = $derived.by(() => {
    if (!settings.staffView || chords.length === 0) return null;
    const voicings = smooth
      ? voiceLead(chords.map((entry) => entry.chord)).map((voicing) =>
          voicing.notes.map((item) => item.midi),
        )
      : chords.map((entry) => voiceChord(entry.chord, 0, 0).map((item) => item.midi));
    return layoutScore(
      progressionScore({
        steps: chords.map((entry, index) => ({
          chord: entry.chord,
          beats: entry.beats,
          midis: voicings[index] ?? [],
        })),
        beatsPerBar: 4,
        key: keySelected,
        notation,
        labels: settings.staffNoteNames,
        labelOf: (name) => {
          const text = formatNote(name, notation);
          return notation === 'latina' ? text.toLowerCase() : text;
        },
        hits: null,
      }),
    );
  });

  /** Inicio de cada acorde y el instante en que empezó a sonar el actual, para la barra. */
  const starts = $derived(
    chords.reduce<number[]>((list, entry, index) => {
      list.push(index === 0 ? 0 : (list[index - 1] as number) + (chords[index - 1]?.beats ?? 0));
      return list;
    }, []),
  );
  let stepAt = 0;
  $effect(() => {
    void current;
    stepAt = performance.now();
  });

  function position(): number | null {
    if (!running || current === null) return null;
    const beats = chords[current]?.beats ?? 1;
    const elapsed = (performance.now() - stepAt) / (60_000 / tempo);
    return (starts[current] ?? 0) + Math.min(beats - 0.001, Math.max(0, elapsed));
  }
</script>

<section
  aria-labelledby="{id}-title"
  class="border-t border-line pt-4"
  data-testid="progression-panel"
>
  <h3 id="{id}-title" class="text-sm font-semibold">
    <button
      type="button"
      class="flex min-h-11 w-full items-center justify-between gap-2 rounded-xl px-1 text-left hover:bg-surface-2"
      aria-expanded={open}
      aria-controls="{id}-body"
      onclick={ontoggle}
    >
      Biblioteca de progresiones
      <span aria-hidden="true" class="text-muted">{open ? '▲' : '▼'}</span>
    </button>
  </h3>

  {#if open}
    <div id="{id}-body" class="mt-3 flex flex-col gap-4">
      <ul class="grid gap-2 md:grid-cols-3">
        {#each PROGRESSIONS as def (def.id)}
          <li>
            <button
              type="button"
              class="flex min-h-11 w-full flex-col items-start gap-0.5 rounded-xl border border-line bg-surface px-3 py-2 text-left hover:bg-surface-2 aria-pressed:border-accent aria-pressed:bg-accent-soft aria-pressed:ring-2 aria-pressed:ring-accent"
              aria-pressed={selected?.id === def.id}
              onclick={() => onselect(def.id)}
            >
              <span class="text-sm font-semibold">{def.name}</span>
              <span class="text-xs text-muted">{progressionNumerals(def)}</span>
            </button>
          </li>
        {/each}
      </ul>

      {#if selected && keySelected}
        <div class="flex flex-col gap-4">
          <div class="flex flex-col gap-2">
            <p>{selected.description}</p>
            <p class="text-sm text-muted">
              Dónde suena:
              {selected.references.map((r) => `${r.title} (${r.artist})`).join(', ')}.
            </p>
            {#if note}
              <p
                class="rounded-xl bg-surface-2 p-3 text-sm"
                role="status"
                data-testid="progression-note"
              >
                {note}
              </p>
            {/if}
          </div>

          <div class="flex flex-wrap items-end gap-4">
            <button
              type="button"
              class="min-h-11 rounded-full bg-accent px-6 font-semibold text-on-accent hover:opacity-90"
              aria-pressed={running}
              onclick={onplay}
            >
              {running ? 'Detener' : 'Reproducir progresión'}
            </button>

            <div class="flex min-w-48 flex-1 flex-col gap-1">
              <label for="{id}-tempo" class="flex justify-between text-sm font-semibold">
                Tempo
                <span class="font-normal text-muted" data-testid="tempo-value">{tempo} BPM</span>
              </label>
              <input
                id="{id}-tempo"
                type="range"
                min={MIN_BPM}
                max={MAX_BPM}
                step="1"
                value={tempo}
                class="h-11 w-full cursor-pointer accent-accent"
                oninput={(event) => ontempo(Number(event.currentTarget.value))}
              />
            </div>

            <div class="flex flex-col gap-1">
              <span class="text-sm font-semibold" id="{id}-transpose">Transponer</span>
              <div class="flex items-center gap-2" role="group" aria-labelledby="{id}-transpose">
                <button
                  type="button"
                  class="min-h-11 min-w-11 rounded-full border border-line bg-surface hover:bg-surface-2"
                  aria-label="Bajar la tonalidad un semitono"
                  onclick={() => ontranspose(-1)}
                >
                  <span aria-hidden="true">−1</span>
                </button>
                <span
                  class="min-w-20 text-center text-sm font-medium"
                  data-testid="progression-key"
                >
                  {keyName(keySelected, notation)}
                </span>
                <button
                  type="button"
                  class="min-h-11 min-w-11 rounded-full border border-line bg-surface hover:bg-surface-2"
                  aria-label="Subir la tonalidad un semitono"
                  onclick={() => ontranspose(1)}
                >
                  <span aria-hidden="true">+1</span>
                </button>
              </div>
            </div>
          </div>

          <ToggleRow
            label="Repetir"
            description="Vuelve a empezar al terminar la última vuelta."
            checked={loop}
            onchange={onloop}
          />

          {#if staffLayout}
            <Staff
              layout={staffLayout}
              label="Progresión en partitura"
              {position}
              {running}
              currentRef={running ? current : null}
              focusBeat={running ? null : 0}
            />
          {:else}
            <ProgressionStrip {chords} {notation} {altNotation} {current} />
          {/if}

          <p class="text-xs text-muted" data-testid="voice-status">
            Conducción de voces: {smooth
              ? 'activada, cada acorde toma la inversión más cercana al anterior.'
              : 'desactivada, los acordes suenan en estado fundamental. Se enciende en el control de Inversión.'}
          </p>
        </div>
      {:else}
        <p class="text-sm text-muted">
          Elige una progresión: se toca en la tonalidad activa y se puede transponer a cualquier
          otra.
        </p>
      {/if}
    </div>
  {/if}
</section>
