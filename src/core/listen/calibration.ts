import { HARMONIC_OFFSETS } from './pitch-spectrum';
import { DEFAULT_HARMONICS } from './templates';

/** Una ventana con la verdad conocida: lo que dijo el MIDI o el acorde que se pidió tocar. */
export interface LabelledChroma {
  chroma: ArrayLike<number>;
  /** Clases de nota que sonaban. */
  pitchClasses: readonly number[];
}

/** Columnas de la plantilla: cuánto aporta cada armónico a cada clase de nota. */
function harmonicColumns(pitchClasses: readonly number[], count: number): Float64Array[] {
  return Array.from({ length: count }, (_, h) => {
    const column = new Float64Array(12);
    for (const pc of pitchClasses) {
      const index = (pc + (HARMONIC_OFFSETS[h] ?? 0)) % 12;
      column[index] = (column[index] as number) + 1;
    }
    return column;
  });
}

/**
 * Ajusta los pesos de los armónicos al timbre del piano real (paso 5 de la calibración, o el
 * automático con MIDI). Minimiza por mínimos cuadrados no negativos la distancia entre cada
 * cromagrama normalizado y su plantilla escalada, alternando la escala de cada ventana y los
 * pesos comunes. El primer armónico vale siempre 1 y los pesos no pueden crecer con el orden.
 */
export function fitHarmonics(
  samples: readonly LabelledChroma[],
  initial: readonly number[] = DEFAULT_HARMONICS,
  iterations = 30,
): number[] {
  const count = initial.length;
  const usable = samples.filter((sample) => {
    let sum = 0;
    for (let i = 0; i < 12; i++) sum += (sample.chroma[i] as number) ** 2;
    return sum > 0 && sample.pitchClasses.length > 0;
  });
  if (usable.length === 0) return [...initial];
  const data = usable.map((sample) => {
    let norm = 0;
    for (let i = 0; i < 12; i++) norm += (sample.chroma[i] as number) ** 2;
    norm = Math.sqrt(norm);
    const chroma = Float64Array.from({ length: 12 }, (_, i) => (sample.chroma[i] as number) / norm);
    return { chroma, columns: harmonicColumns(sample.pitchClasses, count) };
  });
  const weights = Float64Array.from(initial);
  for (let iteration = 0; iteration < iterations; iteration++) {
    // Escala de cada ventana con los pesos actuales.
    const scales = data.map(({ chroma, columns }) => {
      let dot = 0;
      let norm = 0;
      for (let k = 0; k < 12; k++) {
        let value = 0;
        for (let h = 0; h < count; h++)
          value += (weights[h] as number) * (columns[h]?.[k] as number);
        dot += value * (chroma[k] as number);
        norm += value * value;
      }
      return norm > 0 ? dot / norm : 0;
    });
    // Ecuaciones normales del ajuste de pesos con las escalas fijas.
    const ata = Array.from({ length: count }, () => new Float64Array(count));
    const atb = new Float64Array(count);
    data.forEach(({ chroma, columns }, f) => {
      const scale = scales[f] as number;
      for (let i = 0; i < count; i++) {
        const ci = columns[i] as Float64Array;
        for (let k = 0; k < 12; k++)
          atb[i] = (atb[i] as number) + scale * (ci[k] as number) * (chroma[k] as number);
        for (let j = 0; j < count; j++) {
          const cj = columns[j] as Float64Array;
          let dot = 0;
          for (let k = 0; k < 12; k++) dot += (ci[k] as number) * (cj[k] as number);
          (ata[i] as Float64Array)[j] =
            ((ata[i] as Float64Array)[j] as number) + scale * scale * dot;
        }
      }
    });
    // Descenso por coordenadas con restricción de no negatividad.
    for (let sweep = 0; sweep < 20; sweep++) {
      for (let i = 0; i < count; i++) {
        const row = ata[i] as Float64Array;
        const diagonal = row[i] as number;
        if (diagonal <= 0) continue;
        let residual = atb[i] as number;
        for (let j = 0; j < count; j++)
          if (j !== i) residual -= (row[j] as number) * (weights[j] as number);
        weights[i] = Math.max(0, residual / diagonal);
      }
    }
    const first = weights[0] as number;
    if (first <= 0) return [...initial];
    for (let h = 0; h < count; h++) weights[h] = (weights[h] as number) / first;
  }
  // Monotonía: un armónico alto no pesa más que uno bajo.
  for (let h = 1; h < count; h++)
    weights[h] = Math.min(weights[h] as number, weights[h - 1] as number);
  return Array.from(weights, (value) => Math.round(value * 1000) / 1000);
}

/** Piso de ruido de la sala (paso 2): media por semitono y nivel RMS de ventanas en silencio. */
export function measureNoise(frames: readonly { pitches: Float32Array; levelDb: number }[]): {
  noiseFloor: Float32Array;
  noiseRms: number;
} {
  const noiseFloor = new Float32Array(128);
  if (frames.length === 0) return { noiseFloor, noiseRms: 0 };
  let energy = 0;
  for (const frame of frames) {
    for (let midi = 0; midi < 128; midi++)
      noiseFloor[midi] =
        (noiseFloor[midi] as number) + (frame.pitches[midi] as number) / frames.length;
    energy += 10 ** (frame.levelDb / 10);
  }
  return { noiseFloor, noiseRms: Math.sqrt(energy / frames.length) };
}
