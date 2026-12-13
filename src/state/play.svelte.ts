import { PLAY_POOLS, playPoolById } from '../content/play-pools';
import { PROGRESSIONS, progressionById } from '../content/progressions';
import {
  DEFAULT_HAND_OCTAVES,
  buildHandPlans,
  setHandOctave,
  combineHits,
  evaluateHits,
  handVerdicts as liveHandVerdicts,
  summarizeRun,
  validate,
  validateWindow,
  targetMidis,
  type Hand,
  type HandOctaves,
  type FullHandPlan,
  type HandedFrame,
  type HitOutcome,
  type RunOutcome,
  type RunSummary,
  type ChordTarget,
  type ValidationOptions,
  type Verdict,
  type VerdictStatus,
} from '../core/practice';
import {
  buildKey,
  chordSymbol,
  maxInversion,
  realizeProgression,
  stepStartBeats,
  totalBeats,
  voiceChord,
  voiceLead,
  type Chord,
  type ProgressionChord,
} from '../core/theory';
import type { AudioOut } from '../engines/audio-out';
import type { ChordFrame, InputHub } from '../engines/input';
import { Sequencer, type Clock } from '../engines/sequencer';
import { bindMidiSound, type NoteEventSource } from './midi-sound';

export type PlayKind = 'chord' | 'progression';
/** idle: sin empezar; countin: pulsos de entrada; running: compases; done: terminó la pasada. */
export type PlayPhase = 'idle' | 'countin' | 'running' | 'done';

export interface StepOutcome {
  status: VerdictStatus;
  /** Diferencia con el inicio del compás en ms (negativa si se adelantó). Solo con acierto. */
  deviationMs: number | null;
  /** Golpes de cada mano, solo en el ejercicio a dos manos. */
  hits?: HitOutcome[];
}

/** Cuánto dura como mucho la atenuación al empezar un acorde, en ms. */
export const DUCK_MS = 600;

/** Pulsos de un compás por defecto (4/4). La cuenta previa dura siempre un compás. */
const BEATS_PER_BAR = 4;
export const COUNT_IN_BEATS = BEATS_PER_BAR;
/** Compases que se ofrecen: 2/4, 3/4 y 4/4 se cuentan con 2, 3 y 4 pulsos. */
export const BAR_LENGTHS = [2, 3, 4] as const;
export type BarLength = (typeof BAR_LENGTHS)[number];
/** Espera tras un acierto antes de pasar solo al acorde siguiente. */
export const AUTO_NEXT_MS = 1200;
export const MAX_REPEATS = 20;
export const MAX_HITS = 8;

export interface PlayDeps {
  hub: InputHub;
  audio: AudioOut;
  /** Tolerancias de validación vigentes; se lee en cada evaluación. */
  options: () => ValidationOptions;
  /** Cuánto antes del pulso se acepta un acorde adelantado, en ms (ventana temporal, 5.5). */
  early?: () => number;
  /** Si se baja el sonido de la app al empezar cada acorde (micrófono sin auriculares, 5.5). */
  duck?: () => boolean;
  /** Reloj del secuenciador. */
  clock?: Clock;
  /** Reloj de las entradas (ADR 0008). */
  now?: () => number;
  rng?: () => number;
  /**
   * Se llama una vez por acorde suelto: con `true` al acertarlo y con `false` si se pasa al
   * siguiente después de intentarlo sin acertar. Alimenta el dominio (`ChordMastery`).
   */
  onanswer?: (chord: Chord, correct: boolean) => void;
  /** Dispositivo MIDI, para hacer sonar sus notas si el usuario lo pide. */
  midi?: { source: NoteEventSource; sound: () => boolean };
}

interface Plan {
  chords: ProgressionChord[];
  /** Objetivo de cada acorde; con dos manos es el de la derecha. */
  targets: ChordTarget[];
  startBeats: number[];
  /** Reparto entre manos de cada acorde, o null si el ejercicio es a una mano. */
  hands: FullHandPlan[] | null;
}

