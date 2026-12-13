import {
  Analyzer,
  Decimator,
  DEFAULT_HARMONICS,
  type AnalysisFrame,
  type ListenConfig,
  type ReferenceNote,
} from '../../core/listen';
import type { CaptureChunk } from './protocol';

/** Grabación máxima del conjunto etiquetado: 60 s (ADR 0011). */
export const MAX_RECORD_SECONDS = 60;

/**
 * Lo que hace el Worker de DSP, sin depender del Worker: diezma los trozos del worklet, los
 * analiza ventana a ventana y, si se pide, guarda la señal analizada. Se prueba sin navegador.
 */
export class DspEngine {
  readonly inputRate: number;
  readonly analysisRate: number;
  readonly #decimator: Decimator;
  readonly #analyzer: Analyzer;
  /** Muestras de entrada recibidas, para saber qué muestra sale del diezmado. */
  #inputCount = 0;
  #recording: Int16Array[] | null = null;
  #recordedSamples = 0;
  #recordStart = 0;

  constructor(
    inputRate: number,
    config: Partial<ListenConfig> = {},
    harmonics = DEFAULT_HARMONICS,
  ) {
    this.inputRate = inputRate;
    this.#decimator = new Decimator(Decimator.factorFor(inputRate));
    this.analysisRate = inputRate / this.#decimator.factor;
    this.#analyzer = new Analyzer({ ...config, sampleRate: this.analysisRate }, harmonics);
  }

  configure(config: Partial<ListenConfig>, harmonics?: readonly number[]): void {
    this.#analyzer.configure({ ...config, sampleRate: this.analysisRate }, harmonics);
  }

  addReference(notes: readonly ReferenceNote[]): void {
    this.#analyzer.addReference(notes);
  }

  clearReference(): void {
    this.#analyzer.clearReference();
  }

  /** Procesa un trozo y devuelve las ventanas completadas. */
  process(chunk: CaptureChunk): AnalysisFrame[] {
    const factor = this.#decimator.factor;
    const first = (factor - (this.#inputCount % factor)) % factor;
    this.#inputCount += chunk.samples.length;
    const decimated = this.#decimator.process(chunk.samples);
    const startTime = chunk.time + (first - this.#decimator.delay) / this.inputRate;
    if (this.#recording) this.#record(decimated, startTime);
    return this.#analyzer.push(decimated, startTime);
  }

  startRecording(): void {
    this.#recording = [];
    this.#recordedSamples = 0;
  }

  /** Termina la grabación y devuelve la señal analizada en PCM de 16 bits, o null si no había. */
  stopRecording(): { samples: Int16Array; sampleRate: number; startTime: number } | null {
    const parts = this.#recording;
    this.#recording = null;
    if (!parts || parts.length === 0) return null;
    const samples = new Int16Array(this.#recordedSamples);
    let offset = 0;
    for (const part of parts) {
      samples.set(part, offset);
      offset += part.length;
    }
    return { samples, sampleRate: this.analysisRate, startTime: this.#recordStart };
  }

  #record(decimated: Float32Array, startTime: number): void {
    const parts = this.#recording as Int16Array[];
    if (parts.length === 0) this.#recordStart = startTime;
    const room = Math.round(MAX_RECORD_SECONDS * this.analysisRate) - this.#recordedSamples;
    if (room <= 0) return;
    const length = Math.min(room, decimated.length);
    const part = new Int16Array(length);
    for (let i = 0; i < length; i++) {
      const value = Math.max(-1, Math.min(1, decimated[i] as number));
      part[i] = Math.round(value * 32767);
    }
    parts.push(part);
    this.#recordedSamples += length;
  }
}
