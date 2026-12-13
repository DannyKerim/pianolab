/** Utilidades de frecuencia y espectro por semitonos. */

export function midiToHz(midi: number, a4Hz = 440): number {
  return a4Hz * 2 ** ((midi - 69) / 12);
}

export function hzToMidi(hz: number, a4Hz = 440): number {
  return 69 + 12 * Math.log2(hz / a4Hz);
}

/** Desplazamiento en semitonos (redondeado) del armónico `h` respecto a la fundamental. */
export const HARMONIC_OFFSETS = [0, 12, 19, 24, 28, 31, 34, 36] as const;

export interface SpectralPeak {
  /** Frecuencia refinada por interpolación parabólica, en Hz. */
  hz: number;
  /** Amplitud lineal estimada del parcial. */
  amplitude: number;
}

/**
 * Picos del espectro de módulo. Descarta los lóbulos laterales de la ventana: un pico tiene que
 * superar en 25 dB a lo que queda por debajo de sus vecinos más fuertes en ±4 bins.
 */
export function findPeaks(
  magnitudes: Float32Array,
  binHz: number,
  scale: number,
  minHz: number,
  maxHz: number,
  out: SpectralPeak[] = [],
): SpectralPeak[] {
  out.length = 0;
  const first = Math.max(2, Math.floor(minHz / binHz));
  const last = Math.min(magnitudes.length - 3, Math.ceil(maxHz / binHz));
  for (let k = first; k <= last; k++) {
    const m = magnitudes[k] as number;
    if (m <= (magnitudes[k - 1] as number) || m < (magnitudes[k + 1] as number)) continue;
    let neighbour = 0;
    for (let j = k - 4; j <= k + 4; j++) {
      if (j === k || j < 0 || j >= magnitudes.length) continue;
      const v = magnitudes[j] as number;
      if (v > m) neighbour = Math.max(neighbour, v);
    }
    // Un vecino más fuerte a menos de 4 bins con 25 dB más: es un lóbulo lateral.
    if (neighbour > m * 17.8) continue;
    const a = Math.log((magnitudes[k - 1] as number) + 1e-12);
    const b = Math.log(m + 1e-12);
    const c = Math.log((magnitudes[k + 1] as number) + 1e-12);
    const denominator = a - 2 * b + c;
    const delta = denominator === 0 ? 0 : (0.5 * (a - c)) / denominator;
    const amplitude = Math.exp(b - 0.25 * (a - c) * delta) * scale;
    out.push({ hz: (k + delta) * binHz, amplitude });
  }
  return out;
}

/**
 * Reparte cada pico en su semitono más próximo (y una parte en el vecino si cae entre dos).
 * Escribe energías por nota MIDI en `out` (128 valores).
 */
export function peaksToPitches(
  peaks: readonly SpectralPeak[],
  a4Hz: number,
  out: Float32Array,
): Float32Array {
  out.fill(0);
  for (const peak of peaks) {
    const pitch = hzToMidi(peak.hz, a4Hz);
    const nearest = Math.round(pitch);
    if (nearest < 0 || nearest > 127) continue;
    const deviation = pitch - nearest;
    const share = Math.cos((Math.PI * deviation) / 2) ** 2;
    out[nearest] = (out[nearest] as number) + peak.amplitude * share;
    const other = nearest + Math.sign(deviation);
    if (other >= 0 && other <= 127 && deviation !== 0)
      out[other] = (out[other] as number) + peak.amplitude * (1 - share);
  }
  return out;
}
