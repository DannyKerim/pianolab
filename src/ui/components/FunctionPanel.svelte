<script lang="ts">
  import { BORROWED_TEXT, DEGREE_INFO, TONE_INFO, TONE_ROLE } from '../../content/functions';
  import {
    analyzeChord,
    chordOnDegree,
    chordSymbol,
    diatonicChords,
    diatonicKeysOf,
    keyName,
    spokenKeyName,
    type Chord,
    type Degree,
    type Key,
    type KeyChord,
    type Notation,
  } from '../../core/theory';
  import DualName from './DualName.svelte';
  import FunctionBadge from './FunctionBadge.svelte';

  let {
    chord,
    keySelected,
    notation,
    altNotation = null,
    onchoosekey,
    onchoosechord,
  }: {
    chord: Chord;
    keySelected: Key | null;
    notation: Notation;
    altNotation?: Notation | null;
    onchoosekey: (key: Key) => void;
    onchoosechord: (entry: KeyChord) => void;
  } = $props();

  const plain = $derived({ ...chord, bass: null });
  const analysis = $derived(keySelected ? analyzeChord(keySelected, plain) : null);
  const info = $derived(
    analysis && keySelected && analysis.tone !== 'borrowed'
      ? DEGREE_INFO[keySelected.mode][analysis.degree]
      : null,
  );
  const suggestions = $derived(keySelected ? [] : diatonicKeysOf(chord).slice(0, 4));

  /** En menor, el quinto grado se propone mayor (escala armónica) para que resuelva. */
  function target(key: Key, degree: Degree): KeyChord {
    if (key.mode === 'minor' && degree === 5) {
      return chordOnDegree(key, { degree, quality: 'major' });
    }
    return diatonicChords(key)[degree - 1] as KeyChord;
  }
</script>

<div class="flex flex-col gap-4" data-testid="function-panel">
  {#if !keySelected || !analysis}
    <div class="flex flex-col gap-3">
      <p>
        La función de un acorde depende de la tonalidad. Elige una en el selector de
        <strong>Tonalidad</strong> o en el círculo de quintas y aquí verás su grado, su papel y a dónde
        suele ir.
      </p>
      {#if suggestions.length > 0}
        <section aria-labelledby="fn-suggest">
          <h3 id="fn-suggest" class="mb-2 text-sm font-semibold">
            {chordSymbol(plain, notation)} aparece en estas tonalidades
          </h3>
          <ul class="flex flex-wrap gap-2">
            {#each suggestions as match (match.key.mode + match.key.tonic)}
              <li>
                <button
                  type="button"
                  class="min-h-11 rounded-full border border-line bg-surface px-4 text-sm font-medium hover:bg-surface-2"
                  aria-label="Usar {spokenKeyName(match.key, notation)}: {chordSymbol(
                    plain,
                    notation,
                  )} es {match.entry.numeral}"
                  onclick={() => onchoosekey(match.key)}
                >
                  {keyName(match.key, notation)}
                  <span class="text-muted">({match.entry.numeral})</span>
                </button>
              </li>
            {/each}
          </ul>
        </section>
      {/if}
    </div>
  {:else}
    <div class="flex flex-wrap items-center gap-3">
      <p class="text-3xl font-bold" data-testid="function-numeral">{analysis.numeral}</p>
      <div class="flex flex-col gap-0.5">
        <p class="text-sm text-muted" data-testid="function-summary">
          {chordSymbol(plain, notation)} en {keyName(keySelected, notation)}
        </p>
        <FunctionBadge tone={analysis.tone} />
      </div>
    </div>

    <dl class="grid gap-1 text-sm">
      <div class="flex gap-2">
        <dt class="font-semibold">Papel:</dt>
        <dd data-testid="function-role">{TONE_ROLE[analysis.tone]}</dd>
      </div>
      <div class="flex gap-2">
        <dt class="font-semibold">Función:</dt>
        <dd data-testid="function-name">
          {analysis.tone === 'borrowed'
            ? TONE_INFO.borrowed.label
            : TONE_INFO[analysis.function].label}
        </dd>
      </div>
    </dl>

    {#if info}
      <div class="flex flex-col gap-3">
        <h3 class="text-base font-semibold">{info.title}</h3>
        <p>{info.description}</p>
        {#if !analysis.diatonic}
          <p class="rounded-xl bg-surface-2 p-3 text-sm">
            Este acorde no está en la escala natural de la tonalidad: es la versión de la escala
            armónica del quinto grado, la habitual para resolver en la tónica.
          </p>
        {/if}
        <section aria-labelledby="fn-moves">
          <h3 id="fn-moves" class="mb-2 text-sm font-semibold">A dónde quiere ir</h3>
          <ul class="grid gap-2" data-testid="function-moves">
            {#each info.moves as move (move.degree)}
              {@const entry = target(keySelected, move.degree)}
              <li>
                <button
                  type="button"
                  class="flex min-h-11 w-full flex-col items-start gap-0.5 rounded-xl border border-line bg-surface px-3 py-2 text-left hover:bg-surface-2"
                  onclick={() => onchoosechord(entry)}
                >
                  <span class="text-base font-bold">
                    {entry.numeral}
                    <span class="font-normal text-muted">
                      <DualName
                        primary={chordSymbol(entry.chord, notation)}
                        secondary={altNotation ? chordSymbol(entry.chord, altNotation) : null}
                      />
                    </span>
                  </span>
                  <span class="text-sm text-muted">{move.reason}</span>
                </button>
              </li>
            {/each}
          </ul>
        </section>
      </div>
    {:else}
      <p class="rounded-xl bg-surface-2 p-3 text-sm" data-testid="function-borrowed">
        {BORROWED_TEXT}
      </p>
    {/if}
  {/if}
</div>
