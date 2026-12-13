import { FFT, hann, nextPowerOfTwo } from './fft';
import { extractNotes } from './notes';
import { OnsetDetector, refineOnset } from './onset';
import { findPeaks, hzToMidi, midiToHz, peaksToPitches, type SpectralPeak } from './pitch-spectrum';
import { ReferenceCanceller, type ReferenceNote } from './reference';
import { DEFAULT_HARMONICS } from './templates';
import { DEFAULT_LISTEN_CONFIG, type AnalysisFrame, type ListenConfig } from './types';

/** Armónicos por encima de la nota más aguda que aún cuentan en el cromagrama. */
const CHROMA_HEADROOM = 36;

/**
 * Análisis de la señal del micrófono, ventana a ventana (apartado 5.2 del plan): Hann y FFT,
 * picos a semitonos con la referencia del La4, piso de ruido, cromagrama, notas con supresión de
 * armónicos y ataques por flujo espectral. Es puro: lo usa el Worker y lo prueban las pruebas con
 * señales sintéticas.
 */
export class Analyzer {
  #config: ListenConfig;
  #harmonics: readonly number[];
  #windowSize = 0;
  #hopSize = 0;
  #fft!: FFT;
  #taper!: Float32Array;
  #frame!: Float32Array;
  #magnitudes!: Float32Array;
  #scale = 1;
  /** Búfer circular con la ventana más un salto. */
  #ring!: Float32Array;
  #write = 0;
  /** Copia lineal del búfer circular, de la muestra más antigua a la más reciente. */
  #linear!: Float32Array;
  /** Muestras válidas en el búfer. */
  #filled = 0;
  #sinceHop = 0;
  /** Instante (s) de la muestra más reciente. */
  #lastTime = 0;
  #peaks: SpectralPeak[] = [];
  #scratch = new Float32Array(128);
  #onsets = new OnsetDetector();
  #reference = new ReferenceCanceller();

  constructor(
    config: Partial<ListenConfig> = {},
    harmonics: readonly number[] = DEFAULT_HARMONICS,
  ) {
    this.#config = { ...DEFAULT_LISTEN_CONFIG, ...config };
    this.#harmonics = harmonics;
    this.#setup();
  }

  get config(): ListenConfig {
    return this.#config;
  }

  /** Cambia parámetros. Si cambian la ventana, el salto o la frecuencia, se vacía el búfer. */
  configure(patch: Partial<ListenConfig>, harmonics?: readonly number[]): void {
    const previous = this.#config;
    this.#config = { ...previous, ...patch };
    if (harmonics) this.#harmonics = harmonics;
    if (
      previous.windowMs !== this.#config.windowMs ||
      previous.hopMs !== this.#config.hopMs ||
      previous.windowSkew !== this.#config.windowSkew ||
      previous.sampleRate !== this.#config.sampleRate
    )
      this.#setup();
  }

  #setup(): void {
    const { sampleRate, windowMs, hopMs } = this.#config;
    this.#windowSize = Math.round((sampleRate * windowMs) / 1000);
    this.#hopSize = Math.max(1, Math.round((sampleRate * hopMs) / 1000));
    this.#fft = new FFT(nextPowerOfTwo(this.#windowSize));
    this.#taper = hann(this.#windowSize, this.#config.windowSkew);
    this.#frame = new Float32Array(this.#windowSize);
    this.#magnitudes = new Float32Array(this.#fft.size / 2 + 1);
    let sum = 0;
    for (const value of this.#taper) sum += value;
    this.#scale = 2 / sum;
    // Ventana más un salto: el ataque se afina en ese tramo.
    this.#ring = new Float32Array(this.#windowSize + this.#hopSize);
    this.#linear = new Float32Array(this.#ring.length);
    this.#write = 0;
    this.#filled = 0;
    this.#sinceHop = 0;
    this.#onsets.reset();
  }

  /** Notas que la app hace sonar por el altavoz (mitigación de la banda). */
  addReference(notes: readonly ReferenceNote[]): void {
    this.#reference.add(notes);
  }

  clearReference(): void {
    this.#reference.clear();
  }

  /** Ganancia aprendida entre el altavoz y el micrófono, o null si aún no ha sonado nada. */
  get coupling(): number | null {
    return this.#reference.coupling;
  }

  reset(): void {
    this.#filled = 0;
    this.#sinceHop = 0;
    this.#onsets.reset();
  }

