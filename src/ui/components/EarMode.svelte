<script lang="ts">
  import { onMount } from 'svelte';
  import { EAR_POOLS, poolById } from '../../content/ear-pools';
  import {
    buildDegreeQuestion,
    buildQualityQuestion,
    degreeChords,
    masteryView,
    numeralsFor,
    parseItemId,
    pickNext,
    type EarQuestion,
  } from '../../core/practice';
  import {
    buildChordFromName,
    chordLongName,
    chordSymbol,
    formatNote,
    keyName,
    qualityChip,
    spokenNoteWithOctave,
    sharpName,
    voiceChord,
    voiceLead,
    type Chord,
    type ChordQuality,
  } from '../../core/theory';
  import { Sequencer } from '../../engines/sequencer';
  import { audio } from '../../state/audio.svelte';
  import { warmUpAudio } from '../../state/warm-up';
  import { mastery } from '../../state/mastery.svelte';
  import { midi } from '../../state/midi.svelte';
  import { bindMidiSound } from '../../state/midi-sound';
  import { progress } from '../../state/progress.svelte';
  import { settings } from '../../state/settings.svelte';
  import Keyboard, { type KeyHighlight } from './Keyboard.svelte';
  import MasteryBadge from './MasteryBadge.svelte';
  import PoolMasterySummary from './PoolMasterySummary.svelte';

  let {
    poolId = $bindable('triads-white'),
    rng = Math.random,
  }: { poolId?: string; rng?: () => number } = $props();

  const CADENCE_BPM = 96;
  /** Con solo dos opciones, evitar toda repetición daría siempre mayor, menor, mayor, menor. */
  const MAX_STREAK = 2;
  const ROLE_BADGE = { root: '1', third: '3', fifth: '5', seventh: '7', ext: '' } as const;

  const notation = $derived(settings.notation);
  const pool = $derived(poolById(poolId) ?? (EAR_POOLS[0] as (typeof EAR_POOLS)[number]));

  let question = $state<EarQuestion | null>(null);
  let voicings = $state<number[][]>([]);
  let chosen = $state<string | null>(null);
  let asked = $state(0);
  let hits = $state(0);
  let lastItem: string | undefined;
  /** Veces seguidas que ha salido el mismo elemento; solo se evita la tercera. */
  let streak = 0;
  let saveError = $state(false);

  const answered = $derived(chosen !== null);
  const isCorrect = $derived(question !== null && chosen === question.correct);
  const target = $derived(question ? (question.chords.at(-1) as Chord) : null);

  const sequencer = new Sequencer({ onstep: (index) => playVoicing(index) });

  /** Opción cuyo acorde suena ahora en la comparación; el piano muestra sus notas. */
  let comparing = $state<string | null>(null);
  let compareTimer: ReturnType<typeof setTimeout> | undefined;
  const compareSequencer = new Sequencer({
    onstep: (index) => {
      const option = question?.options[index];
      if (option) playOption(option.value, false);
    },
    onstop: () => (comparing = null),
  });

  function playVoicing(index: number) {
    const midis = voicings[index];
    if (midis) audio.engine.playChord(midis, 'block');
  }

  function stopSound() {
    sequencer.stop();
    compareSequencer.stop();
    clearTimeout(compareTimer);
    comparing = null;
    audio.engine.stop();
  }

  /** Toca la pregunta entera: la cadencia y el acorde, o solo el acorde si es de calidad. */
  function playAll() {
    if (!question) return;
    stopSound();
    sequencer.start(
      question.chords.map((_, index) => ({ beats: index === question!.chords.length - 1 ? 4 : 2 })),
      { bpm: CADENCE_BPM, loop: false },
    );
  }

  function playCadence() {
    if (!question || question.chords.length < 2) return;
    stopSound();
    sequencer.start(
      question.chords.slice(0, -1).map(() => ({ beats: 2 })),
      { bpm: CADENCE_BPM, loop: false },
    );
  }

  function playTarget() {
    if (!question) return;
    stopSound();
    playVoicing(question.chords.length - 1);
  }

  /** El acorde que sonaría si esa opción fuera la respuesta: otra calidad con la misma raíz, u otro grado de la misma tonalidad. */
  function optionChord(value: string): Chord | null {
    if (!question || !target) return null;
    if (question.kind === 'quality') {
      return buildChordFromName(target.notes[0]?.name ?? 'C', value as ChordQuality);
    }
    return question.key ? (degreeChords(question.key)[Number(value) - 1] ?? null) : null;
  }

  function playOption(value: string, single = true) {
    const chord = optionChord(value);
    if (!chord) return;
    if (single) {
      stopSound();
      clearTimeout(compareTimer);
      compareTimer = setTimeout(() => (comparing = null), 2400);
    }
    comparing = value;
    audio.engine.playChord(
      voiceChord(chord, 0, 0).map((note) => note.midi),
      'block',
    );
  }

  function compareAll() {
    if (!question) return;
    stopSound();
    compareSequencer.start(
      question.options.map(() => ({ beats: 2 })),
      { bpm: CADENCE_BPM, loop: false },
    );
  }

  function nextQuestion() {
    stopSound();
    const itemId = pickNext(
      pool.items,
      mastery.records,
      Date.now(),
      rng,
      streak >= MAX_STREAK ? lastItem : undefined,
    );
    const parsed = parseItemId(itemId);
    if (!parsed) return;
    const next =
      parsed.kind === 'quality' && parsed.quality && parsed.scope
        ? buildQualityQuestion(parsed.quality, parsed.scope, pool.options, rng)
        : parsed.mode && parsed.degree
          ? buildDegreeQuestion(parsed.mode, parsed.degree, pool.options, rng)
          : null;
    if (!next) return;
    streak = itemId === lastItem ? streak + 1 : 1;
    lastItem = itemId;
    question = next;
    chosen = null;
    voicings = voiceLead(next.chords).map((voicing) => voicing.notes.map((note) => note.midi));
    playAll();
  }

  async function answer(value: string) {
    if (!question || answered) return;
    chosen = value;
    const correct = value === question.correct;
    asked += 1;
    if (correct) hits += 1;
    try {
      saveError = false;
      progress.touch();
      await mastery.answer(question.itemId, question.kind, correct);
    } catch {
      saveError = true;
    }
  }

  function changePool(id: string) {
    stopSound();
    poolId = id;
    question = null;
    chosen = null;
    lastItem = undefined;
    streak = 0;
  }

  const optionLabel = (value: string) =>
    question?.options.find((option) => option.value === value)?.label ?? value;

  const feedback = $derived.by(() => {
    if (!question || !target || chosen === null) return '';
    const name = chordLongName(target, notation);
    if (question.kind === 'degree' && question.key) {
      const numeral = optionLabel(question.correct);
      const where = `${chordSymbol(target, notation)} en ${keyName(question.key, notation)}`;
      return isCorrect
        ? `Correcto: es el ${numeral} (${where}).`
        : `Era el ${numeral} (${where}). Elegiste el ${optionLabel(chosen)}.`;
    }
    return isCorrect ? `Correcto: es ${name}.` : `Era ${name}. Elegiste ${optionLabel(chosen)}.`;
  });

  /** Lo que enseña el piano: el acorde de la comparación o, si no hay, el que sonó. */
  const shown = $derived.by(() => {
    if (!answered) return null;
    return (comparing ? optionChord(comparing) : null) ?? target;
  });

  /** Sin responder el piano no enseña nada: las teclas se colorean al elegir una respuesta. */
  const revealed = $derived<KeyHighlight[]>(
    shown
      ? voiceChord(shown, 0, 0).map((note) => ({
          midi: note.midi,
          role: note.role,
          label: formatNote(note.name, notation),
          badge: ROLE_BADGE[note.role] || undefined,
          description: 'nota del acorde',
        }))
      : [],
  );
  /** Centro fijo: el piano no se mueve al revelar ni al comparar. */
  const center = $derived(
    target
      ? Math.round(
          voiceChord(target, 0, 0).reduce((sum, note, _, all) => sum + note.midi / all.length, 0),
        )
      : 62,
  );
  const labelByMidi = $derived(
    new Map(
      shown
        ? voiceChord(shown, 0, 0).map(
            (note) => [note.midi, spokenNoteWithOctave(note.name, note.midi, notation)] as const,
          )
        : [],
    ),
  );
  const spokenKey = (midi: number) =>
    labelByMidi.get(midi) ?? spokenNoteWithOctave(sharpName(midi % 12), midi, notation);

  function itemLabel(id: string): string {
    const parsed = parseItemId(id);
    if (!parsed) return id;
    if (parsed.kind === 'quality' && parsed.quality) {
      const chip = qualityChip(parsed.quality);
      return parsed.scope === 'white' ? `${chip} (teclas blancas)` : chip;
    }
    if (parsed.mode && parsed.degree) {
      const numeral = numeralsFor(parsed.mode)[parsed.degree - 1] as string;
      return `${numeral} en ${parsed.mode === 'major' ? 'mayor' : 'menor'}`;
    }
    return id;
  }

  const rows = $derived(
    pool.items.map((id) => {
      const record = mastery.records.get(id);
      const now = Date.now();
      return {
        id,
        label: itemLabel(id),
        view: masteryView(record, now),
        misses: record?.misses ?? 0,
        hits: record?.hits ?? 0,
      };
    }),
  );
  const poolSummary = $derived(mastery.pool(pool.items));

  /** Texto corto del selector: cuántos elementos del ejercicio se dominan. */
  function poolText(items: readonly string[]): string {
    const summary = mastery.pool(items);
    return `${summary.dominated} de ${summary.total} dominados`;
  }

  /** Notas que suenan en el teclado MIDI: el piano las dibuja pulsadas aunque no haya reto en marcha. */
  let midiHeld = $state<number[]>([]);

  // Con los ajustes ya leídos se aplica el dispositivo MIDI guardado.
  $effect(() => {
    void settings.midiDeviceId;
    void settings.loaded;
    midi.resync();
  });

  onMount(() => {
    warmUpAudio(audio.engine);
    void midi.autoConnect();
    if (!mastery.loaded) void mastery.load();
    const stopSound = bindMidiSound(midi.source, audio.engine, () => settings.midiSound);
    const stopFrames = midi.source.subscribe((frame) => (midiHeld = [...frame.notes]));
    return () => {
      stopSound();
      stopFrames();
      sequencer.stop();
      compareSequencer.stop();
      clearTimeout(compareTimer);
      audio.engine.stop();
    };
  });
