/**
 * Diezma la señal del micrófono por un factor entero con un filtro FIR paso bajo (sinc con ventana
 * de Blackman). El análisis no necesita más de 8 kHz de ancho de banda y así la FFT es tres veces
 * más pequeña con la misma resolución en frecuencia.
 */
export class Decimator {
  readonly factor: number;
  readonly #taps: Float32Array;
  readonly #history: Float32Array;
  #phase = 0;
  #pos = 0;

  constructor(factor: number, taps = 96) {
    this.factor = Math.max(1, Math.floor(factor));
    const count = this.factor === 1 ? 1 : taps | 1;
    this.#taps = new Float32Array(count);
    if (this.factor === 1) this.#taps[0] = 1;
    else {
      const cutoff = 0.45 / this.factor;
      const mid = (count - 1) / 2;
      let sum = 0;
      for (let i = 0; i < count; i++) {
        const x = i - mid;
        const sinc = x === 0 ? 2 * cutoff : Math.sin(2 * Math.PI * cutoff * x) / (Math.PI * x);
        const blackman =
          0.42 -
          0.5 * Math.cos((2 * Math.PI * i) / (count - 1)) +
          0.08 * Math.cos((4 * Math.PI * i) / (count - 1));
        this.#taps[i] = sinc * blackman;
        sum += sinc * blackman;
      }
      for (let i = 0; i < count; i++) this.#taps[i] = (this.#taps[i] as number) / sum;
    }
    this.#history = new Float32Array(count);
  }

  /** Factor adecuado para llevar `sampleRate` a 16 kHz o algo más. */
  static factorFor(sampleRate: number, target = 16_000): number {
    return Math.max(1, Math.floor(sampleRate / target));
  }

  /** Filtra `input` y devuelve una muestra de cada `factor`. */
  process(input: ArrayLike<number>): Float32Array {
    const taps = this.#taps;
    const history = this.#history;
    const count = taps.length;
    const out = new Float32Array(Math.ceil((input.length + this.#phase) / this.factor));
    let written = 0;
    for (let i = 0; i < input.length; i++) {
      history[this.#pos] = input[i] as number;
      this.#pos = (this.#pos + 1) % count;
      if (this.#phase === 0) {
        let acc = 0;
        for (let k = 0; k < count; k++)
          acc += (taps[k] as number) * (history[(this.#pos + k) % count] as number);
        out[written++] = acc;
      }
      this.#phase = (this.#phase + 1) % this.factor;
    }
    return out.subarray(0, written);
  }

  /** Retardo del filtro en muestras de entrada. */
  get delay(): number {
    return (this.#taps.length - 1) / 2;
  }
}