  /** Muestras por ventana y por salto. */
  get sizes(): { frame: number; hop: number; fft: number } {
    return { frame: this.#windowSize, hop: this.#hopSize, fft: this.#fft.size };
  }

  /**
   * Añade muestras (ya a `sampleRate`) cuya primera suena en `startTime` segundos. Devuelve una
   * ventana analizada por cada salto completado.
   */
  push(samples: ArrayLike<number>, startTime: number): AnalysisFrame[] {
    const frames: AnalysisFrame[] = [];
    const { sampleRate } = this.#config;
    const ring = this.#ring;
    const capacity = ring.length;
    for (let i = 0; i < samples.length; i++) {
      ring[this.#write] = samples[i] as number;
      this.#write = (this.#write + 1) % capacity;
      if (this.#filled < capacity) this.#filled++;
      this.#lastTime = startTime + i / sampleRate;
      this.#sinceHop++;
      if (this.#sinceHop >= this.#hopSize && this.#filled >= this.#windowSize) {
        this.#sinceHop = 0;
        frames.push(this.#analyze());
      }
    }
    return frames;
  }

  #analyze(): AnalysisFrame {
    const config = this.#config;
    const { sampleRate, lowMidi, highMidi, a4Hz, gain } = config;
    const size = this.#windowSize;
    const filled = this.#filled;
    const capacity = this.#ring.length;
    const start = (this.#write - filled + capacity) % capacity;
    for (let i = 0; i < filled; i++) this.#linear[i] = this.#ring[(start + i) % capacity] as number;
    const linear = this.#linear;
    const offset = filled - size;
    let energy = 0;
    let peak = 0;
    for (let i = 0; i < size; i++) {
      const value = (linear[offset + i] as number) * gain;
      energy += value * value;
      peak = Math.max(peak, Math.abs(value));
      this.#frame[i] = value * (this.#taper[i] as number);
    }
    const rms = Math.sqrt(energy / size);
    const levelDb = 20 * Math.log10(rms + 1e-9);
    const sounding = rms > config.noiseRms * 3 && rms > 1e-4;

    this.#fft.magnitudes(this.#frame, this.#magnitudes);
    const binHz = sampleRate / this.#fft.size;
    const maxHz = Math.min(sampleRate * 0.47, midiToHz(highMidi + CHROMA_HEADROOM, a4Hz));
    findPeaks(
      this.#magnitudes,
      binHz,
      this.#scale,
      midiToHz(lowMidi - 0.5, a4Hz),
      maxHz,
      this.#peaks,
    );

    const pitches = peaksToPitches(this.#peaks, a4Hz, new Float32Array(128));
    const reference = this.#reference.apply(pitches, this.#lastTime);
    const noise = config.noiseFloor;
    const compressed = new Float32Array(128);
    for (let midi = 0; midi < 128; midi++) {
      const value = Math.max(0, (pitches[midi] as number) - 2 * (noise?.[midi] ?? 0));
      pitches[midi] = value;
      compressed[midi] = Math.sqrt(value);
    }

    const chroma = new Float32Array(12);
    const chromaTop = Math.min(127, highMidi + CHROMA_HEADROOM);
    if (sounding) {
      for (let midi = lowMidi; midi <= chromaTop; midi++)
        chroma[midi % 12] = (chroma[midi % 12] as number) + (compressed[midi] as number);
    }

    const notes = sounding
      ? extractNotes(compressed, { lowMidi, highMidi, harmonics: this.#harmonics }, this.#scratch)
      : [];

    let dominant: number | null = null;
    let dominantCents: number | null = null;
    if (sounding) {
      let strongest = 0;
      for (const candidate of this.#peaks) {
        const pitch = hzToMidi(candidate.hz, a4Hz);
        const nearest = Math.round(pitch);
        if (nearest < lowMidi || nearest > highMidi || candidate.amplitude <= strongest) continue;
        strongest = candidate.amplitude;
        dominant = nearest;
        dominantCents = (pitch - nearest) * 100;
      }
    }

    const time = this.#lastTime;
    const { flux, onset } = this.#onsets.push(
      compressed,
      lowMidi,
      Math.min(127, highMidi + 24),
      time,
      sounding,
    );
    let onsetTime: number | null = null;
    if (onset) {
      const block = Math.max(8, Math.round(sampleRate * 0.002));
      const index = refineOnset(linear.subarray(0, filled), block);
      onsetTime = time - (filled - 1 - index) / sampleRate;
    }

    return {
      time,
      levelDb,
      peak,
      sounding,
      chroma,
      notes,
      dominant,
      dominantCents,
      flux,
      onset,
      onsetTime,
      pitches,
      reference,
    };
  }
}
