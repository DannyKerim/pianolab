/**
 * FFT radix 2 iterativa para señales reales. Precalcula giros e inversión de bits una vez por
 * tamaño; `magnitudes` reutiliza los búferes para no crear basura en cada fotograma.
 */
export class FFT {
  readonly size: number;
  readonly #cos: Float64Array;
  readonly #sin: Float64Array;
  readonly #reverse: Uint32Array;
  readonly #re: Float64Array;
  readonly #im: Float64Array;

  constructor(size: number) {
    if (size < 2 || (size & (size - 1)) !== 0) throw new Error(`Tamaño de FFT no válido: ${size}`);
    this.size = size;
    this.#cos = new Float64Array(size / 2);
    this.#sin = new Float64Array(size / 2);
    for (let i = 0; i < size / 2; i++) {
      this.#cos[i] = Math.cos((-2 * Math.PI * i) / size);
      this.#sin[i] = Math.sin((-2 * Math.PI * i) / size);
    }
    const bits = Math.log2(size);
    this.#reverse = new Uint32Array(size);
    for (let i = 0; i < size; i++) {
      let r = 0;
      for (let b = 0; b < bits; b++) r |= ((i >> b) & 1) << (bits - 1 - b);
      this.#reverse[i] = r;
    }
    this.#re = new Float64Array(size);
    this.#im = new Float64Array(size);
  }

  /**
   * Módulo del espectro de `input` (se rellena con ceros hasta `size`). Escribe `size / 2 + 1`
   * valores en `out`.
   */
  magnitudes(input: ArrayLike<number>, out: Float32Array): Float32Array {
    const n = this.size;
    const re = this.#re;
    const im = this.#im;
    const reverse = this.#reverse;
    for (let i = 0; i < n; i++) {
      const j = reverse[i] as number;
      re[j] = i < input.length ? (input[i] as number) : 0;
      im[j] = 0;
    }
    for (let len = 2; len <= n; len <<= 1) {
      const half = len >> 1;
      const step = n / len;
      for (let start = 0; start < n; start += len) {
        for (let k = 0; k < half; k++) {
          const wr = this.#cos[k * step] as number;
          const wi = this.#sin[k * step] as number;
          const a = start + k;
          const b = a + half;
          const xr = (re[b] as number) * wr - (im[b] as number) * wi;
          const xi = (re[b] as number) * wi + (im[b] as number) * wr;
          re[b] = (re[a] as number) - xr;
          im[b] = (im[a] as number) - xi;
          re[a] = (re[a] as number) + xr;
          im[a] = (im[a] as number) + xi;
        }
      }
    }
    for (let k = 0; k <= n / 2; k++) out[k] = Math.hypot(re[k] as number, im[k] as number);
    return out;
  }
}

/**
 * Ventana de Hann de `length` muestras. Con `skew` mayor que 1 el máximo se desplaza hacia las
 * muestras recientes (en `0.5 ** (1 / skew)` de la longitud): el análisis ve antes un ataque nuevo
 * a cambio de algo más de fuga espectral.
 */
export function hann(length: number, skew = 1): Float32Array {
  const taper = new Float32Array(length);
  for (let i = 0; i < length; i++) {
    const x = (i / (length - 1)) ** skew;
    taper[i] = Math.sin(Math.PI * x) ** 2;
  }
  return taper;
}

export function nextPowerOfTwo(value: number): number {
  let size = 1;
  while (size < value) size <<= 1;
  return size;
}
