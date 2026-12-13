<script lang="ts">
  import { onMount } from 'svelte';
  import { PLAY_POOLS } from '../../content/play-pools';
  import { PROGRESSIONS } from '../../content/progressions';
  import {
    ON_TIME_MS,
    chordItemId,
    targetMidis,
    type Hand,
    type Verdict,
  } from '../../core/practice';
  import { layoutScore, progressionScore } from '../../core/notation';
  import {
    buildKey,
    chordLongName,
    chordSymbol,
    formatNote,
    inversionLabel,
    keyName,
    sharpName,
    spokenNoteWithOctave,
    type Chord,
  } from '../../core/theory';
  import { MAX_BPM, MIN_BPM } from '../../engines/sequencer';
  import { audio } from '../../state/audio.svelte';
  import { warmUpAudio } from '../../state/warm-up';
  import { inputHub, keyboardInput, touchInput } from '../../state/inputs';
  import { mastery } from '../../state/mastery.svelte';
  import { mic } from '../../state/mic.svelte';
  import { midi } from '../../state/midi.svelte';
  import {
    BAR_LENGTHS,
    MAX_HITS,
    MAX_REPEATS,
    PlayState,
    type StepOutcome,
  } from '../../state/play.svelte';
  import { progress } from '../../state/progress.svelte';
  import { router } from '../../state/router.svelte';
  import { settings } from '../../state/settings.svelte';
  import { parseChordSymbol } from '../../core/song';
  import BeatMeter, { evenHits, type MeterLane } from './BeatMeter.svelte';
  import DualName from './DualName.svelte';
  import HandOctavePicker from './HandOctavePicker.svelte';
  import Keyboard, { type KeyHighlight, type KeySource } from './Keyboard.svelte';
  import ListeningIndicator from './ListeningIndicator.svelte';
  import MicPanel from './MicPanel.svelte';
  import MasteryBadge from './MasteryBadge.svelte';
  import MidiPanel from './MidiPanel.svelte';
  import PoolMasterySummary from './PoolMasterySummary.svelte';
  import RunSummary from './RunSummary.svelte';
  import SegmentedControl from './SegmentedControl.svelte';
  import Staff from './Staff.svelte';
  import ToggleRow from './ToggleRow.svelte';
  import { guideHighlights, handGuideHighlights } from './stage-highlights';
  import VerdictPanel from './VerdictPanel.svelte';

  /** De Do2 a Do7: cubre un piano digital de 61 teclas y deja ver las notas que sobran. */
  const DEFAULT_CENTER = 66;
  /** El número de arriba del compás son los pulsos que se cuentan antes de volver a empezar. */
  const BAR_HELP: Record<number, string> = {
    2: 'Dos pulsos por compás, como una marcha. Se cuenta 1-2, 1-2.',
    3: 'Tres pulsos por compás, el balanceo del vals. Se cuenta 1-2-3, 1-2-3.',
    4: 'Cuatro pulsos por compás, el más habitual en el pop. Se cuenta 1-2-3-4, 1-2-3-4.',
  };

  const play = new PlayState({
    hub: inputHub,
    audio: audio.engine,
    options: () => settings.validation,
    early: () => settings.timingWindowMs,
    duck: () => mic.listening && !settings.headphones && !midi.active,
    midi: { source: midi.source, sound: () => settings.midiSound },
    onanswer: (chord, correct) => {
      progress.touch();
      void mastery.answer(chordItemId(chordSymbol(chord, 'americana')), 'chord', correct);
    },
  });

  const id = $props.id();
  const notation = $derived(settings.notation);
  const altNotation = $derived(settings.altNotation);

  const target = $derived(play.target);
  const verdict = $derived(play.verdict);
  const hands = $derived(play.handVerdicts);
  const meterLanes = $derived<MeterLane[]>(
    play.twoHands
      ? [
          { id: 'right', name: 'Derecha', positions: evenHits(play.rightHits) },
          { id: 'left', name: 'Izquierda', positions: evenHits(play.leftHits) },
        ]
      : [{ id: 'chord', name: 'Acorde', positions: [0] }],
  );
  const askInversion = $derived(settings.validation.inversion === 'exact');
  const center = $derived(
    play.targetNotes.length > 0
      ? Math.round((Math.min(...play.targetNotes) + Math.max(...play.targetNotes)) / 2)
      : DEFAULT_CENTER,
  );
  const bassName = $derived.by(() => {
    const lowest = play.targetNotes[0];
    if (lowest === undefined || !target) return null;
    const note = target.chord.notes.find((candidate) => candidate.pitchClass === lowest % 12);
    return note?.name ?? target.chord.bass?.name ?? null;
  });

  const kindOptions = [
    { value: 'chord', label: 'Un acorde' },
    { value: 'progression', label: 'Progresión' },
  ] as const;

  const itemId = (chord: Chord) => chordItemId(chordSymbol(chord, 'americana'));

  /** Cada nivel de la ruta dice cuántos de sus acordes dominas. */
  const poolOptions = $derived(
    PLAY_POOLS.map((pool) => {
      const summary = mastery.pool(pool.chords.map(itemId));
      return {
        value: pool.id,
        label: pool.label,
        hint: `${summary.dominated} de ${summary.total} dominados`,
      };
    }),
  );
  const poolSummary = $derived(mastery.pool(play.pool.chords.map(itemId)));
  const targetMastery = $derived(target ? mastery.view(itemId(target.chord)) : null);

  const tonics = $derived(
    Array.from({ length: 12 }, (_, pitchClass) => ({
      pitchClass,
      label: keyName(buildKey(pitchClass, play.progression.mode), notation),
    })),
  );

  const plan = $derived(play.plan);

  /** La progresión en pentagrama, si se pidió en los ajustes (ADR 0029). */
  const staffLayout = $derived.by(() => {
    if (!settings.staffView || play.kind !== 'progression') return null;
    const hands = plan.hands;
    return layoutScore(
      progressionScore({
        steps: plan.chords.map((entry, index) => {
          const target = plan.targets[index];
          const handPlan = hands?.[index];
          return {
            chord: entry.chord,
            beats: entry.beats,
            midis: target ? targetMidis(target) : [],
            ...(handPlan
              ? { right: targetMidis(handPlan.right), left: targetMidis(handPlan.left) }
              : {}),
          };
        }),
        beatsPerBar: play.beatsPerBar,
        key: buildKey(play.tonic, play.progression.mode),
        notation,
        labels: settings.staffNoteNames,
        labelOf: (name) => {
          const text = formatNote(name, notation);
          return notation === 'latina' ? text.toLowerCase() : text;
        },
        hits: hands ? { right: play.rightHits, left: play.leftHits } : null,
      }),
    );
  });
  /** Resultado de cada acorde en la vuelta que se ve, como marca del pentagrama. */
  const staffMarks = $derived.by(() => {
    const shown = play.phase === 'done' ? play.repeats - 1 : play.repetition;
    const marks: Record<number, StepOutcome['status']> = {};
    plan.chords.forEach((_, index) => {
      const result = play.outcomeAt(shown, index);
      if (result) marks[index] = result.status;
    });
    return marks;
  });

  /** Notas que suenan, con el color del veredicto, un símbolo y el nombre: nunca solo color. */
  function highlightsFor(result: Verdict, chord: Chord, hand: Hand | null = null): KeyHighlight[] {
    const nameOf = (pitchClass: number) =>
      chord.notes.find((note) => note.pitchClass === pitchClass)?.name ??
      (chord.bass?.pitchClass === pitchClass ? chord.bass.name : sharpName(pitchClass));
    const handLabel = hand ? `, mano ${hand === 'right' ? 'derecha' : 'izquierda'}` : '';
    // A dos manos el color de la tecla es el de su mano y lo que falta va más pálido. El estado
    // lo dicen además el símbolo (✓ + ✕), el nombre de la nota y la descripción de la tecla.
    const own = hand ? `var(--pl-hand-${hand})` : null;
    const pale = own ? `color-mix(in srgb, ${own} 38%, var(--pl-key-white))` : null;
    return [
      ...result.correct.map<KeyHighlight>((midiNote) => ({
        midi: midiNote,
        role: 'ext',
        color: own ?? 'var(--pl-ok)',
        mark: '✓',
        label: formatNote(nameOf(midiNote % 12), notation),
        description: `nota correcta${handLabel}`,
      })),
      ...result.extra.map<KeyHighlight>((note) => ({
        midi: note.midi,
        role: 'ext',
        color: 'var(--pl-error)',
        mark: '✕',
        label: formatNote(sharpName(note.midi % 12), notation),
        description: `${note.reason === 'duplicate' ? 'nota repetida, sobra' : 'nota que sobra'}${handLabel}`,
      })),
      ...(play.help
        ? result.missing.map<KeyHighlight>((note) => ({
            midi: note.midi,
            role: 'ext',
            color: pale ?? 'var(--pl-partial)',
            mark: '+',
            label: formatNote(note.name, notation),
            description: `nota que falta${handLabel}`,
          }))
        : []),
    ];
  }

  /** Sin acorde pedido (antes de empezar o al terminar) el piano está libre: se marca lo que suena. */
  function freeHighlights(): KeyHighlight[] {
    return play.notes.map<KeyHighlight>((midiNote) => {
      const name = formatNote(sharpName(midiNote % 12), notation);
      return {
        midi: midiNote,
        role: 'ext',
        label: name,
        description: 'nota que suena',
      };
    });
  }

  /** En la vista previa y con un acorde pulsado se enseña el acorde con sus colores, haya o no ayuda. */
  const guided = $derived(
    play.kind === 'progression' && (play.demo || (!play.running && play.selectedStep !== null)),
  );

  const highlights = $derived.by<KeyHighlight[]>(() => {
    if (!target) return freeHighlights();
    if (guided) {
      const handPlan = play.twoHands ? play.handPlan : null;
      return handPlan
        ? handGuideHighlights({
            plan: handPlan,
            next: null,
            verdicts: hands,
            anticipate: false,
            notation,
          })
        : guideHighlights({ target, next: null, verdict, anticipate: false, notation });
    }
    if (!verdict) return [];
    if (hands) {
      return [
        ...highlightsFor(hands.right, target.chord, 'right'),
        ...highlightsFor(hands.left, target.chord, 'left'),
      ];
    }
    return highlightsFor(verdict, target.chord);
  });

  /**
   * Teclado del ordenador a dos manos: sin Mayús toca desde el Do de la octava de la derecha y con
   * Mayús baja hasta la octava de la izquierda.
   */
  const pcKeys = $derived.by(() => {
    if (!play.twoHands) return { base: 60, lower: 0 };
    const { right, left } = play.handOctaves;
    return { base: 12 * (right + 1), lower: 12 * (right - left) };
  });

  function spokenKey(midiNote: number): string {
    const chordNote = target?.chord.notes.find((note) => note.pitchClass === midiNote % 12);
    return spokenNoteWithOctave(chordNote?.name ?? sharpName(midiNote % 12), midiNote, notation);
  }

  function onNoteOn(midiNote: number, source: KeySource) {
    (source === 'touch' ? touchInput : keyboardInput).noteOn(midiNote);
    audio.engine.noteOn(midiNote);
  }

  function onNoteOff(midiNote: number, source: KeySource) {
    (source === 'touch' ? touchInput : keyboardInput).noteOff(midiNote);
    audio.engine.noteOff(midiNote);
  }

  const OUTCOME: Record<StepOutcome['status'], { glyph: string; text: string; tone: string }> = {
    ok: { glyph: '✓', text: 'Correcto', tone: 'text-ok' },
    partial: { glyph: '≈', text: 'Casi', tone: 'text-partial' },
    error: { glyph: '✕', text: 'Incorrecto', tone: 'text-error' },
    empty: { glyph: '–', text: 'Sin tocar', tone: 'text-muted' },
  };

  function timing(deviation: number | null): string {
    if (deviation === null) return '';
    if (Math.abs(deviation) <= ON_TIME_MS) return 'a tiempo';
    return deviation < 0 ? `${-deviation} ms antes` : `${deviation} ms después`;
  }

  const idleText = $derived.by(() => {
    if (play.kind === 'chord') {
      return 'Toca el acorde con tu piano, el teclado del ordenador o la pantalla.';
    }
    if (play.running) return 'Toca el acorde de este compás.';
    if (play.phase === 'done') return 'Pasada terminada.';
    return 'Pulsa Empezar: sonará un compás de metrónomo y después los acordes. Mientras tanto el piano está libre.';
  });

  // Con los ajustes ya leídos se aplica el dispositivo MIDI guardado.
  $effect(() => {
    void settings.midiDeviceId;
    void settings.loaded;
    midi.resync();
  });

  // Un acorde pedido desde el resumen del Escenario se practica aquí.
  $effect(() => {
    const symbol = router.chord;
    if (!symbol) return;
    const parsed = parseChordSymbol(symbol);
    if (parsed?.chord) play.practice(parsed.chord);
    router.clearChord();
  });

  // El micrófono verifica el acorde pedido en lugar de reconocer cualquiera (apartado 5.1).
  $effect(() => {
    const chord = play.target?.chord;
    inputHub.expect(chord ? [chord] : null);
  });

  onMount(() => {
    warmUpAudio(audio.engine);
    void midi.autoConnect();
    if (!mastery.loaded) void mastery.load();
    return () => {
      inputHub.expect(null);
      play.dispose();
    };
  });
