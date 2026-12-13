<script lang="ts">
  import { onMount } from 'svelte';
  import { TONE_INFO } from '../../content/functions';
  import { progressionById } from '../../content/progressions';
  import { chordItemId } from '../../core/practice';
  import {
    CHORD_QUALITIES,
    analyzeChord,
    detectChord,
    bassMidi,
    buildChordFromName,
    buildKey,
    keyName,
    realizeProgression,
    chordLongName,
    chordSymbol,
    maxInversion,
    raisedNote,
    suggestVoicing,
    voiceChord,
    describeDiff,
    diatonicChords,
    diffChords,
    formatNote,
    noteRoleLabel,
    qualityChip,
    spellInKey,
    spellRoot,
    sharpName,
    spokenNote,
    spokenNoteWithOctave,
    withBass,
    type Chord,
    type ChordMidiNote,
    type ChordDiff,
    type ChordNote,
    type ChordQuality,
    type ChordRole,
    type Key,
    type KeyChord,
  } from '../../core/theory';
  import { Sequencer } from '../../engines/sequencer';
  import { audio } from '../../state/audio.svelte';
  import { warmUpAudio } from '../../state/warm-up';
  import { mastery } from '../../state/mastery.svelte';
  import { midi } from '../../state/midi.svelte';
  import { bindMidiSound } from '../../state/midi-sound';
  import { settings } from '../../state/settings.svelte';
  import DualName from './DualName.svelte';
  import FeelingPanel from './FeelingPanel.svelte';
  import FunctionBadge from './FunctionBadge.svelte';
  import FunctionPanel from './FunctionPanel.svelte';
  import InfoCard from './InfoCard.svelte';
  import InversionControl from './InversionControl.svelte';
  import Keyboard, { type KeyHighlight, type KeyMark } from './Keyboard.svelte';
  import { PIANO_HIGH_MIDI, PIANO_LOW_MIDI } from './keyboard-layout';
  import KeyPanel from './KeyPanel.svelte';
  import KeyStrip from './KeyStrip.svelte';
  import ProgressionPanel from './ProgressionPanel.svelte';
  import MasteryBadge from './MasteryBadge.svelte';
  import RootPicker from './RootPicker.svelte';
  import SegmentedControl from './SegmentedControl.svelte';
  import StructurePanel from './StructurePanel.svelte';
  import ToggleRow from './ToggleRow.svelte';

  type PlayMode = 'block' | 'arpeggio';
  type ColorMode = 'interval' | 'function';

  /** Pausa tras la que un cambio de acorde empieza una tanda nueva y fija un nuevo acorde de partida. */
  const ORIGIN_PAUSE_MS = 4000;
  /** Sol4, la nota de la tecla G del ordenador: en piano libre el teclado se queda centrado aquí. */
  const FREE_CENTER = 67;

  let rootName = $state('C');
  let quality = $state<ChordQuality>('major');
  /** Papel de la nota que va en el bajo (acorde con bajo), o null si no hay. */
  let bassRole = $state<ChordRole | null>(null);
  let key = $state<Key | null>(null);
  let sevenths = $state(false);
  let colorMode = $state<ColorMode>('interval');
  let playMode = $state<PlayMode>('block');
  /** Último cambio de calidad con la misma raíz; alimenta la animación de morfosis. */
  let morph = $state<{
    id: number;
    diff: ChordDiff;
    fromNotes: ChordMidiNote[];
    fromQuality: ChordQuality;
  } | null>(null);
  /** Sin raíz elegida el piano es libre: se reconoce el acorde que forman las notas que suenan. */
  let free = $state(false);
  /** Notas pulsadas en el teclado de la pantalla o del ordenador. */
  let localHeld = $state<number[]>([]);
  /** Notas que suenan por un teclado MIDI. */
  let midiHeld = $state<number[]>([]);
  const held = $derived([...new Set([...localHeld, ...midiHeld])].sort((a, b) => a - b));
  let detected = $state<Chord | null>(null);
  let inversion = $state(0);
  /** Desplazamiento en octavas que aplica la sugerencia de voces; la inversión manual lo anula. */
  let octaveShift = $state(0);
  let smooth = $state(false);
  /** Acorde anterior con sus notas, para sugerir la inversión de menor movimiento. */
  let previous = $state<{ symbol: string; midis: number[]; rootPitchClass: number } | null>(null);
  /** Instante del último cambio de acorde a mano; separa una tanda de clics de la siguiente. */
  let lastChangeAt = 0;
  let suggestion = $state<{ inversion: number; movement: number; from: string } | null>(null);
  let progressionId = $state<string | null>(null);
  let progressionOpen = $state(false);
  let progressionNote = $state('');
  let tempo = $state(100);
  let loop = $state(true);
  let running = $state(false);
  let stepIndex = $state<number | null>(null);
  /** Notas del último acorde de la progresión, para conducir las voces hasta el siguiente. */
  let lastVoiced: number[] | null = null;
  let compared = $state<{ quality: ChordQuality; diff: ChordDiff } | null>(null);
  let compareTimer: ReturnType<typeof setTimeout> | undefined;

  const notation = $derived(settings.notation);
  const altNotation = $derived(settings.altNotation);

  function make(name: string, kind: ChordQuality, role: ChordRole | null): Chord {
    const base = buildChordFromName(name, kind);
    const bass = role ? base.notes.find((note) => note.role === role && role !== 'root') : null;
    return withBass(base, bass?.name ?? null);
  }

  const base = $derived(make(rootName, quality, bassRole));
  const chord = $derived(free && detected ? detected : base);
  const rootPc = $derived(chord.rootPitchClass);
  const maxInv = $derived(maxInversion(chord));
  const shownInversion = $derived(Math.min(inversion, maxInv));
  const midiNotes = $derived(voiceChord(chord, shownInversion, octaveShift));
  const bassKey = $derived(bassMidi(chord, midiNotes[0]?.midi ?? 60));
  const raised = $derived(raisedNote(chord, shownInversion));

  const analysis = $derived(key ? analyzeChord(key, { ...chord, bass: null }) : null);
  /** Colorear por función solo tiene sentido con una tonalidad activa. */
  const byFunction = $derived(colorMode === 'function' && analysis !== null);
  const tone = $derived(analysis ? TONE_INFO[analysis.tone] : null);

  function midisOf(target: Chord, inv = shownInversion, shift = octaveShift): number[] {
    const notes = voiceChord(target, inv, shift);
    const bass = bassMidi(target, notes[0]?.midi ?? 60);
    return [...(bass === null ? [] : [bass]), ...notes.map((n) => n.midi)];
  }

  /** Dentro de una tonalidad las raíces de la escala se escriben como ella. */
  function spell(pitchClass: number, kind: ChordQuality): string {
    return (key ? spellInKey(key, pitchClass) : null) ?? spellRoot(pitchClass, kind);
  }

  const strip = $derived(key ? diatonicChords(key, { sevenths }) : []);
  const progression = $derived(progressionId ? (progressionById(progressionId) ?? null) : null);
  const realized = $derived(progression && key ? realizeProgression(progression, key) : []);

  const sequencer = new Sequencer({
    onstep: (index) => playStep(index),
    onstop: () => {
      running = false;
      stepIndex = null;
    },
  });

  const roots = $derived(
    Array.from({ length: 12 }, (_, pitchClass) => {
      const name = spell(pitchClass, quality);
      return {
        pitchClass,
        label: formatNote(name, notation),
        alt: altNotation ? formatNote(name, altNotation) : null,
        spoken: spokenNote(name, notation),
      };
    }),
  );

  const ROLE_COLOR: Record<string, string> = {
    root: 'var(--pl-int-root)',
    third: 'var(--pl-int-third)',
    fifth: 'var(--pl-int-fifth)',
    seventh: 'var(--pl-int-seventh)',
    ext: 'var(--pl-int-ext)',
  };

  /** Color de la calidad de la que se viene: el de la nota que cambia, o el de la función. */
  const fromColor = $derived.by(() => {
    if (!morph) return undefined;
    if (byFunction && tone) return tone.color;
    const change = morph.diff.changes[0];
    return ROLE_COLOR[(change?.to ?? change?.from)?.role ?? 'third'];
  });

  const qualityOptions = $derived(
    CHORD_QUALITIES.map((value) => ({
      value,
      label: qualityChip(value),
      hint: undefined,
      from: morph && morph.fromQuality === value && fromColor ? { color: fromColor } : undefined,
    })),
  );

  const bassOptions = $derived([
    { value: 'none', label: 'Sin bajo' },
    ...chord.notes
      .filter((note) => note.role !== 'root')
      .map((note) => ({
        value: note.role,
        label: chordSymbol(withBass({ ...chord }, note.name), notation),
      })),
  ]);

  const playOptions: { value: PlayMode; label: string }[] = [
    { value: 'block', label: 'Bloque' },
    { value: 'arpeggio', label: 'Arpegio' },
  ];

  const BADGES: Record<string, string> = { '2M': '2', '4P': '4', '9M': '9' };

  function badgeOf(note: ChordNote): string {
    switch (note.role) {
      case 'root':
        return '1';
      case 'third':
        return '3';
      case 'fifth':
        return '5';
      case 'seventh':
        return '7';
      default:
        return BADGES[note.interval] ?? '';
    }
  }

  function describe(note: ChordNote): string {
    return `${noteRoleLabel(note).replace(/^la /, '')} del acorde`;
  }

  const chordHighlights = $derived<KeyHighlight[]>([
    ...midiNotes.map((note) => {
      const change = morph?.diff.changes.find(
        (candidate) => candidate.to?.role === note.role && candidate.to.name === note.name,
      );
      const origin = change?.from
        ? morph?.fromNotes.find((candidate) => candidate.name === change.from?.name)?.midi
        : undefined;
      const isRaised = raised?.role === note.role;
      return {
        midi: note.midi,
        role: note.role,
        label: formatNote(note.name, notation),
        badge: badgeOf(note),
        description:
          describe(note) +
          (isRaised ? ', la nota que pasa arriba' : '') +
          (byFunction && tone ? `, función ${tone.label}` : ''),
        color: byFunction ? tone?.color : undefined,
        fromMidi: origin ?? (isRaised && !morph ? note.midi - 12 : undefined),
        mark: isRaised ? '▲' : undefined,
      };
    }),
    ...(chord.bass && bassKey !== null
      ? [
          {
            midi: bassKey,
            role: 'bass' as const,
            label: formatNote(chord.bass.name, notation),
            badge: 'B',
            description: 'bajo del acorde',
            color: byFunction ? tone?.color : undefined,
          },
        ]
      : []),
  ]);

  /** Piano libre: se resaltan solo las notas que suenan, con el papel que tienen en el acorde reconocido. */
  const freeHighlights = $derived<KeyHighlight[]>(
    held.map((midi) => {
      const note = detected?.notes.find((candidate) => candidate.pitchClass === midi % 12);
      return {
        midi,
        role: note?.role ?? 'ext',
        label: formatNote(note?.name ?? sharpName(midi % 12), notation),
        badge: note ? badgeOf(note) : '',
        description: note ? describe(note) : 'nota libre',
        color: byFunction ? tone?.color : undefined,
      };
    }),
  );

  const highlights = $derived(free ? freeHighlights : chordHighlights);

  /** Grado de cada nota de la escala, con el color de la función de su acorde. */
  const marks = $derived.by<KeyMark[]>(() => {
    if (!byFunction || !key) return [];
    const result: KeyMark[] = [];
    for (const entry of diatonicChords(key)) {
      const info = TONE_INFO[entry.tone];
      for (let midi = PIANO_LOW_MIDI; midi <= PIANO_HIGH_MIDI; midi++) {
        if (midi % 12 !== entry.chord.rootPitchClass) continue;
        result.push({
          midi,
          label: entry.numeral,
          glyph: info.glyph,
          color: info.color,
          description: `grado ${entry.numeral}, ${info.label}`,
        });
      }
    }
    return result;
  });

  const colorOptions = $derived<
    { value: ColorMode; label: string; disabled?: boolean; title?: string }[]
  >([
    { value: 'interval', label: 'Intervalo' },
    {
      value: 'function',
      label: 'Función',
      disabled: key === null,
      title: key === null ? 'Con una tonalidad activa se puede colorear por función.' : undefined,
    },
  ]);

  const labelByMidi = $derived(
    free
      ? new Map(
          held.map((midi) => {
            const note = detected?.notes.find((candidate) => candidate.pitchClass === midi % 12);
            return [
              midi,
              spokenNoteWithOctave(note?.name ?? sharpName(midi % 12), midi, notation),
            ] as const;
          }),
        )
      : new Map([
          ...midiNotes.map(
            (note) => [note.midi, spokenNoteWithOctave(note.name, note.midi, notation)] as const,
          ),
          ...(chord.bass && bassKey !== null
            ? [[bassKey, spokenNoteWithOctave(chord.bass.name, bassKey, notation)] as const]
            : []),
        ]),
  );

  function spokenKey(midi: number): string {
    return labelByMidi.get(midi) ?? spokenNoteWithOctave(sharpName(midi % 12), midi, notation);
  }

  const headline = $derived(
    morph
      ? describeDiff(morph.diff, notation)
          .map((line) => line.replace(/^./, (c) => c.toUpperCase()))
          .join('. ') + '.'
      : '',
  );

  /** Corta la progresión si suena, antes de que otra acción tome el teclado. */
  function interrupt() {
    sequencer.stop();
  }

  function playStep(index: number) {
    const entry = realized[index];
    if (!entry) return;
    free = false;
    const voicing = smooth
      ? suggestVoicing(entry.chord, lastVoiced)
      : { inversion: 0, octaveShift: 0 };
    const root = entry.chord.notes[0];
    if (!root) return;
    lastChangeAt = Date.now();
    previous = {
      symbol: chordSymbol({ ...chord, bass: null }, notation),
      midis: midiNotes.map((note) => note.midi),
      rootPitchClass: chord.rootPitchClass,
    };
    rootName = root.name;
    quality = entry.chord.quality;
    bassRole = null;
    inversion = voicing.inversion;
    octaveShift = voicing.octaveShift;
    suggestion = null;
    morph = null;
    stepIndex = index;
    lastVoiced = voiceChord(entry.chord, voicing.inversion, voicing.octaveShift).map(
      (note) => note.midi,
    );
    audio.engine.playChord(midisOf(entry.chord, voicing.inversion, voicing.octaveShift), 'block');
  }

  function startPlayback(from = 0) {
    if (!progression || !key || realized.length === 0) return;
    stopCompare();
    lastVoiced = null;
    running = true;
    sequencer.start(
      realized.map((entry) => ({ beats: entry.beats })),
      { bpm: tempo, loop, from },
    );
  }

  function togglePlayback() {
    if (running) {
      interrupt();
      audio.engine.stop();
    } else {
      startPlayback();
    }
  }

  function changeKey(next: Key | null) {
    interrupt();
    audio.engine.stop();
    progressionNote = '';
    key = next;
  }

  function selectProgression(id: string) {
    const def = progressionById(id);
    if (!def) return;
    interrupt();
    audio.engine.stop();
    progressionId = id;
    tempo = def.tempo;
    if (!key || key.mode !== def.mode) {
      const tonic = key?.tonicPitchClass ?? (def.mode === 'major' ? 0 : 9);
      key = buildKey(tonic, def.mode);
      progressionNote = `${def.name} está escrita en modo ${def.mode === 'major' ? 'mayor' : 'menor'}: se toca en ${keyName(key, notation)}. Si cambias el modo de la tonalidad, suena con las notas de su relativa.`;
    } else {
      progressionNote = '';
    }
  }

  function transpose(semitones: number) {
    if (!key) return;
    const wasRunning = running;
    const from = stepIndex ?? 0;
    changeKey(buildKey(key.tonicPitchClass + semitones, key.mode));
    if (wasRunning) startPlayback(from);
  }

  function stopCompare() {
    clearTimeout(compareTimer);
    compareTimer = undefined;
    compared = null;
  }

  function play(target: Chord = chord, inv = shownInversion, shift = octaveShift) {
    audio.engine.playChord(midisOf(target, inv, shift), playMode);
  }

  function choose(next: {
    root?: number;
    /** Raíz con su ortografía, para los acordes que vienen de una tonalidad. */
    rootName?: string;
    quality?: ChordQuality;
    bass?: ChordRole | null;
  }) {
    interrupt();
    stopCompare();
    const wasFree = free;
    free = false;
    detected = null;
    const before = chord;
    const beforeNotes = midiNotes;
    const nextQuality = next.quality ?? quality;
    const nextRoot = next.root ?? rootPc;
    const nextName = next.rootName ?? spell(nextRoot, nextQuality);
    const nextBass = next.bass === undefined ? bassRole : next.bass;
    const after = make(nextName, nextQuality, nextBass);
    const changed =
      before.rootPitchClass !== after.rootPitchClass || before.quality !== after.quality;
    if (changed) {
      // Cambiar de acorde suele llevar varios clics (raíz y después calidad). El acorde de
      // partida es el de antes de esa tanda, no el intermedio: solo se renueva tras una pausa.
      const now = Date.now();
      if (previous === null || now - lastChangeAt > ORIGIN_PAUSE_MS) {
        previous = {
          symbol: chordSymbol({ ...before, bass: null }, notation),
          midis: beforeNotes.map((note) => note.midi),
          rootPitchClass: before.rootPitchClass,
        };
      }
      lastChangeAt = now;
    }
    let nextInversion = Math.min(inversion, maxInversion(after));
    let nextShift = 0;
    if (smooth && changed && previous) {
      const voicing = suggestVoicing(after, previous.midis);
      nextInversion = voicing.inversion;
      nextShift = voicing.octaveShift;
    }
    rootName = nextName;
    quality = nextQuality;
    // La nota del bajo que ya no existe en el acorde nuevo se descarta.
    bassRole = after.bass ? nextBass : null;
    inversion = nextInversion;
    octaveShift = nextShift;
    suggestion = null;
    morph =
      !wasFree && before.rootPitchClass === after.rootPitchClass && before.quality !== after.quality
        ? {
            id: (morph?.id ?? 0) + 1,
            diff: diffChords({ ...before, bass: null }, { ...after, bass: null }),
            fromNotes: beforeNotes,
            fromQuality: before.quality,
          }
        : null;
    play(after, nextInversion, nextShift);
  }

  /** Sin raíz: el piano queda libre y reconoce lo que se toca. */
  function enterFree() {
    interrupt();
    stopCompare();
    audio.engine.stop();
    free = true;
    detected = null;
    morph = null;
    suggestion = null;
  }

  /** Solo se reconoce al sumar notas: al ir soltando se conserva el último acorde para poder leerlo. */
  function recognize(update: () => void) {
    const before = held.length;
    update();
    if (free && held.length > before) detected = detectChord(held);
  }

  function onPressedChange(midis: number[]) {
    recognize(() => (localHeld = midis));
  }

  const freeText = $derived(
    held.length === 0
      ? ''
      : held.length === 1
        ? `Nota ${formatNote(sharpName((held[0] ?? 0) % 12), notation)}`
        : 'Estas notas no forman un acorde conocido.',
  );

  /** Dominio del acorde que se ve (los del Escenario y de Tocar se guardan como `chord:<símbolo>`). */
  const chordMastery = $derived(
    free && !detected
      ? null
      : mastery.view(chordItemId(chordSymbol({ ...chord, bass: null }, 'americana'))),
  );

  const nameText = $derived(free && !detected ? freeText : chordLongName(chord, notation));

  function chooseFromKey(entry: KeyChord) {
    const root = entry.chord.notes[0];
    if (root) choose({ rootName: root.name, quality: entry.chord.quality, bass: null });
  }

  function setInversion(value: number) {
    interrupt();
    stopCompare();
    inversion = value;
    octaveShift = 0;
    suggestion = null;
    morph = null;
    play(chord, Math.min(value, maxInv), 0);
  }

  function suggest() {
    if (!previous) return;
    interrupt();
    stopCompare();
    const voicing = suggestVoicing(chord, previous.midis);
    inversion = voicing.inversion;
    octaveShift = voicing.octaveShift;
    suggestion = {
      inversion: voicing.inversion,
      movement: voicing.movement,
      from: previous.symbol,
    };
    morph = null;
    play(chord, voicing.inversion, voicing.octaveShift);
  }

  function compare(other: ChordQuality) {
    interrupt();
    stopCompare();
    const target = make(spell(rootPc, other), other, null);
    const current = { ...chord, bass: null };
    compared = { quality: other, diff: diffChords(current, target) };
    play(current);
    compareTimer = setTimeout(() => play(target), 1600);
  }

  const STATUS_TEXT = {
    idle: 'El piano se descarga al tocar la primera nota.',
    loading: 'Descargando el piano. Mientras tanto suena un sintetizador.',
    ready: 'Piano listo. Ya funciona sin conexión.',
    fallback: 'No se pudo descargar el piano; suena el sintetizador. Se reintentará al tocar.',
  } as const;

  // Con los ajustes ya leídos se aplica el dispositivo MIDI guardado.
  $effect(() => {
    void settings.midiDeviceId;
    void settings.loaded;
    midi.resync();
  });

  const midiLine = $derived.by(() => {
    if (!midi.supported) {
      return 'MIDI: este navegador no lo permite (Safari no incluye Web MIDI). Usa Chrome o Edge para conectar un piano.';
    }
    if (midi.status === 'denied') return 'MIDI: el navegador no dio permiso para usarlo.';
    if (midi.status === 'error') return 'MIDI: no se pudo abrir en este navegador.';
    if (midi.active) return `MIDI: escuchando ${midi.listening.join(', ')}.`;
    return 'MIDI: conecta un teclado y se detectará solo.';
  });

  onMount(() => {
    warmUpAudio(audio.engine);
    void midi.autoConnect();
    if (!mastery.loaded) void mastery.load();
    const stopSound = bindMidiSound(midi.source, audio.engine, () => settings.midiSound);
    const stopFrames = midi.source.subscribe((frame) => {
      // Un MIDI que corta de golpe (se desenchufa) llega aquí como un fotograma vacío.
      recognize(() => (midiHeld = [...frame.notes]));
    });
    return () => {
      stopSound();
      stopFrames();
      clearTimeout(compareTimer);
      sequencer.stop();
      audio.engine.stop();
    };
  });