/**
 * Estado del modo Tocar: pide un acorde o una progresión con metrónomo, recibe las notas de
 * cualquier entrada y mantiene el veredicto en vivo. Es una clase aparte del componente para
 * poder probarla con una fuente simulada y relojes falsos.
 */
export class PlayState {
  kind = $state<PlayKind>('chord');
  help = $state(true);
  /** En la progresión, mover las voces con inversiones (lo más cercano) o tocar siempre en estado fundamental. */
  useInversions = $state(true);

  // Acorde suelto
  poolId = $state(PLAY_POOLS[0]?.id ?? 'basic');
  chord = $state<Chord>(PLAY_POOLS[0]?.chords[0] as Chord);
  inversion = $state(0);
  solved = $state(0);
  presented = $state(0);
  /** Pasa solo al acorde siguiente poco después de acertar. */
  autoNext = $state(false);
  /** Acorde que se practica a petición (desde el resumen del Escenario), en lugar del ejercicio. */
  focus = $state<Chord | null>(null);
  /** Veredicto del acierto del acorde actual: se conserva al soltar las teclas. */
  #latched = $state<Verdict | null>(null);

  // Progresión
  progressionId = $state(PROGRESSIONS[0]?.id ?? 'cincuenta');
  tonic = $state(0);
  tempo = $state(PROGRESSIONS[0]?.tempo ?? 90);
  phase = $state<PlayPhase>('idle');
  stepIndex = $state<number | null>(null);
  countBeat = $state<number | null>(null);
  /** Cuántas veces seguidas se toca la progresión en una pasada. */
  repeats = $state(1);
  /** Vuelta en curso (0 es la primera). */
  repetition = $state(0);
  /** Pulso de la pasada, contando el compás de entrada (0 es el primer clic). */
  beatIndex = $state<number | null>(null);
  /** Vista previa en marcha: suena la progresión con la configuración elegida, sin puntuar. */
  demo = $state(false);
  /** Acorde de la progresión que se pulsó con todo parado: se ve en el piano y se oyó. */
  selectedStep = $state<number | null>(null);
  /** Pulsos por compás de la progresión: cada acorde dura un compás. */
  beatsPerBar = $state<BarLength>(BEATS_PER_BAR);
  /** Ejercicio a dos manos: cada mano toca el acorde en su octava. */
  twoHands = $state(false);
  /**
   * Lo que se pidió con el ejercicio en marcha: no se aplica a media pasada (cambiaría lo que se
   * corrige), pero tampoco se pierde. Pasa a `twoHands` al detener o al acabar la pasada.
   */
  pendingTwoHands = $state<boolean | null>(null);
  /** Si la última pasada se tocó a dos manos, para su resumen aunque ya se haya pedido otra cosa. */
  ranTwoHands = $state(false);
  /** Golpes de la mano derecha por acorde (tres contra dos: 3). */
  rightHits = $state(3);
  /** Golpes de la mano izquierda por acorde (tres contra dos: 2). */
  leftHits = $state(1);
  /** Octavas por debajo de la derecha en que toca la izquierda. */
  handOctaves = $state<HandOctaves>({ ...DEFAULT_HAND_OCTAVES });
  /** Duración en segundos del acorde en curso, para animar los golpes. */
  chordSeconds = $state(0);
  /** Pulsos del acorde en curso y pulso del compás en que empieza, para alinear los golpes con los círculos. */
  chordBeats = $state<number>(BEATS_PER_BAR);
  chordOffset = $state(0);
  /** Cambia con cada acorde que empieza, para reiniciar las animaciones. */
  chordSerial = $state(0);
  /** Un resultado por acorde y vuelta, en el orden en que se tocan: vuelta × acordes + posición. */
  results = $state<(StepOutcome | null)[]>([]);

  // En vivo
  notes = $state<number[]>([]);
  /** Milisegundos entre la marca de la última nota y el momento en que se calculó el veredicto. */
  latencyMs = $state<number | null>(null);