</script>

<div
  class="grid gap-5 lg:grid-cols-[16rem_minmax(0,1fr)] xl:grid-cols-[18rem_minmax(0,1fr)]"
  data-testid="play-mode"
>
  <div class="order-2 flex flex-col gap-4 lg:order-1">
    <SegmentedControl
      legend="Ejercicio"
      name="ejercicio"
      options={[...kindOptions]}
      value={play.kind}
      onchange={(value) => play.setKind(value)}
    />

    {#if play.kind === 'chord' && play.focus}
      <div
        class="flex flex-col items-start gap-2 rounded-xl bg-accent-soft p-3 text-sm"
        data-testid="play-focus"
        role="status"
      >
        <p>
          Practicando <strong>{chordSymbol(play.focus, notation)}</strong>, uno de los acordes a
          repasar del Escenario.
        </p>
        <button
          type="button"
          class="min-h-11 rounded-full border border-line bg-surface px-4 font-semibold hover:bg-surface-2"
          onclick={() => play.clearFocus()}
        >
          Volver a los ejercicios
        </button>
      </div>
    {:else if play.kind === 'chord'}
      <SegmentedControl
        legend="Acordes que se piden"
        name="nivel-tocar"
        options={poolOptions}
        value={play.poolId}
        columns="grid-cols-1"
        onchange={(value) => play.setPool(value)}
      />
      <PoolMasterySummary summary={poolSummary} noun="acordes" />
      <details class="rounded-xl border border-line" data-testid="play-mastery">
        <summary class="min-h-11 cursor-pointer rounded-xl px-3 py-2.5 text-sm font-semibold">
          Dominio por acorde
        </summary>
        <ul class="grid max-h-64 gap-1.5 overflow-y-auto border-t border-line p-3 text-sm">
          {#each play.pool.chords as poolChord (itemId(poolChord))}
            <li class="flex flex-wrap items-center justify-between gap-2">
              <span class="font-medium">{chordSymbol(poolChord, notation)}</span>
              <MasteryBadge view={mastery.view(itemId(poolChord))} compact />
            </li>
          {/each}
        </ul>
      </details>
    {:else}
      <div class="flex flex-col gap-1">
        <label for="{id}-progression" class="text-sm font-semibold">Progresión</label>
        <select
          id="{id}-progression"
          class="min-h-11 rounded-xl border border-line bg-surface px-3 text-sm"
          value={play.progressionId}
          onchange={(event) => play.selectProgression(event.currentTarget.value)}
        >
          {#each PROGRESSIONS as def (def.id)}
            <option value={def.id}>{def.name}</option>
          {/each}
        </select>
      </div>
      <div class="flex flex-col gap-1">
        <label for="{id}-key" class="text-sm font-semibold">Tonalidad</label>
        <select
          id="{id}-key"
          class="min-h-11 rounded-xl border border-line bg-surface px-3 text-sm"
          value={String(play.tonic)}
          onchange={(event) => play.setTonic(Number(event.currentTarget.value))}
        >
          {#each tonics as option (option.pitchClass)}
            <option value={String(option.pitchClass)}>{option.label}</option>
          {/each}
        </select>
      </div>
      <div class="flex flex-col gap-1">
        <label for="{id}-repeats" class="text-sm font-semibold">Repeticiones</label>
        <input
          id="{id}-repeats"
          type="number"
          inputmode="numeric"
          min="1"
          max={MAX_REPEATS}
          step="1"
          value={play.repeats}
          disabled={play.running}
          aria-describedby="{id}-repeats-help"
          class="min-h-11 rounded-xl border border-line bg-surface px-3 text-sm disabled:opacity-50"
          onchange={(event) => {
            play.setRepeats(Number(event.currentTarget.value));
            event.currentTarget.value = String(play.repeats);
          }}
        />
        <p id="{id}-repeats-help" class="text-xs text-muted">
          Cuántas veces seguidas se toca la progresión en una pasada.
        </p>
      </div>
      <div class="flex flex-col gap-1">
        <SegmentedControl
          legend="Compás"
          name="compas"
          options={BAR_LENGTHS.map((length) => ({
            value: String(length),
            label: `${length}/4`,
            disabled: play.running,
          }))}
          value={String(play.beatsPerBar)}
          onchange={(value) => play.setBeatsPerBar(Number(value))}
        />
        <p class="text-xs text-muted" data-testid="play-bar-help">
          {BAR_HELP[play.beatsPerBar]}
        </p>
      </div>
      <div class="flex flex-col gap-1">
        <label for="{id}-tempo" class="flex justify-between text-sm font-semibold">
          Tempo
          <span class="font-normal text-muted" data-testid="play-tempo">{play.tempo} BPM</span>
        </label>
        <input
          id="{id}-tempo"
          type="range"
          min={MIN_BPM}
          max={MAX_BPM}
          step="1"
          value={play.tempo}
          class="h-11 w-full cursor-pointer accent-accent"
          oninput={(event) => play.setTempo(Number(event.currentTarget.value))}
        />
      </div>
      <ToggleRow
        label="Ejercicio a dos manos"
        description={play.pendingTwoHands === null
          ? 'La izquierda toca el acorde más abajo; la derecha lo repite.'
          : 'Se aplicará cuando detengas o termine esta pasada.'}
        checked={play.wantsTwoHands}
        onchange={(value) => play.setTwoHands(value)}
      />
      {#if play.twoHands}
        <div class="flex flex-col gap-3" data-testid="two-hands-controls">
          <div class="grid grid-cols-2 gap-3">
            <div class="flex flex-col gap-1">
              <label for="{id}-right-hits" class="text-sm font-semibold text-hand-right">
                <span aria-hidden="true">● </span>Derecha
              </label>
              <input
                id="{id}-right-hits"
                type="number"
                inputmode="numeric"
                min="1"
                max={MAX_HITS}
                step="1"
                value={play.rightHits}
                disabled={play.running}
                class="min-h-11 rounded-xl border border-line bg-surface px-3 text-sm disabled:opacity-50"
                onchange={(event) => {
                  play.setRightHits(Number(event.currentTarget.value));
                  event.currentTarget.value = String(play.rightHits);
                }}
              />
            </div>
            <div class="flex flex-col gap-1">
              <label for="{id}-left-hits" class="text-sm font-semibold text-hand-left">
                <span aria-hidden="true">● </span>Izquierda
              </label>
              <input
                id="{id}-left-hits"
                type="number"
                inputmode="numeric"
                min="1"
                max={MAX_HITS}
                step="1"
                value={play.leftHits}
                disabled={play.running}
                class="min-h-11 rounded-xl border border-line bg-surface px-3 text-sm disabled:opacity-50"
                onchange={(event) => {
                  play.setLeftHits(Number(event.currentTarget.value));
                  event.currentTarget.value = String(play.leftHits);
                }}
              />
            </div>
          </div>
          <p class="text-xs text-muted" data-testid="two-hands-ratio">
            Golpes por acorde: {play.rightHits} contra {play.leftHits}.
          </p>
          <HandOctavePicker
            octaves={play.handOctaves}
            {notation}
            name="octavas-tocar"
            disabled={play.running}
            onchange={(hand, octave) => play.setHandOctave(hand, octave)}
          />
        </div>
      {/if}
    {/if}

    <ToggleRow
      label="Ayuda en el teclado"
      description="Marca con un + las notas que faltan. Apagada, solo se cuentan."
      checked={play.help}
      onchange={(value) => (play.help = value)}
    />

    {#if play.kind === 'progression'}
      <ToggleRow
        label="Usar inversiones"
        description={play.useInversions
          ? 'Cada acorde se mueve a la inversión más cercana al anterior.'
          : 'Todos los acordes se tocan en estado fundamental, sin inversiones.'}
        checked={play.useInversions}
        disabled={play.running}
        onchange={(value) => play.setUseInversions(value)}
      />
    {/if}

    {#if play.kind === 'chord'}
      <ToggleRow
        label="Pasar al siguiente acorde al acertar"
        checked={play.autoNext}
        onchange={(value) => play.setAutoNext(value)}
      />
    {/if}

    <div class="border-t border-line pt-4">
      <MidiPanel
        {midi}
        sound={settings.midiSound}
        onsound={(value) => settings.setMidiSound(value)}
      />
    </div>

    <div class="border-t border-line pt-4">
      <MicPanel {mic} midiActive={midi.active}>
        <ListeningIndicator {mic} {notation} />
      </MicPanel>
    </div>
  </div>

  <div class="order-1 flex min-w-0 flex-col gap-4 lg:order-2">
    <section
      aria-labelledby="{id}-pedido"
      class="flex flex-col gap-3 rounded-2xl border border-line bg-surface px-4 py-3 shadow-card"
      data-testid="play-target"
    >
      <h2 id="{id}-pedido" class="sr-only">Acorde pedido</h2>

      {#if play.kind === 'chord' && target}
        <div class="flex flex-wrap items-center gap-x-4 gap-y-2">
          <p
            class="shrink-0 text-4xl leading-none font-bold tracking-tight"
            data-testid="play-symbol"
          >
            <DualName
              primary={chordSymbol(target.chord, notation)}
              secondary={altNotation ? chordSymbol(target.chord, altNotation) : null}
            />
          </p>
          <div class="min-w-0 flex-1">
            <p class="text-sm text-muted" data-testid="play-name">
              {chordLongName(target.chord, notation)}
            </p>
            {#if targetMastery}
              <p class="mt-0.5" data-testid="play-target-mastery">
                <MasteryBadge view={targetMastery} />
              </p>
            {/if}
            {#if askInversion}
              <p class="text-sm font-semibold" data-testid="play-inversion">
                {inversionLabel(play.inversion)}
              </p>
            {/if}
            <p class="text-xs text-muted" data-testid="play-score">
              Acertados: {play.solved} de {play.presented}
            </p>
          </div>
          <div class="flex flex-wrap gap-2">
            <button
              type="button"
              class="min-h-11 rounded-full border border-line bg-surface px-5 font-semibold hover:bg-surface-2"
              onclick={() => play.hear()}
            >
              Oír el acorde
            </button>
            <button
              type="button"
              class="min-h-11 rounded-full px-5 font-semibold {verdict?.status === 'ok'
                ? 'bg-accent text-on-accent hover:opacity-90'
                : 'border border-line bg-surface hover:bg-surface-2'}"
              onclick={() => play.nextChord()}
            >
              Siguiente acorde
            </button>
          </div>
        </div>
      {:else if play.kind === 'progression'}
        <div class="flex flex-wrap items-center gap-x-4 gap-y-2">
          {#if play.running}
            {#if play.phase === 'countin'}
              <p class="text-4xl leading-none font-bold" data-testid="play-count">
                {play.countBeat}
              </p>
              <p class="text-sm text-muted">Un compás de metrónomo antes del primer acorde.</p>
            {:else if target}
              <p class="text-4xl leading-none font-bold tracking-tight" data-testid="play-symbol">
                <DualName
                  primary={chordSymbol(target.chord, notation)}
                  secondary={altNotation ? chordSymbol(target.chord, altNotation) : null}
                />
              </p>
              <p class="text-sm text-muted">{chordLongName(target.chord, notation)}</p>
            {/if}
          {:else if play.phase === 'done'}
            <p class="text-xl font-bold" data-testid="play-summary">
              {play.okCount} de {plan.chords.length * play.repeats} acordes correctos
            </p>
          {:else}
            <p class="text-sm text-muted">
              {play.progression.name} en {keyName(
                buildKey(play.tonic, play.progression.mode),
                notation,
              )}.
            </p>
          {/if}
          <div class="ml-auto flex flex-wrap gap-2">
            {#if !play.running}
              <button
                type="button"
                class="min-h-11 rounded-full border border-line bg-surface px-5 font-semibold hover:bg-surface-2"
                data-testid="play-preview"
                onclick={() => play.startDemo()}
              >
                Vista previa
              </button>
            {/if}
            <button
              type="button"
              class="min-h-11 rounded-full bg-accent px-6 font-semibold text-on-accent hover:opacity-90"
              onclick={() => (play.running ? play.stop() : play.start())}
            >
              {play.running ? 'Detener' : play.phase === 'done' ? 'Repetir' : 'Empezar'}
            </button>
          </div>
        </div>
      {/if}
    </section>

    {#if !(play.kind === 'progression' && play.phase === 'done')}
      {#if hands}
        <div class="grid gap-3 md:grid-cols-2">
          <VerdictPanel
            title="Mano derecha"
            hand="right"
            verdict={hands.right}
            chord={target?.chord ?? null}
            {notation}
            help={play.help}
            {idleText}
          />
          <VerdictPanel
            title="Mano izquierda"
            hand="left"
            verdict={hands.left}
            chord={target?.chord ?? null}
            {notation}
            help={play.help}
            {idleText}
          />
        </div>
      {:else}
        <VerdictPanel
          {verdict}
          chord={target?.chord ?? null}
          {notation}
          help={play.help}
          {idleText}
          {bassName}
          latencyMs={play.latencyMs}
        />
      {/if}
    {/if}

    {#if play.kind === 'progression' && staffLayout}
      <Staff
        layout={staffLayout}
        label={play.twoHands ? 'Progresión en partitura a dos manos' : 'Progresión en partitura'}
        position={() => play.position()}
        running={play.phase === 'running'}
        currentRef={play.phase === 'running' ? play.stepIndex : null}
        selectedRef={play.running ? null : play.selectedStep}
        marks={staffMarks}
        focusBeat={play.running || play.selectedStep === null
          ? play.running
            ? null
            : 0
          : (plan.startBeats[play.selectedStep] ?? 0)}
        onselectchord={play.running ? undefined : (index) => play.selectStep(index)}
      />
    {:else if play.kind === 'progression'}
      <ol
        class="grid grid-cols-2 gap-2 md:grid-cols-4"
        aria-label="Acordes de la progresión"
        data-testid="play-steps"
      >
        {#each plan.chords as entry, index (index)}
          {@const shownRepetition = play.phase === 'done' ? play.repeats - 1 : play.repetition}
          {@const result = play.outcomeAt(shownRepetition, index)}
          <li
            class="flex min-h-20 rounded-xl border border-line bg-surface data-[current=true]:ring-4 data-[current=true]:ring-accent data-[selected=true]:border-accent data-[selected=true]:bg-accent-soft"
            data-current={play.stepIndex === index && play.phase === 'running'}
            data-selected={play.selectedStep === index && !play.running}
            aria-current={play.stepIndex === index && play.phase === 'running' ? 'step' : undefined}
          >
            <button
              type="button"
              class="flex w-full flex-col items-center justify-center gap-0.5 rounded-xl px-2 py-2 text-center enabled:hover:bg-surface-2 disabled:cursor-default"
              disabled={play.running}
              aria-pressed={play.selectedStep === index && !play.running}
              aria-label="{play.running ? '' : 'Ver y oír '}{chordSymbol(
                entry.chord,
                notation,
              )}, {entry.numeral}"
              onclick={() => play.selectStep(index)}
            >
              <span class="text-xs font-semibold text-muted">{entry.numeral}</span>
              <span class="text-lg leading-tight font-bold">
                <DualName
                  primary={chordSymbol(entry.chord, notation)}
                  secondary={altNotation ? chordSymbol(entry.chord, altNotation) : null}
                />
              </span>
              {#if result}
                {@const outcome = OUTCOME[result.status]}
                <span class="text-xs font-semibold {outcome.tone}">
                  <span aria-hidden="true" class="mr-1">{outcome.glyph}</span>{outcome.text}
                </span>
                {#if result.deviationMs !== null}
                  <span class="text-xs text-muted">{timing(result.deviationMs)}</span>
                {/if}
                {#if result.hits}
                  <span class="text-xs text-muted" data-testid="hand-hits">
                    {#each ['right', 'left'] as const as hand (hand)}
                      {@const own = result.hits.filter((hit) => hit.hand === hand)}
                      <span class={hand === 'right' ? 'text-hand-right' : 'text-hand-left'}>
                        {hand === 'right' ? 'Derecha' : 'Izquierda'}
                        {own.filter((hit) => hit.status === 'ok').length}/{own.length}</span
                      >{hand === 'right' ? ' · ' : ''}
                    {/each}
                  </span>
                {/if}
              {:else}
                <span class="text-xs text-muted">Pendiente</span>
              {/if}
              {#if shownRepetition > 0}
                <span class="text-xs text-muted">
                  Antes:
                  {#each { length: shownRepetition }, before (before)}
                    {@const earlier = play.outcomeAt(before, index)}
                    <span
                      class={earlier ? OUTCOME[earlier.status].tone : ''}
                      role="img"
                      aria-label="vuelta {before + 1}: {earlier
                        ? OUTCOME[earlier.status].text
                        : 'pendiente'}">{earlier ? OUTCOME[earlier.status].glyph : '·'}</span
                    >
                  {/each}
                </span>
              {/if}
            </button>
          </li>
        {/each}
      </ol>
    {/if}

    <Keyboard
      stickers={settings.keyStickers ? settings.notation : null}
      {highlights}
      fixedCenter={center}
      pcBaseMidi={pcKeys.base}
      pcLowerShift={pcKeys.lower}
      heightClass="h-44 md:h-52"
      followPlayed
      externalPressed={play.notes}
      labelFor={spokenKey}
      showHint={false}
      onnoteon={onNoteOn}
      onnoteoff={onNoteOff}
    />

    {#if play.kind === 'progression'}
      <section
        aria-label="Metrónomo"
        class="rounded-2xl border border-line bg-surface px-4 py-3 shadow-card"
        data-testid="play-meter"
      >
        <BeatMeter
          phase={play.phase}
          beatIndex={play.beatIndex}
          countInBeats={play.beatsPerBar}
          beatsPerBar={play.beatsPerBar}
          passBeats={play.passBeats}
          repetition={play.repetition}
          repeats={play.repeats}
          bpm={play.tempo}
          lanes={meterLanes}
          chordSeconds={play.chordSeconds}
          chordBeats={play.chordBeats}
          chordOffset={play.chordOffset}
          chordSerial={play.chordSerial}
        />
      </section>
    {/if}

    {#if play.kind === 'progression' && play.summary}
      <RunSummary
        summary={play.summary}
        chords={plan.chords.map((entry) => entry.chord)}
        {notation}
        tempo={play.tempo}
        repeats={play.repeats}
        twoHands={play.ranTwoHands}
      />
    {/if}

    <p class="text-xs text-muted">
      Con el teclado del ordenador: <kbd class="font-mono">A S D F G H J K L Ñ {'{'}</kbd> son las
      teclas blancas y <kbd class="font-mono">W E T Y U O P</kbd> las negras. También funciona con
      la pantalla táctil y con un teclado MIDI.
      {#if play.kind === 'progression' && play.twoHands}
        A dos manos, mantén <kbd class="font-mono">Mayús</kbd> para tocar con la izquierda, más abajo.
        Las dos manos comparten teclas: toca una y después la otra.
      {/if}
    </p>
  </div>
</div>
