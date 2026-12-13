import {
  Analyzer,
  type AnalysisFrame,
  type ListenConfig,
  type ReferenceNote,
} from '../../src/core/listen';
import type {
  ConstraintReport,
  MicBackend,
  MicDevice,
  MicStatus,
  RecordedAudio,
} from '../../src/engines/listen/capture';
import { RENDER_RATE } from './piano-render';

/**
 * Captura simulada: en lugar del micrófono, analiza la señal que se le entrega con el mismo
 * `Analyzer` que el Worker. Las marcas salen en ms, como las de la captura real.
 */
export class FakeMicBackend implements MicBackend {
  status: MicStatus = 'idle';
  report: ConstraintReport | null = null;
  startError: MicStatus | null = null;
  analyzer = new Analyzer({ sampleRate: RENDER_RATE });
  recording: Float32Array[] | null = null;
  recordedStart = 0;
  configured: Partial<ListenConfig>[] = [];
  harmonics: (readonly number[] | undefined)[] = [];
  /** Desfase entre el reloj de la captura (s) y `performance.now()` (ms). */
  offsetMs = 0;
  #listeners = new Set<(frame: AnalysisFrame) => void>();
  #stateListeners = new Set<() => void>();

  async start(): Promise<void> {
    this.status = this.startError ?? 'listening';
    this.report = {
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false,
      respected: true,
      label: 'Micrófono de prueba',
      sampleRate: RENDER_RATE,
    };
    this.#notify();
  }

  stop(): void {
    this.status = 'idle';
    this.#notify();
  }

  configure(config: Partial<ListenConfig>, harmonics?: readonly number[]): void {
    this.configured.push(config);
    this.harmonics.push(harmonics);
    this.analyzer.configure(config, harmonics);
  }

  subscribe(listener: (frame: AnalysisFrame) => void): () => void {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  subscribeState(listener: () => void): () => void {
    this.#stateListeners.add(listener);
    return () => this.#stateListeners.delete(listener);
  }

  #notify(): void {
    for (const listener of this.#stateListeners) listener();
  }

  startRecording(): void {
    this.recording = [];
  }

  async stopRecording(): Promise<RecordedAudio | null> {
    const parts = this.recording;
    this.recording = null;
    if (!parts) return null;
    const length = parts.reduce((sum, part) => sum + part.length, 0);
    const samples = new Int16Array(length);
    let offset = 0;
    for (const part of parts) {
      for (let i = 0; i < part.length; i++)
        samples[offset + i] = Math.round(Math.max(-1, Math.min(1, part[i] as number)) * 32767);
      offset += part.length;
    }
    return { samples, sampleRate: RENDER_RATE, startMs: this.recordedStart * 1000 + this.offsetMs };
  }

  async devices(): Promise<MicDevice[]> {
    return [
      { id: 'interno', label: 'Micrófono interno' },
      { id: 'usb', label: 'Micrófono USB' },
    ];
  }

  references: ReferenceNote[] = [];

  addReference(notes: ReferenceNote[]): void {
    this.references.push(...notes);
    this.analyzer.addReference(notes);
  }

  clearReference(): void {
    this.references = [];
    this.analyzer.clearReference();
  }

  toCaptureTime(performanceMs: number): number | null {
    return (performanceMs - this.offsetMs) / 1000;
  }

  /** Analiza `signal` (a 16 kHz) que empieza en `startSeconds` del reloj de la captura. */
  play(signal: Float32Array, startSeconds = 0): AnalysisFrame[] {
    const frames: AnalysisFrame[] = [];
    const chunk = 171;
    for (let offset = 0; offset < signal.length; offset += chunk) {
      const part = signal.subarray(offset, offset + chunk);
      const time = startSeconds + offset / RENDER_RATE;
      if (this.recording) {
        if (this.recording.length === 0) this.recordedStart = time;
        this.recording.push(Float32Array.from(part));
      }
      for (const frame of this.analyzer.push(part, time)) {
        frame.time = frame.time * 1000 + this.offsetMs;
        if (frame.onsetTime !== null) frame.onsetTime = frame.onsetTime * 1000 + this.offsetMs;
        frames.push(frame);
        for (const listener of this.#listeners) listener(frame);
      }
    }
    return frames;
  }
}
