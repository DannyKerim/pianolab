import { fitHarmonics, type LabelledChroma } from './calibration';
import { DEFAULT_DECIDE, type DecideParams } from './decider';
import { DEFAULT_MATCH } from './matcher';
import { DEFAULT_HARMONICS } from './templates';
import { DEFAULT_LISTEN_CONFIG, type AnalysisFrame, type ListenConfig } from './types';

/** Pasos del asistente de calibración (apartado 5.4). */
export const CALIBRATION_STEPS = [
  'device',
  'silence',
  'level',
  'tuning',
  'timbre',
  'latency',
] as const;
export type CalibrationStep = (typeof CALIBRATION_STEPS)[number];

/**
 * Perfil de calibración (apartado 4.4): un piano en una sala con un micrófono. Guarda lo medido
 * por el asistente y los ajustes de personalización del apartado 5.5.
 */
export interface CalibrationProfile {
  id: string;
  name: string;
  /** Micrófono elegido, o null para el del sistema. */
  deviceId: string | null;
  deviceLabel: string;
  /** El navegador respetó la captura sin filtros (null si no se ha comprobado). */
  constraintsRespected: boolean | null;
  /** Piso de ruido por semitono (128 valores) o null sin medir. */
  noiseFloor: number[] | null;
  noiseRms: number;
  gain: number;
  a4Hz: number;
  /** Latencia medida entre el clic y el ataque detectado, en ms. */
  latencyMs: number;
  harmonics: number[];
  /** Pasos completados en la última calibración. */
  calibrated: CalibrationStep[];
  // Personalización (apartado 5.5)
  /** 0 a 1: más alta acepta antes y con menos margen; más baja exige más. */
  sensitivity: number;
  /** Rango del teclado que se analiza (para ignorar el bajo de la banda, por ejemplo). */
  lowMidi: number;
  highMidi: number;
  /** Compensación de latencia manual que se suma a la medida, en ms. */
  latencyOffsetMs: number;
  /** Ventana de análisis en ms: 64 por defecto, 128 para pianos con graves potentes. */
  windowMs: number;
  createdAt: number;
  updatedAt: number;
}

/** Valores de personalización por defecto: el botón "restablecer" vuelve a ellos. */
export const DEFAULT_PERSONALIZATION = {
  sensitivity: 0.5,
  lowMidi: 36,
  highMidi: 96,
  latencyOffsetMs: 0,
  windowMs: DEFAULT_LISTEN_CONFIG.windowMs,
} as const satisfies Partial<CalibrationProfile>;

export function newProfile(id: string, name: string, now: number): CalibrationProfile {
  return {
    id,
    name,
    deviceId: null,
    deviceLabel: '',
    constraintsRespected: null,
    noiseFloor: null,
    noiseRms: DEFAULT_LISTEN_CONFIG.noiseRms,
    gain: 1,
    a4Hz: 440,
    latencyMs: 0,
    harmonics: [...DEFAULT_HARMONICS],
    calibrated: [],
    ...DEFAULT_PERSONALIZATION,
    createdAt: now,
    updatedAt: now,
  };
}

/** Lo que el perfil cambia en el análisis, el comparador y la marca de tiempo. */
export interface ProfileTuning {
  listen: Partial<ListenConfig>;
  decide: Partial<DecideParams>;
  harmonics: number[];
  latencyMs: number;
  /** Retraso del altavoz al micrófono para la mitigación de la banda: la latencia medida o 40 ms. */
  outputDelayMs: number;
}

/**
 * Traduce el perfil a parámetros. La sensibilidad mueve a la vez el umbral y los márgenes del
 * ADR 0009 (0,5 deja los valores del spike); por debajo de 0,25 exige además dos ventanas.
 */
