import { buildChord } from '../../src/core/theory/chords';
import { detectChord } from '../../src/core/theory/detect';
import type { Chord, ChordQuality } from '../../src/core/theory/types';
import { measureNoise } from '../../src/core/listen/calibration';
import {
  Analyzer,
  ChordDecider,
  pitchClassesOf,
  chordsOfTake,
  rivalsOf,
  takeSamples,
  type AnalysisFrame,
  type DecideParams,
  type LabelledTake,
  type TakeEvent,
} from '../../src/core/listen';
import { RENDER_RATE, renderNotes, rng, type RenderNote, type RoomOptions } from './piano-render';

/**
 * Banco de pruebas del detector: genera tomas con los samples reales del piano, con la verdad
 * tomada de las notas MIDI, y mide aciertos, falsos aciertos y latencia. Lo usan el spike
 * (`scripts/listen-spike.ts`) y las pruebas de regresión.
 */
export const TRIADS: ChordQuality[] = ['major', 'minor', 'diminished', 'augmented', 'sus2', 'sus4'];
export const TETRADS: ChordQuality[] = [
  'dominant7',
  'major7',
  'minor7',
  'halfDiminished7',
  'diminished7',
];

export interface Take {
  chord: Chord;
  /** Notas tocadas (la verdad). */
  midis: number[];
  audio: Float32Array;
  /** Instante del ataque en segundos. */
  onset: number;
  /** Instante en que empieza la última nota del acorde: desde ahí se mide la latencia. */
  complete: number;
  /** Desafinación del piano en cents (el perfil calibrado la conoce). */
  detuneCents: number;
  /** El acorde está incompleto (falta una nota): no debe aceptarse. */
  incomplete: boolean;
  /** Acordes esperados que no son el tocado: aceptarlos es un falso acierto. */
  wrongTargets: Chord[];
  room: RoomOptions;
}

export interface TakeOptions {
  count: number;
  qualities: readonly ChordQuality[];
  room: RoomOptions;
  seed: number;
  /** Fracción de tomas incompletas (una nota de menos). */
  incomplete?: number;
}

export const QUIET_ROOM: RoomOptions = { reverb: 0.2, noiseDb: -62, highPassHz: 90 };
export const PHONE_ROOM: RoomOptions = { reverb: 0.35, noiseDb: -50, highPassHz: 220 };

export function makeTakes(options: TakeOptions): Take[] {
  const random = rng(options.seed);
  const takes: Take[] = [];
  const pick = <T>(list: readonly T[]) => list[Math.floor(random() * list.length)] as T;
  for (let i = 0; i < options.count; i++) {
    const quality = options.qualities[i % options.qualities.length] as ChordQuality;
    const chord = buildChord(Math.floor(random() * 12), quality);
    const pcs = chord.notes.map((note) => note.pitchClass);
    // Disposición cerrada en una inversión al azar, con la nota grave entre Do3 y Do5.
    const inversion = Math.floor(random() * pcs.length);
    const ordered = [...pcs.slice(inversion), ...pcs.slice(0, inversion)];
    let base = 48 + Math.floor(random() * 22);
    while (base % 12 !== ordered[0]) base++;
    const midis: number[] = [base];
    for (const pc of ordered.slice(1)) {
      let midi = (midis.at(-1) as number) + 1;
      while (midi % 12 !== pc) midi++;
      midis.push(midi);
    }
    // A veces la mano izquierda dobla la raíz una o dos octavas por debajo.
    if (random() < 0.35) {
      let bass = (midis[0] as number) - 12;
      while (bass % 12 !== chord.rootPitchClass) bass--;
      if (bass >= 36) midis.unshift(bass);
    }
    const incomplete = random() < (options.incomplete ?? 0);
    let played = midis;
    if (incomplete) {
      // Quita una nota del acorde (no la raíz doblada) para que falte una clase de nota.
      const removable = [...new Set(midis.map((midi) => midi % 12))];
      const dropped = pick(removable);
      played = midis.filter((midi) => midi % 12 !== dropped);
    }
    const onset = 0.25;
    const velocity = 0.55 + random() * 0.35;
    const notes: RenderNote[] = played.map((midi) => ({
      midi,
      at: onset + random() * 0.02,
      duration: 0.9,
      velocity: Math.min(1, velocity + (random() - 0.5) * 0.2),
    }));
    const room: RoomOptions = {
      ...options.room,
      detuneCents: options.room.detuneCents ?? (random() - 0.5) * 30,
      seed: options.seed * 1000 + i,
    };
    const audio = renderNotes(notes, 1.3, room);
    const rivals = rivalsOf(chord).filter((rival) => !rival.partial);
    const wrongTargets: Chord[] = [];
    for (let k = 0; k < 3 && rivals.length > 0; k++) {
      const index = Math.floor(random() * rivals.length);
      wrongTargets.push((rivals.splice(index, 1)[0] as (typeof rivals)[number]).chord);
    }
    const complete = Math.max(...notes.map((note) => note.at));
    takes.push({
      chord,
      midis: played,
      audio,
      onset,
      complete,
      detuneCents: room.detuneCents ?? 0,
      incomplete,
      wrongTargets,
      room,
    });
  }
  return takes;
}

