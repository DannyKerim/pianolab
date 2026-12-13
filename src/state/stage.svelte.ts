import { resolveBandStyle } from '../content/band-styles';
import {
  DEFAULT_HAND_OCTAVES,
  DEFAULT_PASS_RAMP,
  FLUID_MODE,
  FollowAligner,
  WaitAligner,
  clampWindow,
  harmonyOptions,
  masteryAnswers,
  modeOf,
  nextPassPercent,
  pairHands,
  passAccuracy,
  passBpm,
  partTarget,
  scoreSession,
  validatePart,
  setHandOctave,
  voiceHand,
  handVerdicts as liveHandVerdicts,
  NO_FIGURE_SPANS,
  NoteAccumulator,
  figureSpans,
  noteTargets,
  withoutMelody,
  type AlignedAttempt,
  type ChordTarget,
  type ExpectedChord,
  type Hand,
  type HandOctaves,
  type HandPlan,
  type ModePreset,
  type PassRamp,
  type RampMode,
  type PracticeMode,
  type PracticePart,
  type SessionMetrics,
  type ValidationOptions,
  type VerdictStatus,
  type Verdict,
} from '../core/practice';
import {
  analyzeSong,
  eventAtBeat,
  eventIndexIn,
  barAtBeat,
  loopOfBars,
  loopOfSection,
  parseSong,
  percentToDb,
  planBand,
  realizeFigure,
  resolveKey,
  transposeSong,
  transposeSource,
  type BandEvent,
  type BeatRange,
  type ChordEvent,
  type Song,
} from '../core/song';
import { bassMidi, chordSymbol, voiceLead, type Chord, type KeyChord } from '../core/theory';
import type { AudioOut } from '../engines/audio-out';
import { SongTransport, type BeatInfo, type TimerApi } from '../engines/band';
import type { ChordFrame, InputHub } from '../engines/input';
import { bindMidiSound, type NoteEventSource } from './midi-sound';
import type { StoredSong } from '../data/songs-repo';
import type { AttemptRecord, PracticeRepo, PracticeSessionRecord } from '../data/practice-repo';
import type { StagePracticePrefs } from '../data/types';

/** idle: parado; countin: pulsos de entrada; playing: suena la canción; done: terminó sin bucle. */
export type StagePhase = 'idle' | 'countin' | 'playing' | 'done';
export type LoopMode = 'off' | 'section' | 'bars';

/** Cuánto dura como mucho la atenuación al empezar un acorde, en ms (apartado 5.5). */
const STAGE_DUCK_MS = 600;
export const MIN_STAGE_BPM = 40;
export const MAX_STAGE_BPM = 220;
export const RAMP_PERCENTS = [50, 60, 70, 80, 90] as const;

/** Lo que el Escenario lee de los ajustes (`SettingsState` lo cumple). */
export interface StageSettings {
  stageBand: boolean;
  stageMetronome: boolean;
  bandStyleId: string;
  countInBars: number;
  trackVolumes: Record<'bass' | 'drums' | 'pad' | 'click', number>;
}

export interface StageDeps {
  hub: InputHub;
  audio: AudioOut;
  settings: () => StageSettings;
  /** Tolerancias de validación vigentes; se lee en cada evaluación. */
  options: () => ValidationOptions;
  /** Si se baja el sonido de la app al empezar cada acorde (micrófono sin auriculares, 5.5). */
  duck?: () => boolean;
  timers?: TimerApi;
  /** Dispositivo MIDI, para hacer sonar sus notas si el usuario lo pide. */
  midi?: { source: NoteEventSource; sound: () => boolean };
  /** Reloj de las entradas (ADR 0008). Por defecto `performance.now()`. */
  now?: () => number;
  /** Suma el tiempo de cada sesión terminada al objetivo del día (Fase 7, ADR 0032). */
  progress?: { addSession(startedAt: number, durationMs: number): Promise<void> };
  /** Guarda las preferencias de práctica cuando cambian. */
  savePractice?: (prefs: PracticePrefs) => void;
  /** Dónde se guardan las sesiones y sus intentos (ADR 0028). */
  sessions?: Pick<PracticeRepo, 'begin' | 'finish' | 'previous'>;
  /** Repetición espaciada: un acierto o un fallo por acorde de la sesión. */
  mastery?: { answer(id: string, kind: 'chord', correct: boolean): Promise<void> };
  /** Reloj de pared para fechar las sesiones. Por defecto `Date.now`. */
  wallClock?: () => number;
  makeId?: () => string;
}

/** Preferencias de práctica del Escenario que se guardan en los ajustes. */
export type PracticePrefs = StagePracticePrefs;

/** Una pasada completa de la sesión. */
export interface PassResult {
  /** Vuelta del bucle (0 sin bucle). */
  loop: number;
  /** Precisión de la pasada, con los parciales a mitad. */
  accuracy: number;
  /** Porcentaje del tempo al que sonó. */
  percent: number;
  /** Porcentaje de la pasada siguiente. */
  next: number;
}

/** Un intento de la sesión: un acorde de la canción en una vuelta, con su compás y su símbolo. */
export interface StageAttempt extends AlignedAttempt {
  /** Compás del acorde (0 es el primero). */
  bar: number;
  /** Símbolo americano del acorde que se pedía. */
  symbol: string;
}

/** Objetivo de cada acorde con las voces conducidas y el bajo escrito, o null en los silencios. */
export function buildTargets(song: Song): (ChordTarget | null)[] {
  const playable = song.events.flatMap((event) => (event.chord ? [event.chord] : []));
  const voicings = voiceLead(playable);
  let next = 0;
  return song.events.map((event) => {
    if (!event.chord) return null;
    const voicing = voicings[next++];
    const notes = voicing?.notes.map((note) => note.midi) ?? [];
    const bass = notes.length > 0 ? bassMidi(event.chord, Math.min(...notes)) : null;
    return {
      chord: event.chord,
      inversion: voicing?.inversion ?? 0,
      midi: bass === null ? notes : [bass, ...notes],
    };
  });
}

/**
 * Estado del Escenario: la canción abierta (con su transposición), la reproducción contra el
 * reloj del audio (ADR 0013), el acorde actual y el siguiente, y el veredicto en vivo con
 * cualquier entrada. Es una clase aparte del componente para probarla con audio y entradas simuladas.
 */