export function tuningFromProfile(profile: CalibrationProfile): ProfileTuning {
  const s = Math.min(1, Math.max(0, profile.sensitivity));
  const strictness = 1.5 - s;
  return {
    listen: {
      a4Hz: profile.a4Hz,
      gain: profile.gain,
      lowMidi: profile.lowMidi,
      highMidi: profile.highMidi,
      windowMs: profile.windowMs,
      noiseRms: profile.noiseRms,
      noiseFloor: profile.noiseFloor ? Float32Array.from(profile.noiseFloor) : null,
    },
    decide: {
      threshold: DEFAULT_MATCH.threshold - (s - 0.5) * 0.1,
      margin: DEFAULT_MATCH.margin * strictness,
      partialMargin: DEFAULT_MATCH.partialMargin * strictness,
      smoothing: s < 0.25 ? 2 : DEFAULT_DECIDE.smoothing,
      lowMidi: profile.lowMidi,
      highMidi: profile.highMidi,
    },
    harmonics: [...profile.harmonics],
    latencyMs: profile.latencyMs + profile.latencyOffsetMs,
    outputDelayMs: profile.latencyMs > 0 ? profile.latencyMs : 40,
  };
}

// ---------- Medidas de cada paso ----------

/** Paso 3: ganancia para que el acorde fuerte llegue a la mitad del rango, y si satura. */
export function measureLevel(
  frames: readonly Pick<AnalysisFrame, 'peak' | 'sounding'>[],
  currentGain = 1,
): {
  peak: number;
  gain: number;
  clipping: boolean;
  tooQuiet: boolean;
} {
  const peak = Math.max(0, ...frames.filter((frame) => frame.sounding).map((frame) => frame.peak));
  // El pico medido ya incluye la ganancia actual: se vuelve a la señal cruda.
  const raw = peak / currentGain;
  const gain = raw > 0 ? Math.min(8, Math.max(0.5, 0.5 / raw)) : currentGain;
  return { peak, gain: Math.round(gain * 100) / 100, clipping: peak >= 0.98, tooQuiet: raw < 0.01 };
}

/** Paso 4: afinación del La. Mediana de la desviación de las ventanas cuya nota dominante es un La. */
export function measureTuning(
  frames: readonly Pick<AnalysisFrame, 'dominant' | 'dominantCents' | 'sounding'>[],
  currentA4 = 440,
): { a4Hz: number; cents: number; samples: number } | null {
  const cents = frames
    .filter((frame) => frame.sounding && frame.dominant !== null && frame.dominant % 12 === 9)
    .map((frame) => frame.dominantCents as number)
    .filter((value) => Number.isFinite(value))
    .sort((a, b) => a - b);
  if (cents.length < 5) return null;
  const median = cents[Math.floor(cents.length / 2)] as number;
  const a4Hz = currentA4 * 2 ** (median / 1200);
  return {
    a4Hz: Math.round(a4Hz * 10) / 10,
    cents: Math.round(1200 * Math.log2(a4Hz / 440)),
    samples: cents.length,
  };
}

/** Paso 5: pesos de los armónicos con las ventanas de los acordes guiados (o del MIDI). */
export function measureTimbre(
  samples: readonly LabelledChroma[],
  current: readonly number[],
): number[] | null {
  if (samples.length < 8) return null;
  return fitHarmonics(samples, current);
}

/**
 * Paso 6: latencia. Empareja cada clic con el primer ataque detectado entre 100 ms antes y 500 ms
 * después, y devuelve la mediana de los retrasos. Hacen falta cinco parejas.
 */
export function measureLatency(
  clicks: readonly number[],
  onsets: readonly number[],
): {
  latencyMs: number;
  matched: number;
} | null {
  const delays: number[] = [];
  for (const click of clicks) {
    const onset = onsets.find((time) => time >= click - 100 && time <= click + 500);
    if (onset !== undefined) delays.push(onset - click);
  }
  if (delays.length < 5) return null;
  delays.sort((a, b) => a - b);
  return {
    latencyMs: Math.round(delays[Math.floor(delays.length / 2)] as number),
    matched: delays.length,
  };
}