</script>

<div class="flex flex-col gap-5" data-testid="ear-mode">
  <div class="flex flex-col gap-1">
    <label for="ear-pool" class="text-sm font-semibold">Ejercicio</label>
    <select
      id="ear-pool"
      class="min-h-11 rounded-xl border border-line bg-surface px-3 text-sm font-medium md:max-w-md"
      value={poolId}
      onchange={(event) => changePool(event.currentTarget.value)}
    >
      <optgroup label="Calidad del acorde">
        {#each EAR_POOLS.filter((p) => p.kind === 'quality') as p (p.id)}
          <option value={p.id}>{p.label} ({poolText(p.items)})</option>
        {/each}
      </optgroup>
      <optgroup label="Grado en la tonalidad">
        {#each EAR_POOLS.filter((p) => p.kind === 'degree') as p (p.id)}
          <option value={p.id}>{p.label} ({poolText(p.items)})</option>
        {/each}
      </optgroup>
    </select>
  </div>

  <section
    aria-labelledby="ear-question"
    class="flex flex-col gap-4 rounded-2xl border border-line bg-surface p-4 shadow-card"
  >
    {#if !question}
      <div class="flex flex-col items-start gap-3">
        <h2 id="ear-question" class="text-lg font-semibold">Reto auditivo</h2>
        <p class="text-muted">
          Suena un acorde (o una cadencia y un acorde) y tú eliges la respuesta. Lo que falles
          vuelve a aparecer antes.
        </p>
        <button
          type="button"
          class="min-h-11 rounded-full bg-accent px-6 font-semibold text-on-accent hover:opacity-90"
          onclick={nextQuestion}
        >
          Empezar
        </button>
      </div>
    {:else}
      <h2 id="ear-question" class="text-lg font-semibold" data-testid="ear-prompt">
        {pool.prompt}
      </h2>

      <div class="flex flex-wrap gap-2">
        <button
          type="button"
          class="min-h-11 rounded-full border border-line bg-surface px-4 text-sm font-medium hover:bg-surface-2"
          onclick={playAll}
        >
          {question.kind === 'degree' ? 'Repetir todo' : 'Escuchar otra vez'}
        </button>
        {#if question.kind === 'degree'}
          <button
            type="button"
            class="min-h-11 rounded-full border border-line bg-surface px-4 text-sm font-medium hover:bg-surface-2"
            onclick={playCadence}
          >
            Repetir la cadencia
          </button>
          <button
            type="button"
            class="min-h-11 rounded-full border border-line bg-surface px-4 text-sm font-medium hover:bg-surface-2"
            onclick={playTarget}
          >
            Repetir el acorde
          </button>
        {/if}
      </div>

      <ul
        class="grid grid-cols-2 gap-2 md:grid-cols-4"
        aria-label="Respuestas"
        data-testid="ear-options"
      >
        {#each question.options as option (option.value)}
          {@const picked = chosen === option.value}
          {@const right = answered && option.value === question.correct}
          <li class="contents">
            <button
              type="button"
              class="flex min-h-14 flex-col items-center justify-center rounded-xl border border-line bg-surface px-2 py-2 text-center font-semibold hover:bg-surface-2 disabled:cursor-default disabled:hover:bg-surface"
              class:border-ok={right}
              class:border-error={picked && !right}
              class:ring-2={right || picked}
              class:ring-ok={right}
              class:ring-error={picked && !right}
              disabled={answered}
              aria-pressed={picked}
              onclick={() => answer(option.value)}
            >
              <span>
                {option.label}
                {#if right}<span aria-hidden="true">✓</span>{:else if picked}<span
                    aria-hidden="true">✗</span
                  >{/if}
              </span>
              {#if option.detail}<span class="text-xs font-normal text-muted">{option.detail}</span
                >{/if}
              {#if right}<span class="sr-only">Respuesta correcta</span>{/if}
              {#if picked && !right}<span class="sr-only">Respuesta incorrecta</span>{/if}
            </button>
          </li>
        {/each}
      </ul>

      <div class="min-h-6" role="status" data-testid="ear-feedback">
        {#if answered}
          <p class="font-medium" class:text-ok={isCorrect} class:text-error={!isCorrect}>
            {feedback}
          </p>
        {/if}
      </div>
    {/if}

    <Keyboard
      stickers={settings.keyStickers ? settings.notation : null}
      highlights={revealed}
      fixedCenter={center}
      labelFor={answered ? spokenKey : undefined}
      label={answered ? 'Así se ve el acorde' : 'Piano para buscar el acorde de oído'}
      showHint={false}
      followPlayed
      externalPressed={midiHeld}
      onnoteon={(note) => audio.engine.noteOn(note)}
      onnoteoff={(note) => audio.engine.noteOff(note)}
    />

    {#if question && answered}
      <section
        aria-labelledby="ear-compare"
        class="flex flex-col gap-3 rounded-xl bg-surface-2 p-3"
        data-testid="ear-compare"
      >
        <div class="flex flex-wrap items-center justify-between gap-2">
          <h3 id="ear-compare" class="text-sm font-semibold">
            Compara el sonido de las respuestas
          </h3>
          <button
            type="button"
            class="min-h-11 rounded-full border border-line bg-surface px-4 text-sm font-medium hover:bg-surface-2"
            onclick={compareAll}
          >
            Comparar todas en orden
          </button>
        </div>
        <ul class="grid grid-cols-2 gap-2 md:grid-cols-4" data-testid="ear-compare-options">
          {#each question.options as option (option.value)}
            {@const chord = optionChord(option.value)}
            <li class="contents">
              <button
                type="button"
                class="flex min-h-14 flex-col items-center justify-center rounded-xl border border-line bg-surface px-2 py-2 text-center text-sm font-semibold hover:bg-surface-2 aria-pressed:border-accent aria-pressed:ring-2 aria-pressed:ring-accent"
                aria-pressed={comparing === option.value}
                onclick={() => playOption(option.value)}
              >
                <span><span aria-hidden="true">▶</span> Oír {option.label}</span>
                {#if chord}
                  <span class="text-xs font-normal text-muted">{chordSymbol(chord, notation)}</span>
                {/if}
                {#if option.value === question.correct}
                  <span class="text-xs font-normal text-ok">correcta</span>
                {:else if option.value === chosen}
                  <span class="text-xs font-normal text-error">tu respuesta</span>
                {/if}
              </button>
            </li>
          {/each}
        </ul>
      </section>
      {#if saveError}
        <p class="text-sm text-error" role="alert">
          No se pudo guardar el resultado en este dispositivo.
        </p>
      {/if}
      <div>
        <button
          type="button"
          class="min-h-11 rounded-full bg-accent px-6 font-semibold text-on-accent hover:opacity-90"
          onclick={nextQuestion}
        >
          Siguiente
        </button>
      </div>
    {/if}

    <p class="text-sm text-muted" data-testid="ear-score">
      Esta sesión: {hits}
      {hits === 1 ? 'acierto' : 'aciertos'} de {asked}.
    </p>
  </section>

  <section
    aria-labelledby="ear-mastery"
    class="rounded-2xl border border-line bg-surface p-4 shadow-card"
  >
    <h2 id="ear-mastery" class="mb-2 text-sm font-semibold">Tu dominio en este ejercicio</h2>
    <div class="mb-3">
      <PoolMasterySummary summary={poolSummary} noun="ejercicios" />
    </div>
    <ul class="grid gap-1.5 text-sm" data-testid="ear-mastery">
      {#each rows as row (row.id)}
        <li class="flex flex-wrap items-center justify-between gap-2" data-item={row.id}>
          <span class="font-medium">{row.label}</span>
          <span class="flex flex-wrap items-center gap-x-2 text-muted">
            <MasteryBadge view={row.view} />
            {#if row.misses > 0}<span>· {row.misses} {row.misses === 1 ? 'fallo' : 'fallos'}</span
              >{/if}
          </span>
        </li>
      {/each}
    </ul>
  </section>
</div>