const noiseCache = new Map<string, { noiseFloor: Float32Array; noiseRms: number }>();

/**
 * Piso de ruido de la sala de la toma, medido como en el paso de silencio de la calibración:
 * tres segundos solo con el ruido y la sala, sin notas.
 */
export function roomNoise(room: RoomOptions, windowMs: number, hopMs: number) {
  const key = JSON.stringify([room.noiseDb, room.highPassHz, windowMs, hopMs]);
  let noise = noiseCache.get(key);
  if (!noise) {
    const silence = renderNotes([], 3, { ...room, seed: 7 });
    const analyzer = new Analyzer({ sampleRate: RENDER_RATE, windowMs, hopMs, noiseRms: 0 });
    noise = measureNoise(analyzer.push(silence, 0));
    noiseCache.set(key, noise);
  }
  return noise;
}

/** Analiza una toma entera con una configuración. `a4Hz` es la afinación calibrada. */
export function analyzeTake(
  take: Take,
  config: { windowMs: number; hopMs?: number; a4Hz?: number; windowSkew?: number },
): AnalysisFrame[] {
  const hopMs = config.hopMs ?? 8;
  const analyzer = new Analyzer({
    sampleRate: RENDER_RATE,
    windowMs: config.windowMs,
    hopMs,
    windowSkew: config.windowSkew ?? 1,
    a4Hz: config.a4Hz ?? 440 * 2 ** (take.detuneCents / 1200),
    ...roomNoise(take.room, config.windowMs, hopMs),
  });
  const frames: AnalysisFrame[] = [];
  // En trozos de 10,7 ms, como llegan del worklet a 48 kHz diezmado.
  const chunk = Math.round(RENDER_RATE * 0.0107);
  for (let start = 0; start < take.audio.length; start += chunk) {
    frames.push(...analyzer.push(take.audio.subarray(start, start + chunk), start / RENDER_RATE));
  }
  return frames;
}

export interface Trial {
  accepted: boolean;
  /** Segundos desde el ataque real hasta la aceptación. */
  latency: number | null;
  /** Error del instante de ataque entregado, en segundos. */
  onsetError: number | null;
}

/** Pasa las ventanas por un decisor que espera `expected` y mira si lo acepta tras el ataque. */
export function runTrial(
  frames: readonly AnalysisFrame[],
  expected: Chord,
  params: Partial<DecideParams>,
  onset: number,
  complete = onset,
): Trial {
  const decider = new ChordDecider(params);
  decider.expect([expected]);
  for (const frame of frames) {
    const decision = decider.push(frame);
    if (decision.accepted && frame.time >= onset && frame.time <= onset + 0.7) {
      return {
        accepted: true,
        latency: Math.max(0, frame.time - complete),
        onsetError: decision.onset ? decision.time - onset : null,
      };
    }
  }
  return { accepted: false, latency: null, onsetError: null };
}

