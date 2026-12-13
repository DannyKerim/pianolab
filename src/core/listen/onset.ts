/**
 * Detección de ataques por flujo espectral. Se mide qué parte de la energía de la ventana es
 * nueva respecto a la de `lag` ventanas antes (comparando cada semitono con el máximo de aquella
 * en ±1 semitono, para que un parcial que oscila entre dos vecinos no cuente). Así un acorde que
 * cambia una sola nota y conserva las otras también da ataque, y el apagado de una nota no. El
 * retardo evita que el solape entre ventanas reparta el ataque en aumentos pequeños.
 */
export class OnsetDetector {
  readonly #history: number[] = [];
  readonly #past: Float32Array[] = [];
  #lastOnset = -Infinity;
  #wasAbove = false;
  /** Fracción mínima de energía nueva. */
  readonly threshold: number;
  /** Además, la novedad debe superar la mediana reciente por este factor. */
  readonly ratio: number;
  /** Segundos mínimos entre dos ataques. */
  readonly refractory: number;
  /** Ventanas hacia atrás con las que se compara. */
  readonly lag: number;

  constructor(
    options: { threshold?: number; ratio?: number; refractory?: number; lag?: number } = {},
  ) {
    this.threshold = options.threshold ?? 0.2;
    this.ratio = options.ratio ?? 3;
    this.refractory = options.refractory ?? 0.08;
    this.lag = options.lag ?? 4;
  }

  /** Devuelve la novedad de la ventana (0 a 1) y si hay ataque. `time` en segundos. */
  push(
    compressed: Float32Array,
    lowMidi: number,
    highMidi: number,
    time: number,
    sounding: boolean,
  ): { flux: number; onset: boolean } {
    let added = 0;
    let total = 0;
    let before = 0;
    const previous = this.#past.length >= this.lag ? (this.#past[0] as Float32Array) : null;
    for (let midi = lowMidi; midi <= highMidi; midi++) {
      const now = compressed[midi] as number;
      total += now;
      if (!previous) continue;
      before += previous[midi] as number;
      const near = Math.max(
        previous[midi - 1] ?? 0,
        previous[midi] as number,
        previous[midi + 1] ?? 0,
      );
      if (now > near) added += now - near;
    }
    const slot =
      this.#past.length >= this.lag
        ? (this.#past.shift() as Float32Array)
        : new Float32Array(compressed.length);
    slot.set(compressed);
    this.#past.push(slot);
    // En silencio la novedad es la del ruido, que cambia entero de una ventana a otra: no cuenta.
    const flux = sounding && previous && total > 0 ? added / total : 0;
    const sorted = [...this.#history].sort((a, b) => a - b);
    const median = sorted[Math.floor(sorted.length / 2)] ?? 0;
    this.#history.push(flux);
    if (this.#history.length > 12) this.#history.shift();
    // Al levantar las manos la energía cae y lo poco que sube pesa mucho en proporción: no es ataque.
    const falling = total < before * 0.7;
    const above = sounding && !falling && flux > this.threshold && flux > median * this.ratio;
    const onset = above && !this.#wasAbove && time - this.#lastOnset >= this.refractory;
    this.#wasAbove = above;
    if (onset) this.#lastOnset = time;
    return { flux, onset };
  }

  reset(): void {
    this.#history.length = 0;
    this.#past.length = 0;
    this.#wasAbove = false;
    this.#lastOnset = -Infinity;
  }
}

/**
 * Afina el instante de un ataque con la envolvente de energía en bloques cortos: busca, dentro
 * de `samples`, el bloque donde la energía más crece respecto a los anteriores. Devuelve el índice
 * de la muestra del ataque.
 */
export function refineOnset(samples: Float32Array, blockSize: number): number {
  const blocks = Math.floor(samples.length / blockSize);
  if (blocks < 3) return 0;
  const energy = new Float64Array(blocks);
  for (let b = 0; b < blocks; b++) {
    let sum = 0;
    for (let i = b * blockSize; i < (b + 1) * blockSize; i++) {
      const value = samples[i] as number;
      sum += value * value;
    }
    energy[b] = sum / blockSize + 1e-12;
  }
  let best = 0;
  let bestScore = -Infinity;
  let running = energy[0] as number;
  for (let b = 2; b < blocks; b++) {
    running = 0.7 * running + 0.3 * (energy[b - 2] as number);
    const score = Math.log((energy[b] as number) / running);
    if (score > bestScore) {
      bestScore = score;
      best = b;
    }
  }
  return best * blockSize;
}