</script>

{#snippet keyHint()}
  <p class="text-xs text-muted" data-testid="key-hint">
    Con el teclado del ordenador: <kbd class="font-mono">A S D F G H J K L Ñ {'{'}</kbd> son las
    teclas blancas y <kbd class="font-mono">W E T Y U O P</kbd> las negras. Con el teclado de piano enfocado,
    usa las flechas y Enter.
  </p>
{/snippet}

<div
  class="grid gap-5 lg:grid-cols-[16rem_minmax(0,1fr)] xl:grid-cols-[16rem_minmax(0,1fr)_22rem] xl:gap-6"
  data-testid="explore-mode"
>
  <div class="controls grid gap-4 md:grid-cols-2 lg:flex lg:flex-col" data-testid="controls">
    <RootPicker
      legend="Raíz"
      name="raiz"
      {roots}
      value={free ? -1 : rootPc}
      columns="grid-cols-6 lg:grid-cols-4"
      freeLabel="Libre"
      from={previous?.rootPitchClass ?? null}
      onfree={enterFree}
      onchange={(pitchClass) => choose({ root: pitchClass })}
    />
    <SegmentedControl
      legend="Calidad"
      name="calidad"
      options={qualityOptions}
      value={free ? ('' as ChordQuality) : quality}
      columns="grid-cols-4 lg:grid-cols-3"
      onchange={(value) => choose({ quality: value })}
    />
    <div class="md:col-span-2 lg:col-span-1">
      <SegmentedControl
        legend="Bajo"
        name="bajo"
        options={bassOptions}
        columns={bassOptions.length > 3 ? 'grid-cols-2' : undefined}
        value={bassRole ?? 'none'}
        onchange={(value) => choose({ bass: value === 'none' ? null : (value as ChordRole) })}
      />
    </div>
  </div>

  <div class="flex min-w-0 flex-col gap-4">
    <div class="stage flex flex-col gap-1.5" data-testid="stage">
      <section
        aria-labelledby="acorde-actual"
        class="flex flex-col gap-1.5 rounded-2xl border border-line bg-surface px-4 py-2 shadow-card"
      >
        <div class="flex items-center gap-4">
          <h2
            id="acorde-actual"
            class="shrink-0 text-3xl leading-none font-bold tracking-tight"
            data-testid="chord-symbol"
          >
            {#if free && !detected}
              Libre
            {:else}
              <DualName
                primary={chordSymbol(chord, notation)}
                secondary={altNotation ? chordSymbol(chord, altNotation) : null}
              />
            {/if}
          </h2>
          <!-- Una sola línea por fila: el recuadro mide siempre lo mismo y el piano no se mueve. -->
          <div class="flex min-w-0 flex-1 flex-col gap-0.5">
            <div class="flex min-h-5 items-center gap-3 overflow-hidden">
              <p
                class="min-h-5 min-w-0 truncate text-sm text-muted"
                title={nameText}
                data-testid="chord-name"
              >
                {nameText}
              </p>
              {#if chordMastery}
                <span class="flex shrink-0 items-center" data-testid="chord-mastery">
                  <MasteryBadge view={chordMastery} compact />
                </span>
              {/if}
            </div>
            {#if free || analysis}
              <div class="flex min-h-5 items-center gap-2 overflow-hidden whitespace-nowrap">
                {#if free}
                  <span
                    class="rounded-full bg-accent-soft px-2 py-0.5 text-xs font-semibold text-accent"
                    data-testid="free-badge"
                  >
                    Piano libre
                  </span>
                {/if}
                {#if analysis}
                  <span class="flex items-center gap-1.5 text-sm" data-testid="chord-function">
                    <span class="font-bold">{analysis.numeral}</span>
                    <FunctionBadge tone={analysis.tone} />
                  </span>
                {/if}
              </div>
            {/if}
          </div>
          <button
            type="button"
            class="min-h-11 shrink-0 rounded-full bg-accent px-6 font-semibold text-on-accent hover:opacity-90 disabled:opacity-50"
            disabled={free && !detected}
            onclick={() => play()}
          >
            Reproducir
          </button>
        </div>
        <div class="flex flex-wrap items-center gap-x-4 gap-y-1">
          <SegmentedControl
            compact
            legend="Forma de tocar"
            shortLegend="Tocar"
            name="forma"
            options={playOptions}
            value={playMode}
            onchange={(value) => (playMode = value)}
          />
          <SegmentedControl
            compact
            legend="Colorear por"
            shortLegend="Color"
            name="color"
            options={colorOptions}
            value={byFunction ? 'function' : 'interval'}
            onchange={(value) => (colorMode = value)}
          />
        </div>
      </section>

      <Keyboard
        stickers={settings.keyStickers ? settings.notation : null}
        {highlights}
        {marks}
        showHint={false}
        heightClass="h-40 md:h-36 [@media(min-height:780px)]:md:h-44 min-[1500px]:[@media(min-height:860px)]:md:h-52"
        morphId={morph?.id ?? 0}
        labelFor={spokenKey}
        onnoteon={(midi) => audio.engine.noteOn(midi)}
        onnoteoff={(midi) => audio.engine.noteOff(midi)}
        fixedCenter={free ? FREE_CENTER : undefined}
        externalPressed={midiHeld}
        followPlayed={free}
        onpressedchange={onPressedChange}
      />

      {#if free}
        {@render keyHint()}
      {/if}

      {#if byFunction}
        <ul
          class="flex flex-wrap gap-x-4 gap-y-1 text-xs"
          aria-label="Leyenda de funciones"
          data-testid="function-legend"
        >
          {#each Object.keys(TONE_INFO) as name (name)}
            <li><FunctionBadge tone={name as keyof typeof TONE_INFO} /></li>
          {/each}
          <li class="text-muted">
            Arriba de cada tecla de la escala va el número romano de su acorde.
          </li>
        </ul>
      {/if}

      <p class="min-h-5 text-sm font-medium" role="status" data-testid="morph-text">
        {headline}
      </p>
    </div>

    <section
      aria-labelledby="tonalidad-titulo"
      class="flex flex-col gap-4 rounded-2xl border border-line bg-surface p-4 shadow-card"
      data-testid="key-section"
    >
      <h2 id="tonalidad-titulo" class="sr-only">Tonalidad</h2>
      <KeyPanel
        value={key}
        {notation}
        {sevenths}
        onchange={changeKey}
        onsevenths={(value) => (sevenths = value)}
      />
      {#if key}
        <KeyStrip
          chords={strip}
          {notation}
          {altNotation}
          active={{ ...chord, bass: null }}
          playing={running}
          onselect={chooseFromKey}
        />
      {:else}
        <p class="text-sm text-muted">
          Elige una tonalidad para ver sus siete acordes con su número romano y su función.
        </p>
      {/if}
    </section>

    {#if free}
      <p
        class="rounded-2xl border border-line bg-surface p-4 text-sm text-muted shadow-card"
        data-testid="free-hint"
      >
        <span class="font-semibold text-fg">Piano libre.</span> Toca varias notas a la vez con el ratón,
        el táctil o el teclado del ordenador y arriba aparece el acorde que formas, con el papel de cada
        nota. Elige una raíz para volver a las inversiones y a la conducción de voces.
      </p>
    {:else if midiNotes[0]}
      <InversionControl
        {chord}
        {notation}
        inversion={shownInversion}
        max={maxInv}
        bass={midiNotes[0]}
        {raised}
        canSuggest={previous !== null}
        from={previous?.symbol ?? null}
        {suggestion}
        {smooth}
        onchange={setInversion}
        onsuggest={suggest}
        onsmooth={(value) => (smooth = value)}
      />
    {/if}

    <section class="rounded-2xl border border-line bg-surface p-4 shadow-card">
      <ProgressionPanel
        open={progressionOpen}
        selected={progression}
        keySelected={key}
        chords={realized}
        {notation}
        {altNotation}
        {tempo}
        {loop}
        {running}
        current={stepIndex}
        {smooth}
        note={progressionNote}
        ontoggle={() => (progressionOpen = !progressionOpen)}
        onselect={selectProgression}
        ontempo={(bpm) => {
          tempo = bpm;
          sequencer.setBpm(bpm);
        }}
        onloop={(value) => {
          loop = value;
          sequencer.setLoop(value);
        }}
        onplay={togglePlayback}
        ontranspose={transpose}
      />
    </section>

    <div class="flex flex-col gap-1 text-xs text-muted">
      <p role="status" data-testid="audio-status">{STATUS_TEXT[audio.status]}</p>
      <p role="status" data-testid="midi-line">{midiLine}</p>
      {#if midi.supported}
        <div class="max-w-md">
          <ToggleRow
            label="Sonar las notas MIDI"
            description="Apagado: tu piano digital ya suena solo. Enciéndelo si tu teclado no tiene altavoces."
            checked={settings.midiSound}
            onchange={(value) => settings.setMidiSound(value)}
          />
        </div>
      {/if}
      {#if !free}
        {@render keyHint()}
      {/if}
    </div>
  </div>

  <div
    class="flex flex-col gap-4 lg:col-span-2 lg:grid lg:grid-cols-3 lg:items-start xl:col-span-1 xl:flex xl:flex-col"
    data-testid="info-panels"
  >
    <InfoCard title="Estructura" testid="panel-structure">
      <StructurePanel {chord} {notation} {altNotation} diff={morph?.diff ?? null} />
    </InfoCard>
    <InfoCard title="Sensación" testid="panel-feeling">
      <FeelingPanel {chord} {notation} {compared} oncompare={compare} />
    </InfoCard>
    <InfoCard title="Función" testid="panel-function">
      <FunctionPanel
        {chord}
        keySelected={key}
        {notation}
        {altNotation}
        onchoosekey={changeKey}
        onchoosechord={chooseFromKey}
      />
    </InfoCard>
  </div>
</div>

<style>
  /* Con pantalla ancha y alta, controles y piano se quedan a la vista al leer los paneles. */
  @media (min-width: 1024px) and (min-height: 560px) {
    .controls {
      position: sticky;
      top: 1rem;
      align-self: start;
    }
  }

  @media (min-width: 1024px) and (min-height: 560px) {
    .stage {
      position: sticky;
      top: 0;
      z-index: 10;
      margin-inline: -0.5rem;
      padding: 0.5rem 0.5rem 0.25rem;
      background: var(--pl-bg);
    }

    /* El contenido que pasa por debajo se desvanece en lugar de cortarse en seco. */
    .stage::after {
      content: '';
      position: absolute;
      inset-inline: 0;
      top: 100%;
      height: 1rem;
      background: linear-gradient(var(--pl-bg), transparent);
      pointer-events: none;
    }
  }
</style>