  readonly #deps: PlayDeps;
  readonly #now: () => number;
  readonly #rng: () => number;
  readonly #sequencer: Sequencer;
  #solvedCurrent = false;
  /** Se tocó alguna nota con el acorde actual: pasar al siguiente sin acertar cuenta como fallo. */
  #triedCurrent = false;
  #autoTimer: ReturnType<typeof setTimeout> | null = null;
  #duckTimer: ReturnType<typeof setTimeout> | null = null;
  #frames: HandedFrame[] = [];
  #window: { index: number; from: number; durationMs: number } | null = null;
  #plan: Plan | null = null;
  #off: (() => void)[] = [];
  #demoTimers: ReturnType<typeof setTimeout>[] = [];
  /** Instante del último pulso, para la posición entre pulsos. */
  #beatAt = 0;

  constructor(deps: PlayDeps) {
    this.#deps = deps;
    this.#now = deps.now ?? (() => performance.now());
    this.#rng = deps.rng ?? Math.random;
    this.#sequencer = new Sequencer(
      {
        onstep: (index) => this.#onBeat(index),
        onstop: (reason) => this.#onSequencerStop(reason),
      },
      deps.clock,
    );
    this.notes = [...deps.hub.notes];
    this.#off.push(deps.hub.subscribe((frame) => this.#onFrame(frame)));
    if (deps.midi) this.#off.push(bindMidiSound(deps.midi.source, deps.audio, deps.midi.sound));
    this.nextChord();
  }

  // ---------- Derivados ----------

  get options(): ValidationOptions {
    return this.#deps.options();
  }

  get pool() {
    return playPoolById(this.poolId) ?? (PLAY_POOLS[0] as (typeof PLAY_POOLS)[number]);
  }

  get progression() {
    return (
      progressionById(this.progressionId) ?? (PROGRESSIONS[0] as (typeof PROGRESSIONS)[number])
    );
  }

  /** La progresión elegida llevada a la tonalidad actual, con las voces conducidas. */
  plan = $derived.by<Plan>(() => {
    const key = buildKey(this.tonic, this.progression.mode);
    // Las progresiones se escriben en 4/4: con otro compás cada acorde se estira o encoge en proporción.
    const chords = realizeProgression(this.progression, key).map((entry) => ({
      ...entry,
      beats: Math.max(1, Math.round((entry.beats * this.beatsPerBar) / BEATS_PER_BAR)),
    }));
    const voicings = this.useInversions
      ? voiceLead(chords.map((entry) => entry.chord))
      : chords.map((entry) => ({ inversion: 0, notes: voiceChord(entry.chord, 0, 0) }));
    const targets = chords.map<ChordTarget>((entry, index) => ({
      chord: entry.chord,
      inversion: voicings[index]?.inversion ?? 0,
      midi: voicings[index]?.notes.map((note) => note.midi) ?? [],
    }));
    const startBeats = stepStartBeats(chords);
    if (!this.twoHands) return { chords, targets, startBeats, hands: null };
    const handed = buildHandPlans(
      chords.map((entry) => entry.chord),
      this.handOctaves,
      { rootPosition: !this.useInversions },
    );
    return { chords, targets: handed.rights, startBeats, hands: handed.plans };
  });

  /** Reparto entre manos del acorde en curso (o del primero, para preparar el teclado). */
  handPlan = $derived.by<FullHandPlan | null>(() => {
    const plan = this.#plan && this.running ? this.#plan : this.plan;
    return plan.hands?.[this.stepIndex ?? this.selectedStep ?? 0] ?? null;
  });

  /** Veredicto en vivo de cada mano, o null si no es a dos manos o no hay nada pedido. */
  handVerdicts = $derived.by<Record<Hand, Verdict> | null>(() => {
    if (this.kind !== 'progression' || !this.target || !this.handPlan) return null;
    return liveHandVerdicts(this.handPlan, this.notes, this.options);
  });

  /** Lo que se pide ahora, o null si no hay nada que tocar todavía. */
  target = $derived.by<ChordTarget | null>(() => {
    if (this.kind === 'chord') return { chord: this.chord, inversion: this.inversion };
    if (this.phase === 'countin' || this.phase === 'running') {
      return (this.#plan ?? this.plan).targets[this.stepIndex ?? 0] ?? null;
    }
    if (this.selectedStep !== null) return this.plan.targets[this.selectedStep] ?? null;
    return null;
  });

  verdict = $derived.by<Verdict | null>(() => {
    if (!this.target) return null;
    // Tras acertar un acorde, soltar las teclas no borra el acierto.
    if (this.kind === 'chord' && this.#latched && this.notes.length === 0) return this.#latched;
    return validate(this.target, this.notes, this.options);
  });

  /** Teclas que forman el objetivo, para centrar el piano. */
  targetNotes = $derived.by<number[]>(() => {
    if (!this.target) return [];
    const hands = this.kind === 'progression' ? this.handPlan : null;
    return hands
      ? [...targetMidis(hands.left), ...targetMidis(hands.right)].sort((a, b) => a - b)
      : targetMidis(this.target);
  });

  /**
   * Pulso de la progresión que suena ahora (desde su primer acorde, con fracción y dentro de la
   * vuelta en curso), o null si no suena. Lo usa la barra del pentagrama.
   */
  position(): number | null {
    const plan = this.#plan;
    if (this.phase !== 'running' || this.beatIndex === null || !plan) return null;
    const length = totalBeats(plan.chords);
    if (length <= 0) return null;
    const beat = (this.beatIndex - this.beatsPerBar) % length;
    const fraction = Math.min(
      0.999,
      Math.max(0, (this.#now() - this.#beatAt) / (60_000 / this.tempo)),
    );
    return beat + fraction;
  }

  get running(): boolean {
    return this.phase === 'countin' || this.phase === 'running';
  }

  /** Cuántos acordes de la última pasada salieron bien. */
  get okCount(): number {
    return this.results.filter((result) => result?.status === 'ok').length;
  }

  /** Pulsos de la pasada sin contar el compás de entrada. */
  get passBeats(): number {
    return totalBeats(this.plan.chords) * this.repeats;
  }

  /** Resultado del acorde `step` en la vuelta `repetition`, o null si aún no se toca. */
  outcomeAt(repetition: number, step: number): StepOutcome | null {
    return this.results[repetition * this.plan.chords.length + step] ?? null;
  }

  /** KPI de la pasada terminada, o null mientras no haya terminado. */
  summary = $derived.by<RunSummary | null>(() => {
    if (this.phase !== 'done') return null;
    const count = this.plan.chords.length;
    return summarizeRun(
      this.results.flatMap<RunOutcome>((result, flat) => {
        if (!result) return [];
        const base = { index: flat % count, repetition: Math.floor(flat / count) };
        // A dos manos cada golpe es una unidad; a una mano, cada acorde.
        return result.hits
          ? result.hits.map((hit) => ({
              ...base,
              status: hit.status,
              deviationMs: hit.deviationMs,
              hand: hit.hand,
            }))
          : [{ ...base, status: result.status, deviationMs: result.deviationMs }];
      }),
    );
  });

  // ---------- Acorde suelto ----------

  /** Practicar un acorde concreto: el modo Tocar lo pide una y otra vez hasta volver a los ejercicios. */
  practice(chord: Chord): void {
    this.stop();
    this.setKind('chord');
    this.focus = chord;
    this.solved = 0;
    this.presented = 0;
    this.nextChord();
  }

  /** Vuelve a los ejercicios del nivel elegido. */
  clearFocus(): void {
    if (!this.focus) return;
    this.focus = null;
    this.solved = 0;
    this.presented = 0;
    this.nextChord();
  }

  setPool(id: string): void {
    this.focus = null;
    this.poolId = id;
    this.solved = 0;
    this.presented = 0;
    this.nextChord();
  }

  /** Activa o desactiva el avance automático; si ya se acertó este acorde, se programa. */
  setAutoNext(on: boolean): void {
    this.autoNext = on;
    this.#clearAutoTimer();
    if (on && this.#latched && this.kind === 'chord') this.#scheduleNext();
  }

  #scheduleNext(): void {
    this.#clearAutoTimer();
    this.#autoTimer = setTimeout(() => {
      this.#autoTimer = null;
      this.nextChord();
    }, AUTO_NEXT_MS);
  }

  #clearAutoTimer(): void {
    if (this.#autoTimer !== null) clearTimeout(this.#autoTimer);
    this.#autoTimer = null;
  }

  /** Pide otro acorde del ejercicio, distinto del actual. */
  nextChord(): void {
    this.#clearAutoTimer();
    if (this.kind === 'chord' && this.#triedCurrent && !this.#solvedCurrent) {
      this.#deps.onanswer?.(this.chord, false);
    }
    this.#latched = null;
    this.#deps.audio.stop();
    const chords = this.focus ? [this.focus] : this.pool.chords;
    const current = chordSymbol(this.chord, 'americana');
    const others = chords.filter((chord) => chordSymbol(chord, 'americana') !== current);
    const choices = others.length > 0 ? others : chords;
    const chord = choices[Math.floor(this.#rng() * choices.length)] as Chord;
    this.chord = chord;
    this.inversion =
      this.options.inversion === 'exact' ? Math.floor(this.#rng() * (maxInversion(chord) + 1)) : 0;
    this.#solvedCurrent = false;
    this.#triedCurrent = false;
    this.presented++;
  }

  /** Reproduce el acorde pedido, como pista. */
  hear(): void {
    const target = this.target;
    if (!target) return;
    this.#deps.audio.playChord(targetMidis(target), 'block');
  }

  // ---------- Progresión ----------

  setKind(kind: PlayKind): void {
    if (kind === this.kind) return;
    this.stop();
    this.#clearAutoTimer();
    this.kind = kind;
    this.selectedStep = null;
    this.phase = 'idle';
    this.results = [];
  }

  selectProgression(id: string): void {
    const def = progressionById(id);
    if (!def) return;
    this.stop();
    if (def.mode !== this.progression.mode) this.tonic = def.mode === 'major' ? 0 : 9;
    this.progressionId = id;
    this.tempo = def.tempo;
    this.selectedStep = null;
    this.phase = 'idle';
    this.results = [];
  }

  setTonic(pitchClass: number): void {
    this.stop();
    this.tonic = pitchClass;
    this.selectedStep = null;
    this.phase = 'idle';
    this.results = [];
  }

  /** Número de vueltas de la pasada. No cambia mientras suena. */
  setRepeats(count: number): void {
    if (this.running) return;
    const next = Math.min(MAX_REPEATS, Math.max(1, Math.round(Number.isFinite(count) ? count : 1)));
    if (next === this.repeats) return;
    this.repeats = next;
    this.phase = 'idle';
    this.results = [];
  }

  /** Cambia la configuración del ejercicio; no se toca mientras suena. */
  #configure(apply: () => void): void {
    if (this.running) return;
    apply();
    this.selectedStep = null;
    this.phase = 'idle';
    this.results = [];
  }

  /** Con el ejercicio sonando se anota y se aplica al detener o al terminar; si no, se aplica ya. */
  setTwoHands(on: boolean): void {
    if (this.running) {
      this.pendingTwoHands = on === this.twoHands ? null : on;
      return;
    }
    this.pendingTwoHands = null;
    this.#configure(() => (this.twoHands = on));
  }

  /** Lo que muestra el interruptor: lo pedido, aunque aún no esté aplicado. */
  get wantsTwoHands(): boolean {
    return this.pendingTwoHands ?? this.twoHands;
  }

  /** Con las inversiones apagadas, cada acorde de la progresión se toca en estado fundamental. */
  setUseInversions(on: boolean): void {
    this.#configure(() => (this.useInversions = on));
  }

  setRightHits(count: number): void {
    this.#configure(() => (this.rightHits = clampHits(count)));
  }

  setLeftHits(count: number): void {
    this.#configure(() => (this.leftHits = clampHits(count)));
  }

  /** Octava en que se toca una mano; la izquierda se mantiene por debajo de la derecha. */
  setHandOctave(hand: Hand, octave: number): void {
    this.#configure(() => (this.handOctaves = setHandOctave(this.handOctaves, hand, octave)));
  }

  setBeatsPerBar(beats: number): void {
    const chosen = BAR_LENGTHS.find((length) => length === beats);
    if (chosen === undefined) return;
    this.#configure(() => (this.beatsPerBar = chosen));
    if (!this.running) this.chordBeats = chosen;
  }

  setTempo(bpm: number): void {
    this.tempo = bpm;
    this.#sequencer.setBpm(bpm);
  }

  /** Empieza la pasada: un compás de metrónomo y después los acordes. */
  start(): void {
    this.#begin(false);
  }

  /**
   * Vista previa: la misma pasada con el tempo, el compás, las vueltas y las manos elegidos, pero
   * la app toca los acordes y no se puntúa nada. Sirve para ver y oír cómo irá.
   */
  startDemo(): void {
    this.#begin(true);
  }

  #begin(demo: boolean): void {
    if (this.kind !== 'progression' || this.running) return;
    this.#deps.audio.stop();
    const plan = this.plan;
    this.#plan = plan;
    this.demo = demo;
    this.selectedStep = null;
    this.results = demo
      ? []
      : Array.from({ length: plan.chords.length * this.repeats }, () => null);
    this.#frames = [];
    this.#window = null;
    if (!demo) this.ranTwoHands = this.twoHands;
    this.chordBeats = this.beatsPerBar;
    this.chordOffset = 0;
    this.phase = 'countin';
    this.stepIndex = 0;
    this.repetition = 0;
    this.countBeat = 1;
    this.beatIndex = 0;
    this.#sequencer.start(
      Array.from({ length: this.beatsPerBar + this.passBeats }, () => ({ beats: 1 })),
      { bpm: this.tempo, loop: false },
    );
  }

  /** Con todo parado, pulsar un acorde de la progresión lo muestra en el piano y lo hace sonar. */
  selectStep(index: number): void {
    if (this.kind !== 'progression' || this.running) return;
    const step = Math.trunc(index);
    const plan = this.plan;
    if (!plan.targets[step]) return;
    this.selectedStep = step;
    this.#deps.audio.stop();
    const hands = plan.hands?.[step];
    const midis = hands
      ? [...targetMidis(hands.left), ...targetMidis(hands.right)]
      : targetMidis(plan.targets[step] as ChordTarget);
    this.#deps.audio.playChord(midis, 'block');
  }

  stop(): void {
    this.#sequencer.stop();
  }

  #clearDemoTimers(): void {
    for (const timer of this.#demoTimers) clearTimeout(timer);
    this.#demoTimers = [];
  }

  /** Toca los golpes de cada mano del acorde en su sitio del compás, como pide la configuración. */
  #playDemoStep(plan: Plan, step: number, durationMs: number): void {
    this.#clearDemoTimers();
    const strike = (midis: readonly number[], hits: number) => {
      const slotMs = durationMs / hits;
      for (let hit = 0; hit < hits; hit++) {
        const play = () => {
          for (const midi of midis)
            this.#deps.audio.playNote(midi, Math.min(2.5, (slotMs * 0.95) / 1000));
        };
        if (hit === 0) play();
        else this.#demoTimers.push(setTimeout(play, hit * slotMs));
      }
    };
    const hands = plan.hands?.[step];
    if (hands) {
      strike(targetMidis(hands.right), this.rightHits);
      strike(targetMidis(hands.left), this.leftHits);
    } else {
      const target = plan.targets[step];
      if (target) strike(targetMidis(target), 1);
    }
  }

  #onBeat(index: number): void {
    const plan = this.#plan;
    if (!plan) return;
    this.#deps.audio.click(index % this.beatsPerBar === 0);
    this.#beatAt = this.#now();
    this.beatIndex = index;
    if (index < this.beatsPerBar) {
      this.phase = 'countin';
      this.countBeat = index + 1;
      return;
    }
    this.phase = 'running';
    this.countBeat = null;
    const beat = index - this.beatsPerBar;
    const length = totalBeats(plan.chords);
    const repetition = Math.floor(beat / length);
    const step = plan.startBeats.indexOf(beat % length);
    if (step >= 0) {
      const now = this.#now();
      const durationMs = ((plan.chords[step]?.beats ?? this.beatsPerBar) * 60_000) / this.tempo;
      if (this.demo) {
        this.#playDemoStep(plan, step, durationMs);
      } else {
        this.#closeWindow(now);
        this.#window = { index: repetition * plan.chords.length + step, from: now, durationMs };
        this.#duckFor(Math.min(DUCK_MS, durationMs * 0.6));
      }
      this.chordSeconds = durationMs / 1000;
      this.chordBeats = plan.chords[step]?.beats ?? this.beatsPerBar;
      this.chordOffset = (plan.startBeats[step] ?? 0) % this.beatsPerBar;
      this.chordSerial++;
      this.stepIndex = step;
      this.repetition = repetition;
      // Sostener el acorde que se pide desde el compás anterior es válido; sostener otro no es un intento.
      // A dos manos cada golpe necesita su propio ataque, así que no hay acierto heredado.
      const target = plan.targets[step];
      if (
        !this.demo &&
        !plan.hands &&
        target &&
        validate(target, this.notes, this.options).status === 'ok'
      ) {
        this.#frames.push({ t: now, notes: [...this.notes], onset: true });
      }
    }
  }

  #closeWindow(to: number): void {
    const window = this.#window;
    const plan = this.#plan;
    this.#window = null;
    if (!window || !plan) return;
    const step = window.index % plan.chords.length;
    const hands = plan.hands?.[step];
    if (hands) {
      const hits = evaluateHits(
        hands,
        this.#frames,
        window.from,
        window.durationMs,
        { rightHits: this.rightHits, leftHits: this.leftHits },
        this.options,
      );
      this.results[window.index] = { status: combineHits(hits), deviationMs: null, hits };
      return;
    }
    const target = plan.targets[step];
    if (!target) return;
    const early = this.#deps.early?.();
    const result = validateWindow(
      target,
      this.#frames,
      { from: window.from, to, ...(early === undefined ? {} : { early }) },
      this.options,
    );
    this.results[window.index] = {
      status: result.verdict.status,
      deviationMs: result.deviationMs,
    };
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

  #onSequencerStop(reason: 'stopped' | 'ended'): void {
    this.#endDuck();
    const demo = this.demo;
    this.demo = false;
    this.#clearDemoTimers();
    if (demo) {
      this.#window = null;
      this.phase = 'idle';
      if (reason === 'stopped') this.#deps.audio.stop();
    } else if (reason === 'ended') {
      this.#closeWindow(this.#now());
      this.phase = 'done';
    } else {
      this.#window = null;
      this.phase = 'idle';
    }
    this.stepIndex = null;
    this.countBeat = null;
    this.beatIndex = null;
    this.#applyPending(reason);
  }

  /** Aplica lo pedido durante la pasada: al detener se parte de cero y al acabar se conserva el resumen. */
  #applyPending(reason: 'stopped' | 'ended'): void {
    const pending = this.pendingTwoHands;
    this.pendingTwoHands = null;
    if (pending === null || pending === this.twoHands) return;
    this.twoHands = pending;
    if (reason === 'stopped') this.results = [];
  }

  // ---------- Entrada ----------

  #onFrame({ t, notes, onset, attack }: ChordFrame): void {
    this.notes = [...notes];
    if (this.running) this.#frames.push({ t, notes: [...notes], onset, attack });
    if (this.kind === 'chord' && !this.#solvedCurrent) {
      if (notes.length > 0) this.#triedCurrent = true;
      const target = this.target;
      const verdict = target ? validate(target, notes, this.options) : null;
      if (verdict?.status === 'ok') {
        this.#solvedCurrent = true;
        this.#latched = verdict;
        this.#deps.onanswer?.(this.chord, true);
        this.solved++;
        if (this.autoNext) this.#scheduleNext();
      }
    }
    this.latencyMs = Math.max(0, this.#now() - t);
  }

  dispose(): void {
    this.#clearAutoTimer();
    this.#clearDemoTimers();
    this.#endDuck();
    this.#sequencer.stop();
    for (const off of this.#off) off();
    this.#off = [];
    this.#deps.audio.stop();
  }
}

function clampHits(count: number): number {
  return Math.min(MAX_HITS, Math.max(1, Math.round(Number.isFinite(count) ? count : 1)));
}
