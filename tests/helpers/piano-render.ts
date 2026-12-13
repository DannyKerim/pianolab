import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Renderizador de acordes con los samples reales del piano de la app (Salamander, CC BY 3.0),
 * decodificados a 16 kHz en `tests/fixtures/audio/piano-16k.pcm`. Sirve para el spike y para las
 * pruebas de regresión del detector: la verdad de cada toma es la lista de notas MIDI.
 */
export const RENDER_RATE = 16_000;
const SAMPLE_SECONDS = 1.6;
const SAMPLE_LENGTH = RENDER_RATE * SAMPLE_SECONDS;
/** Nota MIDI de cada sample, en el orden del archivo (una cada tercera menor, de Do2 a Do6). */
const SAMPLE_ROOTS = Array.from({ length: 17 }, (_, i) => 36 + 3 * i);

export interface PianoBank {
  samples: Float32Array[];
  /** Muestra donde empieza a sonar cada sample (los mp3 traen un silencio inicial). */
  starts: number[];
}

let cached: PianoBank | null = null;

export function loadPianoBank(): PianoBank {
  if (cached) return cached;
  // Desde la raíz del repositorio: con jsdom, `import.meta.url` no es una ruta de archivo.
  const path = join(process.cwd(), 'tests/fixtures/audio/piano-16k.pcm');
  const bytes = readFileSync(path);
  const view = new Int16Array(bytes.buffer, bytes.byteOffset, bytes.byteLength / 2);
  const samples: Float32Array[] = [];
  const starts: number[] = [];
  for (let s = 0; s < SAMPLE_ROOTS.length; s++) {
    const data = new Float32Array(SAMPLE_LENGTH);
    let peak = 0;
    for (let i = 0; i < SAMPLE_LENGTH; i++) {
      data[i] = (view[s * SAMPLE_LENGTH + i] as number) / 32768;
      peak = Math.max(peak, Math.abs(data[i] as number));
    }
    let start = 0;
    while (start < SAMPLE_LENGTH && Math.abs(data[start] as number) < peak * 0.02) start++;
    // Unas muestras antes del umbral para conservar el transitorio.
    samples.push(data);
    starts.push(Math.max(0, start - 16));
  }
  cached = { samples, starts };
  return cached;
}

/** Generador pseudoaleatorio con semilla (mulberry32): las tomas son reproducibles. */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface RenderNote {
  midi: number;
  /** Inicio en segundos. */
  at: number;
  /** Duración pulsada en segundos (después, 80 ms de apagado del apagador). */
  duration: number;
  /** 0 a 1. */
  velocity: number;
}

export interface RoomOptions {
  /** Desafinación del piano en cents respecto a La 440. */
  detuneCents?: number;
  /** Reverberación de la sala (0 a 1). */
  reverb?: number;
  /** Ruido de fondo en dBFS. */
  noiseDb?: number;
  /** Corte del filtro paso alto del micrófono del móvil, en Hz (0 sin filtro). */
  highPassHz?: number;
  /** Ganancia total. */
  gain?: number;
  seed?: number;
}

/** Renderiza notas a `seconds` de audio a 16 kHz, con la sala y el micrófono indicados. */
export function renderNotes(
  notes: readonly RenderNote[],
  seconds: number,
  room: RoomOptions = {},
): Float32Array {
  const bank = loadPianoBank();
  const out = new Float32Array(Math.ceil(seconds * RENDER_RATE));
  const detune = 2 ** ((room.detuneCents ?? 0) / 1200);
  for (const note of notes) {
    let index = 0;
    let best = Infinity;
    SAMPLE_ROOTS.forEach((root, i) => {
      const distance = Math.abs(note.midi - root);
      if (distance < best) {
        best = distance;
        index = i;
      }
    });
    const root = SAMPLE_ROOTS[index] as number;
    const sample = bank.samples[index] as Float32Array;
    const rate = 2 ** ((note.midi - root) / 12) * detune;
    const gain = note.velocity ** 1.6 * (room.gain ?? 1);
    const begin = Math.round(note.at * RENDER_RATE);
    const held = Math.round(note.duration * RENDER_RATE);
    const fade = Math.round(0.08 * RENDER_RATE);
    for (let i = 0; i < held + fade && begin + i < out.length; i++) {
      const position = (bank.starts[index] as number) + i * rate;
      const base = Math.floor(position);
      if (base + 1 >= sample.length) break;
      const frac = position - base;
      const value = (sample[base] as number) * (1 - frac) + (sample[base + 1] as number) * frac;
      const envelope = i < held ? 1 : 1 - (i - held) / fade;
      out[begin + i] = (out[begin + i] as number) + value * gain * envelope;
    }
  }
  applyRoom(out, room);
  return out;
}