export interface BenchResult {
  triadHits: number;
  triadTotal: number;
  tetradHits: number;
  tetradTotal: number;
  falseAccepts: number;
  wrongTotal: number;
  incompleteAccepts: number;
  incompleteTotal: number;
  latencies: number[];
  onsetErrors: number[];
}

export function bench(
  takes: readonly Take[],
  framesOf: (take: Take) => readonly AnalysisFrame[],
  params: Partial<DecideParams>,
): BenchResult {
  const result: BenchResult = {
    triadHits: 0,
    triadTotal: 0,
    tetradHits: 0,
    tetradTotal: 0,
    falseAccepts: 0,
    wrongTotal: 0,
    incompleteAccepts: 0,
    incompleteTotal: 0,
    latencies: [],
    onsetErrors: [],
  };
  for (const take of takes) {
    const frames = framesOf(take);
    const own = runTrial(frames, take.chord, params, take.onset, take.complete);
    if (take.incomplete) {
      result.incompleteTotal++;
      if (own.accepted) result.incompleteAccepts++;
      continue;
    }
    const tetrad = pitchClassesOf(take.chord).length >= 4;
    if (tetrad) {
      result.tetradTotal++;
      if (own.accepted) result.tetradHits++;
    } else {
      result.triadTotal++;
      if (own.accepted) result.triadHits++;
    }
    if (own.latency !== null) result.latencies.push(own.latency);
    if (own.onsetError !== null) result.onsetErrors.push(own.onsetError);
    for (const wrong of take.wrongTargets) {
      result.wrongTotal++;
      if (runTrial(frames, wrong, params, take.onset).accepted) result.falseAccepts++;
    }
  }
  return result;
}

export function percentile(values: readonly number[], p: number): number {
  if (values.length === 0) return NaN;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))] as number;
}

/** Resultado de evaluar una toma grabada (o renderizada) con su verdad MIDI. */
export interface TakeResult {
  triadHits: number;
  triadTotal: number;
  tetradHits: number;
  tetradTotal: number;
  falseAccepts: number;
  wrongTotal: number;
  latencies: number[];
}

/**
 * Evalúa una toma del conjunto etiquetado (ADR 0011): agrupa el MIDI en acordes, reconoce cada
 * acorde con la teoría de la app y comprueba que el detector lo acepta y que rechaza tres rivales.
 * El piso de ruido se mide en el silencio inicial, si lo hay.
 */