export class StageState {
  // Canción
  source = $state('');
  songId = $state<string | null>(null);
  title = $state('');
  /** Semitonos que se transporta la vista respecto al texto guardado. */
  semitones = $state(0);
  parsed = $derived.by(() => parseSong(this.source));
  base = $derived(this.parsed.song);
  song = $derived.by(() => transposeSong(this.base, this.semitones));
  resolved = $derived(resolveKey(this.song));
  /** La tonalidad del texto guardado, antes de transportar. */
  baseKey = $derived(resolveKey(this.base));
  /** Grado, número romano y función de cada acorde en la tonalidad. */
  analysis = $derived.by<(KeyChord | null)[]>(() =>
    this.resolved ? analyzeSong(this.song, this.resolved.key) : this.song.events.map(() => null),
  );
  targets = $derived.by(() => buildTargets(this.song));
  /** Lo que se pide según la práctica por manos: el acorde entero, solo el acorde o solo el bajo. */
  partTargets = $derived.by(() =>
    this.targets.map((target) => (target ? partTarget(target, this.part) : null)),
  );

  // Manos: con dos manos, cada mano toca el acorde en su octava (`handOctaves`)
  twoHands = $state(false);
  handOctaves = $state<HandOctaves>({ ...DEFAULT_HAND_OCTAVES });
  /**
   * Los acordes de cada mano con su ritmo: los que define la canción o, si no separa las manos,
   * los de `events` para las dos.
   */
  handEvents = $derived.by<Record<Hand, ChordEvent[]>>(() => ({
    right: this.song.hands?.right ?? this.song.events,
    left: this.song.hands?.left ?? this.song.events,
  }));
  /**
   * Lo que se pide a cada mano en cada uno de sus acordes, colocado en su octava. Las notas
   * sueltas (ADR 0029) se piden tal como están escritas y no mueven la conducción de voces.
   */
  handTargets = $derived.by<Record<Hand, (ChordTarget | null)[]>>(() => {
    const place = (hand: Hand): (ChordTarget | null)[] => {
      const events = this.handEvents[hand];
      const voiced = voiceHand(
        events.map((event) => (event.figure?.kind === 'notes' ? null : event.chord)),
        hand,
        this.handOctaves[hand],
      );
      return events.map((event, index) =>
        event.figure?.kind === 'notes' && event.chord
          ? { chord: event.chord, midi: event.figure.notes.map((note) => note.midi) }
          : (voiced[index] ?? null),
      );
    };
    return { right: place('right'), left: place('left') };
  });
  /** Objetivos de notas sueltas: no son acordes, así que no se le piden al micrófono. */
  #noteTargets = $derived(noteTargets(this.handEvents, this.handTargets));
  /**
   * Lo que suena de cada mano, golpe a golpe, con sus figuras: arpegios, patrones y notas sueltas.
   * Lo usa la vista previa para tocarlas en su sitio.
   */
  handSteps = $derived.by<Record<Hand, { beat: number; beats: number; midis: number[] }[]>>(() => {
    const steps = (hand: Hand) =>
      this.handEvents[hand].flatMap((event, index) => {
        const target = this.handTargets[hand][index];
        if (!target) return [];
        const bassPc = event.chord?.bass?.pitchClass ?? event.chord?.rootPitchClass;
        return realizeFigure(
          event.figure,
          target.midi ?? [],
          event.beats,
          this.song.time,
          bassPc,
        ).map((step) => ({
          beat: event.startBeat + step.offset,
          beats: step.beats,
          midis: step.midis,
        }));
      });
    return { right: steps('right'), left: steps('left') };
  });
  /**
   * A dos manos, los acordes de la canción en cuyo tramo alguna mano toca una figura: allí las
   * notas se acumulan desde que empieza el acorde, porque un arpegio no suena entero a la vez.
   * Las notas sueltas de esas figuras (una melodía) valen aunque no sean del acorde.
   */
  #figureSpans = $derived<ReadonlyMap<number, ReadonlySet<number>>>(
    this.twoHands ? figureSpans(this.song.events, this.handEvents) : NO_FIGURE_SPANS,
  );
  /** Acorde de cada mano que suena ahora (cambia entre pulsos), o null mientras no suena. */
  rightIndex = $state<number | null>(null);
  leftIndex = $state<number | null>(null);

  // Práctica
  tempo = $state(100);
  /** Rampa de tempo: ninguna, continua (sube dentro de la pasada) o por pasadas (#60). */
  rampMode = $state<RampMode>('off');
  /** Tempo de partida de la rampa, en porcentaje del tempo. */
  rampPercent = $state(70);
  /** Compases que tarda la rampa en llegar al tempo. */
  rampBars = $state(8);
  /** Rampa por pasadas: porcentaje de partida, paso y umbral de precisión. */
  passRamp = $state<PassRamp>({ ...DEFAULT_PASS_RAMP });
  /** Porcentaje del tempo de la pasada que suena o de la siguiente. */
  passPercent = $state(DEFAULT_PASS_RAMP.start);
  /** Pasadas completas, con su precisión, el porcentaje al que sonaron y el de la siguiente. */
  passes = $state<PassResult[]>([]);
  /** La última sesión terminada, ya puntuada (para el resumen). */
  session = $state<PracticeSessionRecord | null>(null);
  /** La sesión anterior de la misma canción, para comparar. */
  previousSession = $state<PracticeSessionRecord | null>(null);
  startBar = $state(0);
  loopMode = $state<LoopMode>('off');
  loopSection = $state(0);
  loopFromBar = $state(0);
  loopToBar = $state(0);
  loop = $derived.by<BeatRange | null>(() => {
    if (this.loopMode === 'section') return loopOfSection(this.song, this.loopSection);
    if (this.loopMode === 'bars') return loopOfBars(this.song, this.loopFromBar, this.loopToBar);
    return null;
  });

  // En marcha
  phase = $state<StagePhase>('idle');
  countBeat = $state<number | null>(null);
  beat = $state<number | null>(null);
  loops = $state(0);
  currentIndex = $state<number | null>(null);
  /** Vista previa en marcha: la app toca los acordes además de la banda, para oír y ver cómo irá. */
  previewing = $state(false);
  /** Acorde que se pulsó con todo parado: se ve en el piano y se oyó. */
  selectedIndex = $state<number | null>(null);
  /** Cambia con cada pulso, para reiniciar animaciones. */
  beatSerial = $state(0);
  notes = $state<number[]>([]);
  /**
   * Lo que cuenta para el acorde que suena: las notas que suenan o, si alguna mano toca una
   * figura en su tramo, todas las que se han tocado desde que empezó.
   */
  heard = $state<number[]>([]);
  latencyMs = $state<number | null>(null);

  // Práctica guiada (Fase 6)
  /** Modo de validación: ejes de avance y de notas, y ventana de aceptación (ADR 0026). */
  mode = $state<PracticeMode>({ ...FLUID_MODE });
  /** Qué se valida: ambas manos, solo el acorde o solo el bajo (#57). */
  part = $state<PracticePart>('both');
  /** Intentos de la sesión en marcha (o de la última), en el orden en que se cerraron. */
  attempts = $state<StageAttempt[]>([]);
  /** Resultado provisional del acorde que suena, para el marcador en vivo. */
  live = $state<AlignedAttempt | null>(null);
  /** Modo estricto: la canción espera porque el acorde aún no se ha tocado bien. */
  waiting = $state(false);
  /** La sesión puntúa (no es una vista previa). */
  scoring = $state(false);
  /** Métricas y puntuación de los intentos ya cerrados (ADR 0027). */
  metrics = $derived<SessionMetrics>(scoreSession(this.attempts, this.mode));
  /** Último intento cerrado, para el indicador de puntualidad. */
  lastAttempt = $derived<StageAttempt | null>(this.attempts.at(-1) ?? null);
  /**
   * Marca de cada acorde del carril: la de su último intento o, en el que suena, la provisional
   * en cuanto se toca algo.
   */
  marks = $derived.by<Record<number, VerdictStatus>>(() => {
    const marks: Record<number, VerdictStatus> = {};
    for (const attempt of this.attempts) marks[attempt.index] = attempt.status;
    const live = this.live;
    if (live && live.status !== 'empty') marks[live.index] = live.status;
    return marks;
  });

  readonly #deps: StageDeps;
  readonly #now: () => number;
  #aligner: FollowAligner | WaitAligner | null = null;
  #seq = 0;
  #liveSeq: number | null = null;
  #lastSongBeat: number | null = null;
  #lastLoops = 0;
  /** Acordes abiertos y cerrados de cada vuelta, para saber cuándo termina una pasada. */
  #opened: Record<number, number> = {};
  #closed: Record<number, number> = {};
  #passDone: number[] = [];
  #record0: PracticeSessionRecord | null = null;
  #saving: Promise<void> = Promise.resolve();
  readonly #transport: SongTransport;
  #duckTimer: ReturnType<typeof setTimeout> | null = null;
  #off: (() => void)[] = [];
  /** Notas acumuladas del acorde con figura que suena y el instante de su primer ataque. */
  readonly #accum = new NoteAccumulator();
  /** Hasta qué pulso ha tocado ya la vista previa las figuras de cada mano. */
  #previewedTo: number | null = null;

  constructor(deps: StageDeps) {
    this.#deps = deps;
    this.#now = deps.now ?? (() => performance.now());
    this.#transport = new SongTransport(
      deps.audio,
      {
        onbeat: (info) => this.#onBeat(info),
        onpump: () => {
          this.#followHands();
          this.#tick();
        },
        onstop: (reason) => this.#onStop(reason),
      },
      deps.timers,
    );
    this.notes = [...deps.hub.notes];
    this.#off.push(deps.hub.subscribe((frame) => this.#onFrame(frame)));
    if (deps.midi) this.#off.push(bindMidiSound(deps.midi.source, deps.audio, deps.midi.sound));
    this.applyVolumes();
  }

  // ---------- Derivados ----------

  /**
   * Tolerancias con que se juzga lo tocado: las del rigor armónico del modo. A dos manos se puede
   * repetir nota, porque cada mano toca el acorde entero.
   */
  get options(): ValidationOptions {
    const options = harmonyOptions(this.mode.harmony, this.#deps.options());
    return this.twoHands ? { ...options, duplicates: 'allow' } : options;
  }

  get running(): boolean {
    return this.phase === 'countin' || this.phase === 'playing';
  }

  get hasSong(): boolean {
    return this.song.events.length > 0;
  }

  /** Acorde que suena ahora, o null en la cuenta previa y al parar. */
  get currentEvent() {
    return this.currentIndex === null ? null : (this.song.events[this.currentIndex] ?? null);
  }

  /** Posición del acorde que viene después del actual (con el bucle, el del inicio al llegar al final). */
  nextIndex = $derived.by<number | null>(() => {
    const events = this.song.events;
    if (events.length === 0) return null;
    if (this.currentIndex === null) {
      return this.phase === 'idle' || this.phase === 'done' ? null : this.#indexAtBar(this.#from());
    }
    const current = events[this.currentIndex];
    if (!current) return null;
    const end = current.startBeat + current.beats;
    const loop = this.loop;
    if (loop && end >= loop.to - 1e-9) return eventAtBeat(this.song, loop.from);
    const next = this.currentIndex + 1;
    return next < events.length ? next : null;
  });

  /** Pulsos que faltan para el siguiente acorde, o null si no se sabe. */
  beatsToNext = $derived.by<number | null>(() => {
    if (this.phase === 'countin') {
      const total = this.#countInBeats();
      return this.countBeat === null ? null : total - this.countBeat + 1;
    }
    const current = this.currentEvent;
    if (!current || this.beat === null) return null;
    return current.startBeat + current.beats - this.beat;
  });

  /** El siguiente acorde está a un pulso o menos: el teclado lo ilumina con suavidad. */
  anticipating = $derived(this.running && this.beatsToNext !== null && this.beatsToNext <= 1);

  /** Lo que se pide ahora: el acorde actual o, antes de empezar, el primero de la canción. */
  target = $derived.by<ChordTarget | null>(() => {
    if (this.currentIndex !== null) return this.partTargets[this.currentIndex] ?? null;
    const first = this.selectedIndex ?? this.#indexAtBar(this.startBar);
    return this.phase === 'idle' || this.phase === 'done'
      ? (this.partTargets[first] ?? null)
      : null;
  });

  nextTarget = $derived.by<ChordTarget | null>(() =>
    this.nextIndex === null ? null : (this.partTargets[this.nextIndex] ?? null),
  );

  /** Veredicto en vivo del acorde que suena o, parado, del que se pulsó en el carril. */
  verdict = $derived.by<Verdict | null>(() => {
    if (this.phase === 'playing' && this.currentIndex !== null) {
      const target = this.targets[this.currentIndex];
      return target ? validatePart(target, this.notes, this.part, this.options) : null;
    }
    const selected = this.selectedIndex === null ? null : this.targets[this.selectedIndex];
    if (!this.running && selected) {
      return validatePart(selected, this.notes, this.part, this.options);
    }
    return null;
  });

  /** Lo que toca cada mano ahora (o en el acorde elegido o el primero, antes de empezar), o null a una mano. */
  handPlan = $derived.by<HandPlan | null>(() => {
    if (!this.twoHands) return null;
    if (this.rightIndex !== null || this.leftIndex !== null) {
      return this.#pair(this.rightIndex, this.leftIndex);
    }
    if (this.phase !== 'idle' && this.phase !== 'done') return null;
    const index = this.selectedIndex ?? this.#indexAtBar(this.startBar);
    const beat = this.song.events[index]?.startBeat ?? 0;
    return this.#pair(
      eventIndexIn(this.handEvents.right, beat),
      eventIndexIn(this.handEvents.left, beat),
    );
  });

  /** Lo que tocará cada mano a continuación, solo de la que ya está a un pulso o menos de cambiar. */
  nextHandPlan = $derived.by<HandPlan | null>(() => {
    if (!this.twoHands || !this.running) return null;
    const next = (hand: Hand) => {
      const found = this.#nextHandEvent(hand);
      return found && found.startsIn <= 1 ? found.index : null;
    };
    const right = next('right');
    const left = next('left');
    return right === null && left === null ? null : this.#pair(right, left);
  });

  /** Veredicto en vivo de cada mano, o null si no es a dos manos o no hay un acorde pedido. */
  handVerdicts = $derived.by<Record<Hand, Verdict> | null>(() => {
    if (!this.handPlan) return null;
    const playing = this.phase === 'playing' && this.currentIndex !== null;
    if (!playing && (this.running || this.selectedIndex === null)) return null;
    return liveHandVerdicts(this.handPlan, playing ? this.heard : this.notes, this.options);
  });

  /** Acordes que se esperan ahora, para el micrófono: el actual y, en el último pulso, el siguiente. */
  expected = $derived.by<Chord[] | null>(() => {
    if (this.phase !== 'playing') return null;
    const chords: Chord[] = [];
    if (this.twoHands) {
      for (const plan of [this.handPlan, this.nextHandPlan]) {
        for (const hand of ['right', 'left'] as const) {
          const target = plan?.[hand];
          const chord = target && !this.#noteTargets.has(target) ? target.chord : null;
          if (
            chord &&
            !chords.some(
              (known) => chordSymbol(known, 'americana') === chordSymbol(chord, 'americana'),
            )
          )
            chords.push(chord);
        }
      }
      return chords.length > 0 ? chords : null;
    }
    // Al micrófono se le pide el acorde de la canción, también al practicar una sola parte.
    const current = this.currentIndex === null ? null : this.song.events[this.currentIndex]?.chord;
    const next = this.nextIndex === null ? null : this.song.events[this.nextIndex]?.chord;
    if (current) chords.push(current);
    if (this.anticipating && next) chords.push(next);
    return chords.length > 0 ? chords : null;
  });

  /** Un resumen de problemas de lectura del texto, para avisar en la pantalla. */
  get issues() {
    return this.parsed.errors;
  }

  // ---------- Canción ----------

  /** Abre una canción: para la reproducción y empieza con su tempo, sin transposición ni bucle. */
  load(source: string, id: string | null = null): void {
    this.stop();
    this.source = source;
    this.songId = id;
    this.semitones = 0;
    this.loopMode = 'off';
    this.startBar = 0;
    this.loopSection = 0;
    this.loopFromBar = 0;
    this.loopToBar = Math.max(0, this.base.bars.length - 1);
    this.tempo = this.base.tempo;
    this.title = this.base.title;
    this.attempts = [];
    this.live = null;
    this.passPercent = this.passRamp.start;
    this.passes = [];
    this.currentIndex = null;
    this.rightIndex = null;
    this.leftIndex = null;
    this.selectedIndex = null;
    this.beat = null;
    this.phase = 'idle';
  }

  loadStored(song: StoredSong): void {
    this.load(song.source, song.id);
  }

  /** Cierra la canción (se borró de la biblioteca). */
  clear(): void {
    this.load('', null);
  }

  setSemitones(semitones: number): void {
    this.stop();
    const wrapped = ((Math.trunc(semitones) % 12) + 12) % 12;
    this.semitones = wrapped > 6 ? wrapped - 12 : wrapped;
  }

  /** El texto de la canción con los acordes de la vista transportada, listo para guardar. */
  transposedSource(): string {
    return transposeSource(this.source, this.semitones, this.base);
  }

  // ---------- Controles ----------

  setTempo(bpm: number): void {
    this.tempo = Math.min(MAX_STAGE_BPM, Math.max(MIN_STAGE_BPM, Math.round(bpm)));
    this.#transport.setBpm(this.#playBpm());
  }

  /** Tempo al que suena (o sonará) la pasada: el elegido o, con la rampa por pasadas, su porcentaje. */
  #playBpm(): number {
    return this.rampMode === 'passes' ? passBpm(this.tempo, this.passPercent) : this.tempo;
  }

  get playBpm(): number {
    return this.#playBpm();
  }

  setRampMode(mode: RampMode): void {
    if (this.running) return;
    this.rampMode = mode;
    this.resetPassRamp();
    this.#savePractice();
  }

  /** Cambia el porcentaje de partida, el paso o el umbral; la rampa vuelve a empezar. */
  setPassRamp(patch: Partial<PassRamp>): void {
    if (this.running) return;
    this.passRamp = { ...this.passRamp, ...patch };
    this.resetPassRamp();
    this.#savePractice();
  }

  /** La rampa por pasadas vuelve al porcentaje de partida. */
  resetPassRamp(): void {
    if (this.running) return;
    this.passPercent = this.passRamp.start;
    this.passes = [];
  }

  setTwoHands(on: boolean): void {
    if (this.running) return;
    this.twoHands = on;
    // A dos manos cada mano toca el acorde entero: se valida todo.
    if (on && this.part !== 'both') {
      this.part = 'both';
      this.#savePractice();
    }
  }

  /** Qué se valida. Solo bajo y solo acorde son a una mano. */
  setPart(part: PracticePart): void {
    if (this.running) return;
    this.#setPart(part);
    this.#savePractice();
  }

  #setPart(part: PracticePart): void {
    this.part = part;
    if (part !== 'both') this.twoHands = false;
  }

  /** Cambia el modo de validación. No se cambia a mitad de una sesión. */
  setMode(preset: ModePreset, custom: Partial<PracticeMode> = {}): void {
    if (this.running) return;
    this.mode = modeOf(preset, { ...this.mode, ...custom });
    this.#savePractice();
  }

  /** Ventana de aceptación del modo fluido, en ms a cada lado del inicio del acorde. */
  setWindow(ms: number): void {
    if (this.running) return;
    this.mode = { ...this.mode, windowMs: clampWindow(ms) };
    this.#savePractice();
  }

  /** Aplica las preferencias guardadas (al leer los ajustes). */
  applyPractice(prefs: Partial<PracticePrefs>): void {
    if (this.running) return;
    if (prefs.mode) this.mode = modeOf(prefs.mode.preset, prefs.mode);
    if (prefs.part) this.#setPart(prefs.part);
    if (prefs.rampMode) this.rampMode = prefs.rampMode;
    if (prefs.passRamp) this.passRamp = { ...DEFAULT_PASS_RAMP, ...prefs.passRamp };
    this.passPercent = this.passRamp.start;
  }

  practicePrefs(): PracticePrefs {
    return {
      mode: { ...this.mode },
      part: this.part,
      rampMode: this.rampMode,
      passRamp: { ...this.passRamp },
    };
  }

  /**
   * Modo estricto con el micrófono: da por bueno el acorde que se espera cuando el detector no lo
   * reconoce. Cuenta como parcial y queda marcado (ADR 0026).
   */
  forcePass(): void {
    const aligner = this.#aligner;
    if (!(aligner instanceof WaitAligner) || !aligner.waiting) return;
    const attempt = aligner.force(this.#now());
    if (attempt) this.#record([attempt]);
    this.#release();
  }

  /** Octava en que se toca una mano; la izquierda se mantiene por debajo de la derecha. */
  setHandOctave(hand: Hand, octave: number): void {
    this.handOctaves = setHandOctave(this.handOctaves, hand, octave);
  }

  setStartBar(bar: number): void {
    if (this.running) return;
    this.startBar = Math.min(Math.max(0, Math.trunc(bar)), Math.max(0, this.song.bars.length - 1));
  }

  setLoopMode(mode: LoopMode): void {
    this.loopMode = mode;
    if (mode === 'bars' && this.loopToBar < this.loopFromBar) this.loopToBar = this.loopFromBar;
    this.#transport.setLoop(this.loop);
  }

  setLoopSection(section: number): void {
    this.loopSection = Math.max(0, Math.min(section, this.song.sections.length - 1));
    this.#transport.setLoop(this.loop);
  }

  setLoopBars(from: number, to: number): void {
    const last = Math.max(0, this.song.bars.length - 1);
    this.loopFromBar = Math.min(last, Math.max(0, Math.trunc(from)));
    this.loopToBar = Math.min(last, Math.max(this.loopFromBar, Math.trunc(to)));
    this.#transport.setLoop(this.loop);
  }

  /** Vuelve a aplicar a la reproducción lo que cambió en los ajustes: banda, metrónomo y volúmenes. */
  applyBand(): void {
    const settings = this.#deps.settings();
    this.#transport.setBand(settings.stageBand ? this.bandEvents() : null);
    // Con la canción abierta, baja ya los instrumentos del estilo para que estén listos al empezar.
    if (this.hasSong && settings.stageBand)
      this.#deps.audio.setBandSound(this.bandStyle().style.sound);
    this.#transport.setMetronome(settings.stageMetronome);
  }

  applyVolumes(): void {
    const volumes = this.#deps.settings().trackVolumes;
    for (const track of ['bass', 'drums', 'pad', 'click'] as const) {
      this.#deps.audio.setTrackVolume(track, percentToDb(volumes[track]));
    }
  }

  /** El estilo que suena con esta canción y el ajuste elegido, y de dónde sale. */
  bandStyle() {
    return resolveBandStyle(this.#deps.settings().bandStyleId, this.song);
  }

  bandEvents(): BandEvent[] {
    return planBand(this.song, this.bandStyle().style);
  }

  /**
   * Vista previa: la canción suena con la configuración elegida (tempo, rampa, bucle, banda,
   * metrónomo y manos) y la app toca también los acordes en el piano. Sirve para oír y ver cómo irá.
   */
  async startPreview(): Promise<void> {
    await this.start(true);
  }

  /** Con todo parado, pulsar un acorde lo muestra en el piano y lo hace sonar. */
  selectChord(index: number): void {
    if (this.running) return;
    const target = this.targets[index];
    if (!target) return;
    this.selectedIndex = index;
    this.#deps.audio.stop();
    this.#deps.audio.playChord([...this.#soundOf(index)], 'block');
  }

  /** Empieza: cuenta previa, metrónomo y banda según los ajustes, desde el compás de inicio o el bucle. */
  async start(preview = false): Promise<void> {
    if (this.running || !this.hasSong) return;
    await this.#deps.audio.prepare();
    // Dentro del gesto del usuario: desbloquea el AudioContext y baja los samples del piano.
    void this.#deps.audio.load();
    const settings = this.#deps.settings();
    const song = this.song;
    const loop = this.loop;
    const from = loop ? loop.from : (song.bars[this.startBar]?.startBeat ?? 0);
    const ramp = this.rampMode === 'continuous' && this.rampPercent < 100;
    this.countBeat = null;
    this.beat = null;
    this.loops = 0;
    this.currentIndex = null;
    this.rightIndex = null;
    this.leftIndex = null;
    this.selectedIndex = null;
    this.previewing = preview;
    this.#previewedTo = null;
    this.#resetHeard(null);
    this.phase = this.#countInBeats() > 0 ? 'countin' : 'playing';
    if (!preview) this.#beginSession();
    this.applyVolumes();
    this.#transport.start({
      bpm: this.#playBpm(),
      ...(ramp
        ? {
            rampFromBpm: Math.max(MIN_STAGE_BPM / 2, (this.tempo * this.rampPercent) / 100),
            rampBeats: this.rampBars * song.beatsPerBar,
          }
        : {}),
      beatsPerBar: song.beatsPerBar,
      countInBeats: this.#countInBeats(),
      totalBeats: song.totalBeats,
      from,
      loop,
      metronome: settings.stageMetronome,
      band: settings.stageBand ? this.bandEvents() : null,
    });
    if (!this.#transport.playing) {
      this.phase = 'idle';
      this.previewing = false;
      this.#aligner = null;
      this.scoring = false;
    }
  }

  stop(): void {
    this.#transport.stop();
  }

  /** Posición exacta en la canción según el reloj del audio, o null. */
  position(): number | null {
    return this.#transport.position();
  }

  // ---------- Interno ----------

  /** Las notas de un acorde para tocarlo: las dos manos si es a dos manos. */
  #soundOf(index: number): readonly number[] {
    if (this.twoHands) {
      const plan = this.handPlan;
      if (plan) return [...(plan.left?.midi ?? []), ...(plan.right?.midi ?? [])];
    }
    return this.targets[index]?.midi ?? [];
  }

  #previewChord(index: number, songBeat: number): void {
    const event = this.song.events[index];
    if (!event) return;
    const beats = Math.max(1, event.startBeat + event.beats - songBeat);
    const seconds = Math.min(4, (beats * 60) / this.tempo) * 0.95;
    for (const midi of this.#soundOf(index)) this.#deps.audio.playNote(midi, seconds);
  }

  /** Los dos acordes que tocan las manos en los índices dados, con su punto de corte. */
  #pair(right: number | null, left: number | null): HandPlan {
    return pairHands(
      right === null ? null : (this.handTargets.right[right] ?? null),
      left === null ? null : (this.handTargets.left[left] ?? null),
      this.handOctaves,
    );
  }

  /** El acorde que sigue al actual de una mano (con el bucle, el del inicio al llegar al final) y cuántos pulsos faltan. */
  #nextHandEvent(hand: Hand): { index: number; startsIn: number } | null {
    const events = this.handEvents[hand];
    const index = hand === 'right' ? this.rightIndex : this.leftIndex;
    const current = index === null ? undefined : events[index];
    if (index === null || !current || this.beat === null) return null;
    const end = current.startBeat + current.beats;
    const loop = this.loop;
    if (loop && end >= loop.to - 1e-9) {
      const first = eventIndexIn(events, loop.from);
      return first < 0 ? null : { index: first, startsIn: end - this.beat };
    }
    const next = events[index + 1];
    return next ? { index: index + 1, startsIn: next.startBeat - this.beat } : null;
  }

  /**
   * Con dos manos, cada una cambia de acorde en su propio momento, también entre dos pulsos: se
   * sigue la posición exacta del transporte y, en la vista previa, cada mano toca el suyo al llegar.
   */
  #followHands(position: number | null = this.#transport.position()): void {
    if (!this.twoHands || !this.running || position === null) return;
    for (const hand of ['right', 'left'] as const) {
      const events = this.handEvents[hand];
      const found = eventIndexIn(events, position);
      const index = found < 0 ? null : found;
      const before = hand === 'right' ? this.rightIndex : this.leftIndex;
      if (index === before) continue;
      if (hand === 'right') this.rightIndex = index;
      else this.leftIndex = index;
    }
    if (this.previewing) this.#previewSteps(position);
  }

  /** En la vista previa a dos manos, toca cada golpe de las figuras de cada mano al llegar a él. */
  #previewSteps(position: number): void {
    const from = this.#previewedTo;
    // Al empezar, al volver al inicio del bucle o al repetir en el modo estricto, se vuelve a contar.
    const since = from === null || position < from - 1e-6 ? position - 1e-6 : from;
    this.#previewedTo = position;
    for (const hand of ['right', 'left'] as const) {
      for (const step of this.handSteps[hand]) {
        if (step.beat <= since + 1e-9 || step.beat > position + 1e-9) continue;
        const seconds = Math.min(4, (Math.max(0.25, step.beats) * 60) / this.tempo) * 0.95;
        for (const midi of step.midis) this.#deps.audio.playNote(midi, seconds);
      }
    }
  }

  #countInBeats(): number {
    return this.#deps.settings().countInBars * this.song.beatsPerBar;
  }

  #from(): number {
    return this.loop ? this.loop.from : (this.song.bars[this.startBar]?.startBeat ?? 0);
  }

  #indexAtBar(bar: number): number {
    const index = eventAtBeat(this.song, this.song.bars[bar]?.startBeat ?? 0);
    return index < 0 ? 0 : index;
  }

  #onBeat(info: BeatInfo): void {
    this.beatSerial++;
    this.loops = info.loops;
    if (info.songBeat === null) {
      this.phase = 'countin';
      this.countBeat = info.countIn;
      this.beat = null;
      return;
    }
    this.phase = 'playing';
    this.countBeat = null;
    this.beat = info.songBeat;
    if (this.#aligner) this.#register(info);
    const index = eventAtBeat(this.song, info.songBeat);
    const event = this.song.events[index];
    if (this.twoHands) this.#followHands(info.songBeat);
    else if (
      this.previewing &&
      event &&
      (index !== this.currentIndex || Math.abs(info.songBeat - event.startBeat) < 1e-6)
    ) {
      this.#previewChord(index, info.songBeat);
    }
    if (index !== this.currentIndex) {
      this.currentIndex = index < 0 ? null : index;
      const event = this.song.events[index];
      if (event)
        this.#duckFor(Math.min(STAGE_DUCK_MS, ((event.beats * 60_000) / this.tempo) * 0.6));
    }
  }

  #onStop(reason: 'stopped' | 'ended'): void {
    this.#endDuck();
    this.#resetHeard(null);
    this.#endSession(reason);
    if (this.previewing && reason === 'stopped') this.#deps.audio.stop();
    this.previewing = false;
    this.phase = reason === 'ended' ? 'done' : 'idle';
    this.currentIndex = null;
    this.rightIndex = null;
    this.leftIndex = null;
    this.beat = null;
    this.countBeat = null;
  }

  /** Baja el sonido de la app durante la parte de la ventana en que se espera el ataque. */
  #duckFor(ms: number): void {
    if (!this.#deps.duck?.()) return;
    this.#deps.audio.duck(true);
    if (this.#duckTimer !== null) clearTimeout(this.#duckTimer);
    this.#duckTimer = setTimeout(() => this.#endDuck(), ms);
  }

  #endDuck(): void {
    if (this.#duckTimer === null) return;
    clearTimeout(this.#duckTimer);
    this.#duckTimer = null;
    this.#deps.audio.duck(false);
  }

  #onFrame({ t, notes, onset, source }: ChordFrame): void {
    this.notes = [...notes];
    this.latencyMs = Math.max(0, this.#now() - t);
    const accumulating = this.#accum.active;
    if (accumulating) {
      this.#accum.add(notes, t, onset !== false);
      this.heard = this.#accum.notes();
    } else {
      this.heard = [...notes];
    }
    const aligner = this.#aligner;
    if (!aligner || !this.running) return;
    const frame = accumulating
      ? { t, notes: [...this.heard], onset, source, anchor: this.#accum.anchor ?? t }
      : { t, notes: [...notes], onset, source };
    if (aligner instanceof WaitAligner) {
      const hit = aligner.push(frame);
      if (hit) {
        this.#record([hit]);
        this.#release();
      }
      this.#updateLive();
      return;
    }
    aligner.push(frame);
    this.#tick();
  }

  // ---------- Sesión de práctica ----------

  #beginSession(): void {
    const options = { windowMs: this.mode.windowMs, judge: this.#judge() };
    this.#aligner =
      this.mode.advance === 'wait' ? new WaitAligner(options) : new FollowAligner(options);
    this.attempts = [];
    this.live = null;
    this.waiting = false;
    this.scoring = true;
    this.#seq = 0;
    this.#liveSeq = null;
    this.#lastSongBeat = null;
    this.#lastLoops = 0;
    this.#opened = {};
    this.#closed = {};
    this.#passDone = [];
    this.session = null;
    this.previousSession = null;
    const wall = this.#deps.wallClock ?? Date.now;
    const record: PracticeSessionRecord = {
      id:
        this.#deps.makeId?.() ??
        globalThis.crypto?.randomUUID?.() ??
        `session-${wall()}-${Math.random().toString(36).slice(2)}`,
      songId: this.songId,
      title: this.title || this.song.title,
      semitones: this.semitones,
      mode: { ...this.mode },
      part: this.part,
      twoHands: this.twoHands,
      tempo: this.tempo,
      startBpm: this.#playBpm(),
      startedAt: wall(),
      durationMs: 0,
      score: null,
      metrics: null,
      attemptCount: 0,
      passes: [],
      completed: false,
    };
    this.#record0 = record;
    const sessions = this.#deps.sessions;
    if (sessions) this.#saving = this.#saving.then(() => sessions.begin(record)).catch(() => {});
  }

  /** Espera a que se guarde lo pendiente (para las pruebas y antes de leer el historial). */
  saved(): Promise<void> {
    return this.#saving;
  }

  /**
   * Cómo se juzga lo tocado frente a un acorde, con las tolerancias del modo. Si en su tramo una
   * mano toca notas sueltas (una melodía), esas notas no cuentan como sobrantes.
   */
  #judge() {
    const spans = this.#figureSpans;
    const targets = this.targets;
    return (target: ChordTarget, notes: readonly number[]) => {
      const kept = withoutMelody(target, notes, spans.get(targets.indexOf(target)));
      return validatePart(target, kept, this.part, this.options);
    };
  }

  #endSession(reason: 'stopped' | 'ended'): void {
    const aligner = this.#aligner;
    this.#aligner = null;
    this.waiting = false;
    this.live = null;
    if (!aligner) return;
    this.#record(aligner.flush());
    // Sin bucle, la canción entera es la pasada: cuenta si se llegó al final.
    if (reason === 'ended' && !this.loop) this.#completePass(this.#lastLoops);
    this.scoring = false;
    this.#finishSession(reason);
  }

  /** Puntúa la sesión, la guarda con sus intentos y actualiza la repetición espaciada. */
  #finishSession(reason: 'stopped' | 'ended'): void {
    const started = this.#record0;
    this.#record0 = null;
    if (!started) return;
    const wall = this.#deps.wallClock ?? Date.now;
    const attempts = $state.snapshot(this.attempts) as StageAttempt[];
    const metrics = scoreSession(attempts, this.mode);
    const finished: PracticeSessionRecord = {
      ...started,
      durationMs: Math.max(0, wall() - started.startedAt),
      score: metrics.score,
      metrics,
      attemptCount: attempts.length,
      passes: $state.snapshot(this.passes) as PassResult[],
      completed: reason === 'ended',
    };
    this.session = finished;
    const records: AttemptRecord[] = attempts.map((attempt) => ({
      sessionId: finished.id,
      seq: attempt.seq,
      index: attempt.index,
      loop: attempt.loop,
      bar: attempt.bar,
      symbol: attempt.symbol,
      status: attempt.status,
      deviationMs: attempt.deviationMs,
      reactionMs: attempt.reactionMs,
      tries: attempt.tries,
      missing: [...attempt.missing],
      extra: [...attempt.extra],
      played: [...attempt.played],
      source: attempt.source,
      forced: attempt.forced,
    }));
    const { sessions, mastery, progress } = this.#deps;
    this.#saving = this.#saving
      .then(async () => {
        await sessions?.finish(finished, records);
        await progress?.addSession(finished.startedAt, finished.durationMs);
        for (const answer of masteryAnswers(attempts)) {
          await mastery?.answer(answer.id, 'chord', answer.correct);
        }
        const previous =
          sessions && finished.songId
            ? await sessions.previous(finished.songId, finished.startedAt)
            : null;
        // Si ya empezó otra sesión, el resumen es de esa y no se toca.
        if (this.session?.id === finished.id) this.previousSession = previous;
      })
      .catch(() => {});
  }

  /** Cierra las vueltas del bucle que ya tienen todos sus acordes puntuados. */
  #checkPasses(): void {
    for (const [key, opened] of Object.entries(this.#opened)) {
      const loop = Number(key);
      if (loop >= this.#lastLoops || this.#passDone.includes(loop)) continue;
      if ((this.#closed[loop] ?? 0) >= opened) this.#completePass(loop);
    }
  }

  /** Una pasada completa: con la rampa por pasadas, la siguiente sube si la precisión llega al umbral. */
  #completePass(loop: number): void {
    if (this.#passDone.includes(loop)) return;
    this.#passDone.push(loop);
    const accuracy = passAccuracy(
      this.attempts.filter((attempt) => attempt.loop === loop).map((attempt) => attempt.status),
    );
    const percent = this.passPercent;
    const next =
      this.rampMode === 'passes' ? nextPassPercent(percent, accuracy, this.passRamp) : percent;
    this.passes.push({ loop, accuracy, percent, next });
    if (next === percent) return;
    this.passPercent = next;
    if (this.#transport.playing) this.#transport.setBpm(this.#playBpm());
  }

  /** Milisegundos de las entradas en que sonó un pulso del reloj del audio. */
  #beatMs(info: BeatInfo): number {
    const now = this.#now();
    const audioNow = this.#deps.audio.audioTime();
    return audioNow === null ? now : now - Math.max(0, (audioNow - info.time) * 1000);
  }

  /**
   * Avisa al alineador de los acordes que empiezan en este pulso (también los que empezaron entre
   * el pulso anterior y este). En la primera vuelta y tras el bucle, si ningún acorde empieza justo
   * aquí, el que suena cuenta desde ahora. Los pulsos repetidos de la espera no traen acordes.
   */
  #register(info: BeatInfo): void {
    const beat = info.songBeat as number;
    const previous = this.#lastSongBeat;
    const fresh = previous === null || info.loops !== this.#lastLoops || beat < previous;
    this.#lastSongBeat = beat;
    this.#lastLoops = info.loops;
    if (fresh) this.#checkPasses();
    if (info.held) return;
    const events = this.song.events;
    const beatMs = this.#beatMs(info);
    const msPerBeat = 60_000 / Math.max(1, this.#transport.bpm);
    const starting = events.flatMap((event, index) =>
      (
        fresh
          ? Math.abs(event.startBeat - beat) < 1e-6
          : event.startBeat > (previous as number) + 1e-6 && event.startBeat <= beat + 1e-6
      )
        ? [index]
        : [],
    );
    if (fresh && starting.length === 0) {
      const index = eventAtBeat(this.song, beat);
      if (index >= 0) this.#open(index, info.loops, beatMs, beat, msPerBeat);
      return;
    }
    for (const index of starting) {
      const event = events[index] as ChordEvent;
      const startMs = beatMs + (event.startBeat - beat) * msPerBeat;
      this.#open(index, info.loops, startMs, event.startBeat, msPerBeat);
    }
  }

  /**
   * Empieza a contar de nuevo lo que suena para un acorde: si alguna mano toca una figura en su
   * tramo, sus notas se acumulan hasta el acorde siguiente (las que siguen pulsadas ya cuentan).
   */
  #resetHeard(index: number | null): void {
    this.#accum.reset(index !== null && this.#figureSpans.has(index), this.notes);
    this.heard = [...this.notes];
  }

  #open(index: number, loop: number, startMs: number, fromBeat: number, msPerBeat: number): void {
    const event = this.song.events[index];
    const target = this.targets[index];
    this.#resetHeard(index);
    const aligner = this.#aligner;
    if (!event || !target || !aligner) return;
    const endBeat = event.startBeat + event.beats;
    const chord: ExpectedChord = {
      seq: this.#seq++,
      index,
      loop,
      target,
      startMs,
      endMs: startMs + (endBeat - fromBeat) * msPerBeat,
    };
    this.#liveSeq = chord.seq;
    this.#opened[loop] = (this.#opened[loop] ?? 0) + 1;
    if (aligner instanceof WaitAligner) {
      const results = aligner.open(chord);
      this.#record(results);
      if (aligner.waiting) {
        // La canción espera aquí: la banda repite el acorde hasta que se toca bien.
        const loopTo = this.loop?.to ?? Infinity;
        this.#transport.setHold({
          from: Math.floor(event.startBeat),
          to: Math.min(loopTo, Math.ceil(endBeat)),
        });
        this.waiting = true;
      } else {
        this.#release();
      }
      this.#updateLive();
      return;
    }
    aligner.add(chord);
    this.#tick();
  }

  /** El acorde que se esperaba ya se tocó: la canción sigue. */
  #release(): void {
    this.#transport.setHold(null);
    this.waiting = false;
  }

  /** Cierra lo que el alineador ya puede cerrar y actualiza el resultado provisional. */
  #tick(): void {
    const aligner = this.#aligner;
    if (!(aligner instanceof FollowAligner)) return;
    this.#record(aligner.advance(this.#now()));
    this.#updateLive();
  }

  #updateLive(): void {
    const aligner = this.#aligner;
    let next: AlignedAttempt | null = null;
    if (aligner instanceof FollowAligner && this.#liveSeq !== null) {
      next = aligner.peek(this.#liveSeq);
    } else if (aligner instanceof WaitAligner) {
      next = this.attempts.at(-1)?.seq === this.#liveSeq ? (this.attempts.at(-1) ?? null) : null;
    }
    const current = this.live;
    if (
      current?.seq === next?.seq &&
      current?.status === next?.status &&
      current?.deviationMs === next?.deviationMs
    ) {
      return;
    }
    this.live = next;
  }

  #record(results: readonly AlignedAttempt[]): void {
    if (results.length === 0) return;
    const events = this.song.events;
    for (const result of results) {
      const event = events[result.index];
      this.attempts.push({
        ...result,
        bar: event?.bar ?? Math.max(0, barAtBeat(this.song, event?.startBeat ?? 0)),
        symbol: event?.chord ? chordSymbol(event.chord, 'americana') : (event?.symbol ?? ''),
      });
      this.#closed[result.loop] = (this.#closed[result.loop] ?? 0) + 1;
    }
    this.#checkPasses();
  }

  #savePractice(): void {
    this.#deps.savePractice?.(this.practicePrefs());
  }

  dispose(): void {
    this.#endDuck();
    this.#transport.stop();
    for (const off of this.#off) off();
    this.#off = [];
    this.#deps.audio.stop();
  }
}
