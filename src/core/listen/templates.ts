import { HARMONIC_OFFSETS } from './pitch-spectrum';

/**
 * Peso de cada armónico (del 1 al 8) en el cromagrama comprimido. Son los que dio el ajuste sobre
 * los samples del piano de la app en el spike (ADR 0009); la calibración de timbre los adapta a
 * cada piano real.
 */
export const DEFAULT_HARMONICS: readonly number[] = [1, 0.6, 0.14, 0.14, 0.14, 0.08, 0.08, 0.05];

/** Plantilla de 12 clases de un conjunto de clases de nota con sus armónicos, de norma 1. */
export function chordTemplate(
  pitchClasses: readonly number[],
  harmonics: readonly number[] = DEFAULT_HARMONICS,
): Float32Array {
  const template = new Float32Array(12);
  for (const pc of pitchClasses) {
    harmonics.forEach((weight, h) => {
      const index = (pc + (HARMONIC_OFFSETS[h] ?? 0)) % 12;
      template[index] = (template[index] as number) + weight;
    });
  }
  return normalize(template);
}

export function normalize(vector: Float32Array): Float32Array {
  let sum = 0;
  for (const value of vector) sum += value * value;
  const norm = Math.sqrt(sum);
  if (norm > 0) for (let i = 0; i < vector.length; i++) vector[i] = (vector[i] as number) / norm;
  return vector;
}

/** Similitud coseno entre dos vectores de 12 clases. */
export function cosine(a: ArrayLike<number>, b: ArrayLike<number>): number {
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < 12; i++) {
    const x = a[i] as number;
    const y = b[i] as number;
    dot += x * y;
    na += x * x;
    nb += y * y;
  }
  return na === 0 || nb === 0 ? 0 : dot / Math.sqrt(na * nb);
}