export function evaluateTake(
  take: LabelledTake,
  params: Partial<DecideParams> = {},
  config: { windowMs?: number; hopMs?: number } = {},
): TakeResult {
  const samples = takeSamples(take);
  const windowMs = config.windowMs ?? 64;
  const hopMs = config.hopMs ?? 8;
  const chords = chordsOfTake(take.events);
  const firstMs = chords[0]?.start ?? 0;
  const base = {
    sampleRate: take.sampleRate,
    windowMs,
    hopMs,
    a4Hz: take.profile.a4Hz,
    gain: take.profile.gain,
  };
  let noise = {};
  if (firstMs >= 600) {
    const silent = samples.subarray(0, Math.round(((firstMs - 100) / 1000) * take.sampleRate));
    noise = measureNoise(new Analyzer({ ...base, noiseRms: 0 }).push(silent, 0));
  }
  const analyzer = new Analyzer({ ...base, ...noise });
  const frames = analyzer.push(samples, 0).map((frame) => ({
    ...frame,
    time: frame.time * 1000,
    onsetTime: frame.onsetTime === null ? null : frame.onsetTime * 1000,
  }));
  const result: TakeResult = {
    triadHits: 0,
    triadTotal: 0,
    tetradHits: 0,
    tetradTotal: 0,
    falseAccepts: 0,
    wrongTotal: 0,
    latencies: [],
  };
  // El acorde anterior aún suena al empezar el siguiente: solo cuenta lo aceptado tras el ataque
  // nuevo, que es lo que exige el modo Tocar (sostener el acorde pedido es otro caso).
  const accepts = (expected: Chord, from: number, to: number, complete: number) => {
    const decider = new ChordDecider(params);
    decider.expect([expected]);
    let attacked = false;
    for (const frame of frames) {
      if (frame.time < from - 100 || frame.time > to) continue;
      if (frame.onset && frame.time >= from - 30) attacked = true;
      if (decider.push(frame).accepted && attacked) return Math.max(0, frame.time - complete);
    }
    return null;
  };
  for (const chord of chords) {
    const truth = detectChord(chord.midis);
    if (!truth) continue;
    const end = Math.min(chord.end, chord.start + 1500);
    const latency = accepts(truth, chord.start, end, chord.complete);
    if (pitchClassesOf(truth).length >= 4) {
      result.tetradTotal++;
      if (latency !== null) result.tetradHits++;
    } else {
      result.triadTotal++;
      if (latency !== null) result.triadHits++;
    }
    if (latency !== null) result.latencies.push(latency / 1000);
    for (const rival of rivalsOf(truth)
      .filter((candidate) => !candidate.partial)
      .slice(0, 3)) {
      result.wrongTotal++;
      if (accepts(rival.chord, chord.start, end, chord.complete) !== null) result.falseAccepts++;
    }
  }
  return result;
}

/** Toma renderizada con los samples a partir de una lista de acordes MIDI, como la grabaría la app. */
export function renderTake(
  voicings: readonly (readonly number[])[],
  room: RoomOptions,
  options: { chordMs?: number; leadMs?: number; seed?: number } = {},
): LabelledTake {
  const chordMs = options.chordMs ?? 900;
  const leadMs = options.leadMs ?? 800;
  const random = rng(options.seed ?? 3);
  const notes: RenderNote[] = [];
  const events: TakeEvent[] = [];
  voicings.forEach((voicing, index) => {
    const start = leadMs + index * chordMs;
    for (const midi of voicing) {
      const at = start + Math.round(random() * 15);
      const off = start + chordMs - 60;
      notes.push({
        midi,
        at: at / 1000,
        duration: (off - at) / 1000,
        velocity: 0.6 + random() * 0.3,
      });
      events.push({ t: at, kind: 'on', midi, velocity: 0.7 }, { t: off, kind: 'off', midi });
    }
  });
  events.sort((a, b) => a.t - b.t);
  const seconds = (leadMs + voicings.length * chordMs + 400) / 1000;
  const audio = renderNotes(notes, seconds, room);
  const pcm = Int16Array.from(audio, (value) =>
    Math.round(Math.max(-1, Math.min(1, value)) * 32767),
  );
  return {
    id: `render-${options.seed ?? 3}`,
    createdAt: 0,
    device: 'Samples del piano (renderizado)',
    sampleRate: RENDER_RATE,
    audio: pcm.buffer,
    events,
    durationMs: Math.round(seconds * 1000),
    profile: { a4Hz: 440 * 2 ** ((room.detuneCents ?? 0) / 1200), gain: 1, latencyMs: 0 },
  };
}

export interface BandResult {
  falseAccepts: number;
  wrongTotal: number;
  hits: number;
  rightTotal: number;
}

/**
 * Banda por altavoz (#40): un compás de entrada con clics y un acorde de la banda, y después la
 * banda toca el acorde pedido a la vez que el usuario toca otro (o el mismo). El altavoz es
 * pequeño (sin graves) y `bandGain` es su volumen respecto al piano del usuario. Con `mitigate`, el
 * análisis conoce lo que suena por el altavoz (referencia).
 */
