import { HARMONIC_OFFSETS } from './pitch-spectrum';
import { DEFAULT_HARMONICS } from './templates';
import type { NoteCandidate } from './types';

export interface ExtractOptions {
  lowMidi: number;
  highMidi: number;
  harmonics?: readonly number[];
  /** Máximo de notas por ventana. */
  maxNotes?: number;
  /** Una nota nueva debe tener al menos esta fracción de la saliencia de la primera. */
  relative?: number;
  /** Saliencia mínima absoluta. */
  floor?: number;
}

function salienceAt(spectrum: Float32Array, midi: number, harmonics: readonly number[]): number {
  let sum = 0;
  for (let h = 0; h < harmonics.length; h++) {
    const index = midi + (HARMONIC_OFFSETS[h] ?? 0);
    if (index > 127) break;
    sum += (harmonics[h] as number) * (spectrum[index] as number);
  }
  return sum;
}

/**
 * Estima las notas que suenan con supresión iterativa de armónicos: elige la nota de más saliencia
 * (suma ponderada de sus armónicos), resta del espectro la parte que le corresponde y repite. Así
 * la quinta y la tercera que genera cada nota como armónicos 3 y 5 no se toman por notas tocadas.
 * `compressed` es el espectro por semitonos ya comprimido (raíz cuadrada); no se modifica.
 */
export function extractNotes(
  compressed: Float32Array,
  options: ExtractOptions,
  scratch: Float32Array = new Float32Array(128),
): NoteCandidate[] {
  const harmonics = options.harmonics ?? DEFAULT_HARMONICS;
  const maxNotes = options.maxNotes ?? 8;
  const relative = options.relative ?? 0.22;
  const floor = options.floor ?? 1e-3;
  scratch.set(compressed);
  const notes: NoteCandidate[] = [];
  let first = 0;
  while (notes.length < maxNotes) {
    let best = -1;
    let bestSalience = 0;
    for (let midi = options.lowMidi; midi <= options.highMidi; midi++) {
      // Sin fundamental ni octava no hay nota: evita inventar graves con los armónicos de otra.
      if ((scratch[midi] as number) <= 0 && (scratch[midi + 12] ?? 0) <= 0) continue;
      const salience = salienceAt(scratch, midi, harmonics);
      if (salience > bestSalience) {
        bestSalience = salience;
        best = midi;
      }
    }
    if (best < 0 || bestSalience < floor) break;
    if (notes.length === 0) first = bestSalience;
    else if (bestSalience < first * relative) break;
    notes.push({ midi: best, salience: bestSalience });
    // Amplitud de la nota: la mediana de sus primeros parciales divididos por su peso.
    const ratios: number[] = [];
    for (let h = 0; h < 4; h++) {
      const index = best + (HARMONIC_OFFSETS[h] ?? 0);
      const value = scratch[index] ?? 0;
      if (value > 0) ratios.push(value / (harmonics[h] as number));
    }
    ratios.sort((a, b) => a - b);
    const amplitude = ratios[Math.floor(ratios.length / 2)] ?? 0;
    for (let h = 0; h < harmonics.length; h++) {
      const index = best + (HARMONIC_OFFSETS[h] ?? 0);
      if (index > 127) break;
      const own = h === 0 ? Infinity : amplitude * (harmonics[h] as number) * 1.2;
      scratch[index] = Math.max(0, (scratch[index] as number) - own);
    }
  }
  return notes;
}
