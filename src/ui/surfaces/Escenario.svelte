<script lang="ts">
  import { onMount } from 'svelte';
  import { TONE_INFO } from '../../content/functions';
  import {
    chordLongName,
    chordSymbol,
    formatNote,
    keyName,
    sharpName,
    spokenNoteWithOctave,
  } from '../../core/theory';
  import { targetMidis, type ChordTarget, type Hand, type Verdict } from '../../core/practice';
  import { layoutScore, songScore } from '../../core/notation';
  import { barAtBeat, type ChordEvent } from '../../core/song';
  import { audio } from '../../state/audio.svelte';
  import { warmUpAudio } from '../../state/warm-up';
  import { inputHub, keyboardInput, touchInput } from '../../state/inputs';
  import { library } from '../../state/library.svelte';
  import { mastery } from '../../state/mastery.svelte';
  import { practiceSessions } from '../../state/practice';
  import { mic } from '../../state/mic.svelte';
  import { midi } from '../../state/midi.svelte';
  import { settings } from '../../state/settings.svelte';
  import { editor } from '../../state/songs.svelte';
  import { StageState } from '../../state/stage.svelte';
  import BeatMeter, { type MeterLane } from '../components/BeatMeter.svelte';
  import ChordRail from '../components/ChordRail.svelte';
  import DualName from '../components/DualName.svelte';
  import Keyboard, { type KeySource } from '../components/Keyboard.svelte';
  import LyricsView from '../components/LyricsView.svelte';
  import GoalStrip from '../components/GoalStrip.svelte';
  import PageHeader from '../components/PageHeader.svelte';
  import SongPanel from '../components/SongPanel.svelte';
  import StageControls from '../components/StageControls.svelte';
  import SessionSummary from '../components/SessionSummary.svelte';
  import StageScore from '../components/StageScore.svelte';
  import Staff from '../components/Staff.svelte';
  import { progress } from '../../state/progress.svelte';
  import { router } from '../../state/router.svelte';
  import { guideHighlights, handGuideHighlights } from '../components/stage-highlights';
  import VerdictPanel from '../components/VerdictPanel.svelte';

  /** De Do2 a Do7, como el modo Tocar: cubre un piano digital de 61 teclas. */
  const DEFAULT_CENTER = 66;

  const stage = new StageState({
    hub: inputHub,
    audio: audio.engine,
    settings: () => settings,
    options: () => settings.validation,
    duck: () => mic.listening && !settings.headphones && !midi.active,
    midi: { source: midi.source, sound: () => settings.midiSound },
    savePractice: (prefs) => void settings.setStagePractice(prefs),
    sessions: practiceSessions,
    mastery,
    progress,
  });

  const id = $props.id();
  let panelOpen = $state(false);
  let panelTab = $state<'biblioteca' | 'editor'>('biblioteca');
  let hasDraft = $state(false);
  let initialized = false;

  const notation = $derived(settings.notation);
  const altNotation = $derived(settings.altNotation);
  const song = $derived(stage.song);
  const current = $derived(stage.currentEvent);
  const entry = $derived(
    stage.currentIndex === null ? null : (stage.analysis[stage.currentIndex] ?? null),
  );
  const nextEvent = $derived(
    stage.nextIndex === null ? null : (stage.song.events[stage.nextIndex] ?? null),
  );
  const nextEntry = $derived(
    stage.nextIndex === null ? null : (stage.analysis[stage.nextIndex] ?? null),
  );
  const target = $derived(stage.target);
  const keyText = $derived(
    stage.resolved
      ? `${keyName(stage.resolved.key, notation)}${stage.resolved.detected ? ' (detectada)' : ''}`
      : 'sin tonalidad',
  );
  const center = $derived.by(() => {
    const plan = stage.twoHands ? stage.handPlan : null;
    const midis = plan
      ? [...(plan.left?.midi ?? []), ...(plan.right?.midi ?? [])]
      : (target?.midi ?? []);
    return midis.length > 0
      ? Math.round((Math.min(...midis) + Math.max(...midis)) / 2)
      : DEFAULT_CENTER;
  });
  /** Parado, cada mano muestra su estado en espera en lugar de saltar al panel de una mano. */
  const IDLE_VERDICT: Verdict = {
    status: 'empty',
    correct: [],
    missing: [],
    extra: [],
    bass: 'none',
    requiredCount: 0,
  };
  const hands = $derived<Record<Hand, Verdict> | null>(
    stage.twoHands ? (stage.handVerdicts ?? { right: IDLE_VERDICT, left: IDLE_VERDICT }) : null,
  );
  const highlights = $derived(
    stage.twoHands
      ? handGuideHighlights({
          plan: stage.phase === 'countin' ? null : stage.handPlan,
          next: stage.nextHandPlan,
          verdicts: hands,
          anticipate: stage.anticipating,
          notation,
        })
      : guideHighlights({
          target: stage.phase === 'countin' ? null : target,
          next: stage.nextTarget,
          verdict: stage.verdict,
          anticipate: stage.anticipating,
          notation,
        }),
  );
  /**
   * Teclado del ordenador a dos manos: sin Mayús toca desde el Do de la octava de la derecha y con
   * Mayús baja hasta la octava de la izquierda.
   */
  const pcKeys = $derived.by(() => {
    if (!stage.twoHands) return { base: 60, lower: 0 };
    const { right, left } = stage.handOctaves;
    return { base: 12 * (right + 1), lower: 12 * (right - left) };
  });
  /** En la cuenta previa el carril ya va al compás por el que empieza la canción. */
  const startFocusBar = $derived.by(() => {
    if (stage.phase !== 'countin') return null;
    const bar = stage.loop ? barAtBeat(song, stage.loop.from) : stage.startBar;
    return bar < 0 ? null : bar;
  });
  /** Nombre dentro de cada cabeza del pentagrama: "sol" en latina y "G" en americana. */
  function headLabel(name: string): string {
    const text = formatNote(name, notation);
    return notation === 'latina' ? text.toLowerCase() : text;
  }
  /** La canción en pentagrama, si se pidió en los ajustes (ADR 0029). */
  const staffLayout = $derived.by(() => {
    if (!settings.staffView) return null;
    const midisOf = (targets: readonly (ChordTarget | null)[]) =>
      targets.map((item) => (item ? targetMidis(item) : null));
    return layoutScore(
      songScore({
        song,
        key: stage.resolved?.key ?? null,
        notation,
        labels: settings.staffNoteNames,
        labelOf: headLabel,
        hands: stage.twoHands
          ? {
              right: { events: stage.handEvents.right, midis: midisOf(stage.handTargets.right) },
              left: { events: stage.handEvents.left, midis: midisOf(stage.handTargets.left) },
            }
          : null,
        midis: midisOf(stage.targets),
      }),
    );
  });
  /** Parado, el pentagrama va al acorde elegido o al compás de salida; en la cuenta previa, al de salida. */
  const staffFocus = $derived.by(() => {
    if (stage.phase === 'countin')
      return stage.loop?.from ?? song.bars[stage.startBar]?.startBeat ?? 0;
    if (stage.running) return null;
    const selected = stage.selectedIndex === null ? null : song.events[stage.selectedIndex];
    return selected?.startBeat ?? stage.loop?.from ?? song.bars[stage.startBar]?.startBeat ?? 0;
  });
  const meterPhase = $derived(stage.phase === 'playing' ? ('running' as const) : stage.phase);
  const countInBeats = $derived(settings.countInBars * song.beatsPerBar);
  const beatIndex = $derived.by(() => {
    if (stage.phase === 'countin') return stage.countBeat === null ? null : stage.countBeat - 1;
    if (stage.phase === 'playing' && stage.beat !== null) return countInBeats + stage.beat;
    return null;
  });
  /** Compás que dibuja el metrónomo: el que suena o, parado, el de salida. */
  const meterBar = $derived.by(() => {
    const bars = song.bars;
    if (stage.beat === null) return Math.min(stage.startBar, Math.max(0, bars.length - 1));
    let found = 0;
    bars.forEach((item, index) => {
      if (item.startBeat <= stage.beat! + 1e-9) found = index;
    });
    return found;
  });
  /** Golpes de una lista de acordes dentro del compás del medidor, como fracción de su duración. */
  function hitsIn(events: readonly ChordEvent[]): number[] {
    const from = song.bars[meterBar]?.startBeat ?? 0;
    return events
      .filter(
        (event) =>
          event.chord !== null &&
          event.startBeat >= from - 1e-9 &&
          event.startBeat < from + song.beatsPerBar,
      )
      .map((event) => (event.startBeat - from) / song.beatsPerBar);
  }
  const meterLanes = $derived<MeterLane[]>(
    stage.twoHands
      ? [
          { id: 'right', name: 'Derecha', positions: hitsIn(stage.handEvents.right) },
          { id: 'left', name: 'Izquierda', positions: hitsIn(stage.handEvents.left) },
        ]
      : [{ id: 'chord', name: 'Acorde', positions: hitsIn(song.events) }],
  );
  const bar = $derived(stage.beat === null ? null : Math.floor(stage.beat / song.beatsPerBar) + 1);
  /** Nombre de un acorde de la canción en la notación elegida. */
  function eventLabel(index: number | null | undefined): string | null {
    const event = index === null || index === undefined ? null : song.events[index];
    if (!event) return null;
    return event.chord ? chordSymbol(event.chord, notation) : event.symbol;
  }
  const showScore = $derived(stage.scoring);
  /** El resumen se abre solo al terminar cada sesión y se puede cerrar. */
  let summaryOpen = $state(false);
  let summarySessionId: string | null = null;
  $effect(() => {
    const sessionId = stage.session?.id ?? null;
    if (sessionId && sessionId !== summarySessionId) {
      summarySessionId = sessionId;
      summaryOpen = true;
    }
  });
  const summary = $derived(summaryOpen && !stage.running ? stage.session : null);
  const problems = $derived(stage.issues.filter((issue) => issue.severity === 'error').length);

  const statusText = $derived.by(() => {
    if (stage.phase === 'countin') return `Cuenta previa, pulso ${stage.countBeat ?? 1}`;
    if (stage.phase === 'playing') return `Compás ${bar ?? 1} de ${song.bars.length}`;
    if (stage.phase === 'done') return 'Canción terminada';
    return 'Parado';
  });

  const idleText = $derived.by(() => {
    if (stage.phase === 'countin') return 'Cuenta previa: prepárate para el primer acorde.';
    if (stage.phase === 'playing') {
      if (stage.part === 'bass') return 'Toca el bajo de este compás.';
      return 'Toca el acorde de este compás.';
    }
    if (stage.phase === 'done') return 'La canción terminó.';
    return 'Pulsa Empezar: un compás de cuenta y después los acordes.';
  });

  const bassName = $derived.by(() => {
    const lowest = target?.midi?.[0];
    if (lowest === undefined || !target) return null;
    return target.chord.bass?.name ?? null;
  });

  function spokenKey(midiNote: number): string {
    const note = target?.chord.notes.find((candidate) => candidate.pitchClass === midiNote % 12);
    return spokenNoteWithOctave(note?.name ?? sharpName(midiNote % 12), midiNote, notation);
  }

  function onNoteOn(midiNote: number, source: KeySource) {
    (source === 'touch' ? touchInput : keyboardInput).noteOn(midiNote);
    audio.engine.noteOn(midiNote);
  }

  function onNoteOff(midiNote: number, source: KeySource) {
    (source === 'touch' ? touchInput : keyboardInput).noteOff(midiNote);
    audio.engine.noteOff(midiNote);
  }

  function openPanel(tab: 'biblioteca' | 'editor') {
    panelTab = tab;
    panelOpen = true;
  }

  function editCurrent() {
    const stored = library.byId(stage.songId);
    if (stored && !(editor.dirty && editor.editingId !== stored.id)) editor.open(stored);
    openPanel('editor');
  }

  async function saveVersion() {
    const saved = await library.save({
      source: stage.transposedSource(),
      derivedFrom: stage.songId,
      semitones: stage.semitones,
    });
    await settings.setLastSongId(saved.id);
    stage.loadStored(saved);
  }

  async function addExamples() {
    const added = await library.addExamples();
    const first = added.at(-1) ?? library.songs[0];
    if (first) {
      await settings.setLastSongId(first.id);
      stage.loadStored(first);
    }
  }

  /** Los ejemplos nuevos de esta versión llegan solos, una única vez. */
  async function receiveExamples() {
    const result = await library.syncExamples(settings.seenExamples, settings.examplesRevision);
    if (
      result.seen.length !== settings.seenExamples.length ||
      result.revision !== settings.examplesRevision
    ) {
      await settings.setSeenExamples(result.seen, result.revision);
    }
  }

  // Con los ajustes y la biblioteca leídos, se abre la última canción.
  $effect(() => {
    if (initialized || !settings.loaded || !library.loaded) return;
    initialized = true;
    stage.applyPractice(settings.stagePractice);
    const last = library.byId(settings.lastSongId);
    if (last && stage.songId === null) stage.loadStored(last);
    void receiveExamples();
  });

  // La banda y el volumen siguen a los ajustes, también con la canción sonando.
  $effect(() => stage.applyBand());
  $effect(() => stage.applyVolumes());

  // Con los ajustes ya leídos se aplica el dispositivo MIDI guardado.
  $effect(() => {
    void settings.midiDeviceId;
    void settings.loaded;
    midi.resync();
  });

  // El micrófono verifica el acorde pedido (y el siguiente, un pulso antes) en lugar de reconocer cualquiera.
  $effect(() => {
    inputHub.expect(stage.expected);
  });

  onMount(() => {
    warmUpAudio(audio.engine);
    void midi.autoConnect();
    void library.load().then(() => {
      hasDraft = editor.restore();
    });
    return () => {
      inputHub.expect(null);
      stage.dispose();
    };
  });