export function bandBench(options: {
  trials: number;
  bandGain: number;
  mitigate: boolean;
  seed?: number;
  params?: Partial<DecideParams>;
}): BandResult {
  const random = rng(options.seed ?? 5);
  const qualities: ChordQuality[] = ['major', 'minor', 'dominant7', 'minor7', 'sus4', 'diminished'];
  const close = (chord: Chord, low: number) => {
    const pcs = chord.notes.map((note) => note.pitchClass);
    let base = low;
    while (base % 12 !== pcs[0]) base++;
    const out = [base];
    for (const pc of pcs.slice(1)) {
      let midi = (out.at(-1) as number) + 1;
      while (midi % 12 !== pc) midi++;
      out.push(midi);
    }
    return out;
  };
  const result: BandResult = { falseAccepts: 0, wrongTotal: 0, hits: 0, rightTotal: 0 };
  const noise = roomNoise(QUIET_ROOM, 64, 8);
  for (let i = 0; i < options.trials; i++) {
    const expected = buildChord(
      Math.floor(random() * 12),
      qualities[i % qualities.length] as ChordQuality,
    );
    const rivals = rivalsOf(expected).filter((rival) => !rival.partial);
    const wrong = (rivals[Math.floor(random() * rivals.length)] as (typeof rivals)[number]).chord;
    const beat = 2.2;
    const bandStart = beat - 0.01 + random() * 0.02;
    const band: RenderNote[] = [
      // Un acorde de la banda en el compás de entrada, cuando el usuario aún no toca.
      ...close(buildChord((expected.rootPitchClass + 5) % 12, 'major'), 50).map((midi) => ({
        midi,
        at: 0.7,
        duration: 1.2,
        velocity: 0.7,
      })),
      ...close(expected, 48 + Math.floor(random() * 8)).map((midi) => ({
        midi,
        at: bandStart,
        duration: 0.9,
        velocity: 0.7,
      })),
    ];
    const clicks: RenderNote[] = [0.2, 0.7, 1.2, 1.7, bandStart].map((at, k) => ({
      midi: k % 4 === 0 ? 84 : 79,
      at,
      duration: 0.03,
      velocity: 0.9,
    }));
    const speaker = renderNotes([...band, ...clicks], 3.2, {
      highPassHz: 250,
      gain: options.bandGain,
      reverb: 0.25,
      noiseDb: -90,
      seed: i,
    });
    const references = [...band, ...clicks].map((note) => ({
      midi: note.midi,
      start: note.at,
      end: note.at + note.duration,
      velocity: note.velocity,
      decay: note.duration < 0.1 ? 0.04 : 1.2,
    }));
    for (const [played, isWrong] of [
      [wrong, true],
      [expected, false],
    ] as const) {
      const userAt = beat + (random() - 0.3) * 0.08;
      const user = renderNotes(
        close(played, 55 + Math.floor(random() * 8)).map((midi) => ({
          midi,
          at: userAt,
          duration: 0.8,
          velocity: 0.75,
        })),
        3.2,
        { ...QUIET_ROOM, seed: 100 + i },
      );
      const mix = user.map((value, k) => value + (speaker[k] ?? 0));
      const analyzer = new Analyzer({ sampleRate: RENDER_RATE, ...noise });
      if (options.mitigate) analyzer.addReference(references);
      const frames: AnalysisFrame[] = [];
      for (let offset = 0; offset < mix.length; offset += 171)
        frames.push(...analyzer.push(mix.subarray(offset, offset + 171), offset / RENDER_RATE));
      const decider = new ChordDecider(options.params);
      decider.expect([expected]);
      let attacked = false;
      let accepted = false;
      for (const frame of frames) {
        if (frame.onset && frame.time >= userAt - 0.03) attacked = true;
        if (decider.push(frame).accepted && attacked && frame.time <= userAt + 0.8) {
          accepted = true;
          break;
        }
      }
      if (isWrong) {
        result.wrongTotal++;
        if (accepted) result.falseAccepts++;
      } else {
        result.rightTotal++;
        if (accepted) result.hits++;
      }
    }
  }
  return result;
}