function applyRoom(signal: Float32Array, room: RoomOptions): void {
  const random = rng(room.seed ?? 1);
  const reverb = room.reverb ?? 0;
  if (reverb > 0) {
    // Schroeder: cuatro peines en paralelo y dos pasa todo.
    const dry = Float32Array.from(signal);
    const wet = new Float32Array(signal.length);
    for (const [delayMs, feedback] of [
      [29.7, 0.77],
      [37.1, 0.74],
      [41.1, 0.72],
      [43.7, 0.7],
    ] as const) {
      const delay = Math.round((delayMs / 1000) * RENDER_RATE);
      const line = new Float32Array(signal.length);
      for (let i = 0; i < signal.length; i++) {
        line[i] = (dry[i] as number) + (i >= delay ? feedback * (line[i - delay] as number) : 0);
        wet[i] = (wet[i] as number) + (line[i] as number) * 0.25;
      }
    }
    for (const delayMs of [5, 1.7]) {
      const delay = Math.round((delayMs / 1000) * RENDER_RATE);
      const input = Float32Array.from(wet);
      for (let i = 0; i < wet.length; i++) {
        const back = i >= delay ? (wet[i - delay] as number) : 0;
        const forward = i >= delay ? (input[i - delay] as number) : 0;
        wet[i] = -0.7 * (input[i] as number) + forward + 0.7 * back;
      }
    }
    for (let i = 0; i < signal.length; i++)
      signal[i] = (dry[i] as number) * (1 - reverb * 0.5) + (wet[i] as number) * reverb;
  }
  const cutoff = room.highPassHz ?? 0;
  if (cutoff > 0) {
    // Biquad paso alto de segundo orden (Q 0,707), dos pasadas: 24 dB por octava.
    for (let pass = 0; pass < 2; pass++) {
      const w = (2 * Math.PI * cutoff) / RENDER_RATE;
      const alpha = Math.sin(w) / (2 * Math.SQRT1_2);
      const cos = Math.cos(w);
      const a0 = 1 + alpha;
      const b0 = (1 + cos) / 2 / a0;
      const b1 = -(1 + cos) / a0;
      const b2 = b0;
      const a1 = (-2 * cos) / a0;
      const a2 = (1 - alpha) / a0;
      let x1 = 0;
      let x2 = 0;
      let y1 = 0;
      let y2 = 0;
      for (let i = 0; i < signal.length; i++) {
        const x = signal[i] as number;
        const y = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
        x2 = x1;
        x1 = x;
        y2 = y1;
        y1 = y;
        signal[i] = y;
      }
    }
  }
  const noiseDb = room.noiseDb ?? -90;
  const amplitude = 10 ** (noiseDb / 20);
  // Ruido rosado aproximado (filtro de Paul Kellet, versión económica).
  let b0 = 0;
  let b1 = 0;
  let b2 = 0;
  for (let i = 0; i < signal.length; i++) {
    const white = (random() * 2 - 1) * Math.sqrt(3);
    b0 = 0.99765 * b0 + white * 0.099046;
    b1 = 0.963 * b1 + white * 0.2965164;
    b2 = 0.57 * b2 + white * 1.0526913;
    const pink = (b0 + b1 + b2 + white * 0.1848) * 0.25;
    signal[i] = (signal[i] as number) + pink * amplitude;
  }
}

/** Sinusoides con armónicos que decaen: la señal sintética más simple para probar el DSP. */
export function synthTones(
  midis: readonly number[],
  seconds: number,
  options: { a4Hz?: number; harmonics?: number; at?: number; sampleRate?: number } = {},
): Float32Array {
  const sampleRate = options.sampleRate ?? RENDER_RATE;
  const out = new Float32Array(Math.ceil(seconds * sampleRate));
  const begin = Math.round((options.at ?? 0) * sampleRate);
  for (const midi of midis) {
    const f0 = (options.a4Hz ?? 440) * 2 ** ((midi - 69) / 12);
    for (let h = 1; h <= (options.harmonics ?? 6); h++) {
      const f = f0 * h;
      if (f > sampleRate * 0.45) break;
      const amplitude = 0.1 / h;
      for (let i = begin; i < out.length; i++) {
        const t = (i - begin) / sampleRate;
        out[i] =
          (out[i] as number) + amplitude * Math.exp(-t * 1.5) * Math.sin(2 * Math.PI * f * t);
      }
    }
  }
  return out;
}