</script>

<PageHeader title="Escenario" class="mb-3" />
<div class="mb-3"><GoalStrip /></div>

<div class="flex flex-col gap-4">
  <section
    aria-labelledby="{id}-song"
    class="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl border border-line bg-surface px-4 py-3 shadow-card"
    data-testid="stage-song"
  >
    <div class="min-w-0 flex-1">
      <h2 id="{id}-song" class="truncate text-lg font-bold" data-testid="stage-title">
        {stage.hasSong ? song.title : 'Ninguna canción abierta'}
      </h2>
      <p class="truncate text-sm text-muted">
        {#if stage.hasSong}
          {song.artist ? `${song.artist} · ` : ''}{keyText} · {song.time.numerator}/{song.time
            .denominator}
        {:else}
          Abre una de tu biblioteca o escribe una nueva.
        {/if}
      </p>
    </div>
    <div class="flex flex-wrap items-center gap-2">
      {#if stage.hasSong && !stage.running}
        <button
          type="button"
          class="min-h-11 rounded-full border border-line bg-surface px-5 text-sm font-semibold hover:bg-surface-2"
          data-testid="stage-preview"
          onclick={() => void stage.startPreview()}
        >
          Vista previa
        </button>
      {/if}
      {#if stage.hasSong}
        <button
          type="button"
          class="min-h-11 rounded-full bg-accent px-7 font-semibold text-on-accent hover:opacity-90"
          aria-pressed={stage.running}
          data-testid="stage-play"
          onclick={() => (stage.running ? stage.stop() : void stage.start())}
        >
          {stage.running ? 'Detener' : stage.phase === 'done' ? 'Repetir' : 'Empezar'}
        </button>
      {/if}
      <button
        type="button"
        class="min-h-11 rounded-full border border-line bg-surface px-5 text-sm font-semibold hover:bg-surface-2"
        onclick={() => openPanel('biblioteca')}
      >
        Canciones
      </button>
      {#if stage.hasSong}
        <button
          type="button"
          class="min-h-11 rounded-full border border-line bg-surface px-5 text-sm font-semibold hover:bg-surface-2"
          onclick={editCurrent}
        >
          Editar
        </button>
      {/if}
    </div>
  </section>

  {#if hasDraft}
    <p
      class="flex flex-wrap items-center gap-3 rounded-xl bg-surface-2 p-3 text-sm"
      role="status"
      data-testid="draft-note"
    >
      Tienes un borrador sin guardar en el editor.
      <button
        type="button"
        class="min-h-11 rounded-full border border-line bg-surface px-4 font-semibold hover:bg-surface-2"
        onclick={() => {
          hasDraft = false;
          openPanel('editor');
        }}
      >
        Seguir editando
      </button>
    </p>
  {/if}

  {#if stage.hasSong && problems > 0}
    <p class="rounded-xl bg-surface-2 p-3 text-sm" role="status" data-testid="song-problems">
      <span aria-hidden="true">! </span>El texto de esta canción tiene {problems}
      {problems === 1 ? 'error' : 'errores'}: se toca lo que se pudo leer.
      <button type="button" class="font-semibold underline" onclick={editCurrent}>
        Abrir el editor
      </button>
    </p>
  {/if}

  {#if !stage.hasSong}
    <section
      class="flex flex-col items-start gap-3 rounded-2xl border border-line bg-surface p-5 shadow-card"
      data-testid="stage-empty"
    >
      <h2 class="font-semibold">Tus canciones</h2>
      <p class="text-sm text-muted">
        Pega o sube el cifrado de acordes de una canción (ChordPro, rejilla de compases o acordes
        sobre la letra) y tócala con carril, letra, banda y metrónomo. Las canciones se quedan en
        este dispositivo.
      </p>
      <div class="flex flex-wrap gap-2">
        <button
          type="button"
          class="min-h-11 rounded-full bg-accent px-5 text-sm font-semibold text-on-accent hover:opacity-90"
          onclick={() => {
            editor.open(null);
            openPanel('editor');
          }}
        >
          Escribir o importar una canción
        </button>
        <button
          type="button"
          class="min-h-11 rounded-full border border-line bg-surface px-5 text-sm font-semibold hover:bg-surface-2"
          onclick={addExamples}
        >
          Probar con canciones de ejemplo
        </button>
      </div>
    </section>
  {:else}
    <div
      class="flex flex-col gap-4 lg:grid lg:grid-cols-[minmax(0,1fr)_20rem] xl:grid-cols-[minmax(0,1fr)_24rem]"
    >
      <!-- Columna principal: lo que se mira mientras se toca. Bajo lg ambas columnas se mezclan con "order". -->
      <div class="contents lg:flex lg:min-w-0 lg:flex-col lg:gap-3">
        <div
          class="order-1 grid items-stretch gap-2 lg:order-none lg:grid-cols-[auto_minmax(0,1fr)] {hands
            ? 'xl:grid-cols-[auto_minmax(0,1fr)_minmax(0,1fr)]'
            : ''}"
        >
          <section
            aria-labelledby="{id}-now"
            class="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-xl border border-line bg-surface px-3 py-1.5 shadow-card"
            data-testid="stage-now"
          >
            <h2 id="{id}-now" class="sr-only">Acorde actual y siguiente</h2>
            <div class="flex min-w-0 items-baseline gap-2">
              <span class="text-xs font-semibold text-muted">Ahora</span>
              <span
                class="text-2xl leading-none font-bold tracking-tight"
                data-testid="stage-symbol"
              >
                {#if current?.chord}
                  <DualName
                    primary={chordSymbol(current.chord, notation)}
                    secondary={altNotation ? chordSymbol(current.chord, altNotation) : null}
                  />
                {:else if current}
                  {current.symbol}
                {:else}
                  <span class="text-muted">{stage.phase === 'countin' ? stage.countBeat : '–'}</span
                  >
                {/if}
              </span>
              <span class="text-xs text-muted">
                {#if entry}
                  <span aria-hidden="true" style:color={TONE_INFO[entry.tone].color}>
                    {TONE_INFO[entry.tone].glyph}
                  </span>
                  {entry.numeral} · {TONE_INFO[entry.tone].label}
                {:else if current?.chord}
                  {chordLongName(current.chord, notation)}
                {:else if stage.phase === 'countin'}
                  Cuenta previa
                {/if}
              </span>
            </div>

            <div
              class="flex min-w-0 items-baseline gap-2 border-l border-line pl-4"
              data-testid="stage-next"
            >
              <span class="text-xs font-semibold text-muted">Siguiente</span>
              <span class="text-lg leading-none font-semibold" data-testid="stage-next-symbol">
                {#if nextEvent?.chord}
                  <DualName
                    primary={chordSymbol(nextEvent.chord, notation)}
                    secondary={altNotation ? chordSymbol(nextEvent.chord, altNotation) : null}
                  />
                {:else if nextEvent}
                  {nextEvent.symbol}
                {:else}
                  <span class="text-muted">–</span>
                {/if}
              </span>
              <span class="text-xs text-muted">
                {#if nextEntry}{nextEntry.numeral}{/if}
                {#if stage.beatsToNext !== null && stage.running}
                  · {stage.beatsToNext === 1 ? 'en 1 pulso' : `en ${stage.beatsToNext} pulsos`}
                {/if}
              </span>
            </div>

            {#if stage.part !== 'both'}
              <span
                class="rounded-full bg-surface-2 px-2 py-0.5 text-xs font-semibold"
                data-testid="stage-part"
              >
                {#if stage.part === 'bass'}
                  Solo bajo{target?.chord.bass
                    ? `: ${formatNote(target.chord.bass.name, notation)}`
                    : ''}
                {:else}
                  Solo acorde
                {/if}
              </span>
            {/if}

            <p class="sr-only" role="status" data-testid="stage-status">{statusText}</p>
          </section>

          {#if hands}
            <div class="grid gap-2 md:grid-cols-2 lg:col-span-2 xl:contents">
              <VerdictPanel
                title="Mano derecha"
                hand="right"
                verdict={hands.right}
                chord={target?.chord ?? null}
                {notation}
                help={true}
                {idleText}
                compact
              />
              <VerdictPanel
                title="Mano izquierda"
                hand="left"
                verdict={hands.left}
                chord={target?.chord ?? null}
                {notation}
                help={true}
                {idleText}
                compact
              />
            </div>
          {:else}
            <VerdictPanel
              verdict={stage.verdict}
              chord={stage.phase === 'playing' ? (target?.chord ?? null) : null}
              {notation}
              help={true}
              {idleText}
              compact
              {bassName}
              latencyMs={stage.latencyMs}
            />
          {/if}
        </div>

        {#if summary}
          <div class="order-1 lg:order-none">
            <SessionSummary
              session={summary}
              attempts={stage.attempts}
              previous={stage.previousSession}
              {song}
              {notation}
              onpractice={(symbol) => router.practiceChord(symbol)}
              onclose={() => (summaryOpen = false)}
            />
          </div>
        {/if}

        {#if showScore}
          <div class="order-1 lg:order-none">
            <StageScore
              metrics={stage.metrics}
              advance={stage.mode.advance}
              windowMs={stage.mode.windowMs}
              last={stage.lastAttempt}
              lastLabel={eventLabel(stage.lastAttempt?.index)}
              waiting={stage.waiting}
              waitingLabel={eventLabel(stage.currentIndex)}
              canForce={mic.listening && !midi.active}
              onforce={() => stage.forcePass()}
            />
          </div>
        {/if}

        <div class="order-3 lg:order-none">
          {#if staffLayout}
            <Staff
              layout={staffLayout}
              label={stage.twoHands ? 'Partitura a dos manos' : 'Partitura'}
              position={() => stage.position()}
              running={stage.phase === 'playing'}
              currentRef={stage.currentIndex}
              selectedRef={stage.running ? null : stage.selectedIndex}
              marks={stage.scoring || stage.attempts.length > 0 ? stage.marks : null}
              focusBeat={staffFocus}
              loop={stage.loop}
              startBar={stage.running ? null : stage.startBar}
              onselectbar={stage.running ? undefined : (barIndex) => stage.setStartBar(barIndex)}
              onselectchord={stage.running ? undefined : (index) => stage.selectChord(index)}
            />
          {:else}
            <ChordRail
              {song}
              analysis={stage.analysis}
              {notation}
              {altNotation}
              currentIndex={stage.currentIndex}
              nextIndex={stage.nextIndex}
              loop={stage.loop}
              startBar={stage.running ? null : stage.startBar}
              onselectbar={stage.running ? undefined : (barIndex) => stage.setStartBar(barIndex)}
              onselectchord={stage.running ? undefined : (index) => stage.selectChord(index)}
              selectedIndex={stage.running ? null : stage.selectedIndex}
              hands={stage.twoHands ? stage.handEvents : null}
              rightIndex={stage.rightIndex}
              leftIndex={stage.leftIndex}
              focusBar={startFocusBar}
              marks={stage.scoring || stage.attempts.length > 0 ? stage.marks : null}
            />
          {/if}
        </div>

        <div class="order-4 lg:order-none">
          <Keyboard
            stickers={settings.keyStickers ? settings.notation : null}
            {highlights}
            fixedCenter={center}
            pcBaseMidi={pcKeys.base}
            pcLowerShift={pcKeys.lower}
            heightClass="h-40 md:h-44"
            followPlayed
            externalPressed={stage.notes}
            labelFor={spokenKey}
            showHint={false}
            onnoteon={onNoteOn}
            onnoteoff={onNoteOff}
          />
        </div>

        <section
          aria-label="Metrónomo"
          class="order-5 rounded-2xl border border-line bg-surface px-4 py-3 shadow-card lg:order-none"
          data-testid="stage-meter"
        >
          <BeatMeter
            phase={meterPhase}
            {beatIndex}
            {countInBeats}
            beatsPerBar={song.beatsPerBar}
            passBeats={song.totalBeats}
            repetition={stage.loops}
            repeats={stage.loop ? 2 : 1}
            bpm={stage.tempo}
            lanes={meterLanes}
            windowName="compás"
            chordBeats={song.beatsPerBar}
            chordSeconds={(song.beatsPerBar * 60) / stage.tempo}
            chordSerial={stage.loops * song.bars.length + meterBar}
          />
        </section>

        <div class="order-6 lg:order-none">
          <p class="text-xs text-muted">
            Con el teclado del ordenador: <kbd class="font-mono">A S D F G H J K L Ñ {'{'}</kbd> son
            las teclas blancas y <kbd class="font-mono">W E T Y U O P</kbd> las negras. También funciona
            con la pantalla táctil, un teclado MIDI y el micrófono. Las teclas pálidas con ▸ son el acorde
            que viene.
          </p>
        </div>
      </div>

      <div class="contents lg:flex lg:min-w-0 lg:flex-col lg:gap-4">
        <LyricsView
          {song}
          {notation}
          currentIndex={stage.currentIndex}
          class="order-2 max-h-72 lg:order-none lg:max-h-[22rem] xl:max-h-[30rem] {settings.staffView
            ? 'max-lg:hidden'
            : ''}"
        />
        <div class="order-7 min-w-0 lg:order-none">
          <StageControls {stage} onsaveversion={saveVersion} />
        </div>
      </div>
    </div>
  {/if}
</div>

<SongPanel bind:open={panelOpen} bind:tab={panelTab} {stage} />
