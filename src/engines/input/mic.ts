import {
  ChordDecider,
  type AnalysisFrame,
  type DecideParams,
  type ListenConfig,
  type ListenDecision,
} from '../../core/listen';
import type { Chord } from '../../core/theory/types';
import type { PlayedNote } from '../audio-out/reference-tap';
import type { MicBackend, MicStatus } from '../listen/capture';
import type { ChordFrame, FrameListener, InputSource } from './types';

/** El navegador ofrece lo necesario para escuchar (sin cargar el módulo de captura). */
export function micSupported(): boolean {
  return (
    typeof navigator !== 'undefined' &&
    typeof navigator.mediaDevices?.getUserMedia === 'function' &&
    typeof AudioContext !== 'undefined' &&
    typeof AudioWorkletNode !== 'undefined' &&
    typeof Worker !== 'undefined'
  );
}

export interface MicTuning {
  /** Parámetros del comparador y el suavizado. */
  decide?: Partial<DecideParams>;
  /** Parámetros del análisis, que se pasan al Worker. */
  listen?: Partial<ListenConfig>;
  harmonics?: readonly number[];
  /** Latencia que se resta a cada marca de tiempo (medida en la calibración más la manual), en ms. */
  latencyMs?: number;
  /** Retraso entre mandar una nota al altavoz y oírla en el micrófono, en ms. */
  outputDelayMs?: number;
}

type DecisionListener = (decision: ListenDecision, frame: AnalysisFrame) => void;

/**
 * Entrada por micrófono (Fase 4). Recibe las ventanas analizadas de la captura, las compara con
 * el acorde esperado (`expect`) y emite un `ChordFrame` cuando cambian las notas estimadas, con la
 * marca de tiempo del ataque ya corregida por la latencia (ADR 0008). La captura se crea al
 * arrancar, para no cargar el Worker ni pedir permiso hasta que el usuario lo decide.
 */
export class MicInput implements InputSource {
  readonly kind = 'mic' as const;
  readonly #createBackend: () => MicBackend | Promise<MicBackend>;
  #backend: MicBackend | null = null;
  #decider = new ChordDecider();
  #latencyMs = 0;
  #tuning: MicTuning = {};
  #deviceId: string | null = null;
  #notes: number[] = [];
  #listeners = new Set<FrameListener>();
  #decisionListeners = new Set<DecisionListener>();
  #stateListeners = new Set<() => void>();
  #off: (() => void)[] = [];

  constructor(createBackend: () => MicBackend | Promise<MicBackend>) {
    this.#createBackend = createBackend;
  }

  get status(): MicStatus {
    return this.#backend?.status ?? (micSupported() ? 'idle' : 'unsupported');
  }

  get active(): boolean {
    return this.#backend?.status === 'listening';
  }

  get backend(): MicBackend | null {
    return this.#backend;
  }

  /** Notas estimadas que suenan ahora. */
  get notes(): readonly number[] {
    return this.#notes;
  }

  get deviceId(): string | null {
    return this.#deviceId;
  }

  /** Micrófono que se usará al arrancar (null: el del sistema). Si ya escucha, se reinicia. */
  async setDevice(id: string | null): Promise<void> {
    if (id === this.#deviceId) return;
    this.#deviceId = id;
    if (this.active) await this.start();
  }

  async start(): Promise<void> {
    if (!this.#backend) {
      this.#backend = await this.#createBackend();
      this.#off.push(this.#backend.subscribe((frame) => this.#onFrame(frame)));
      this.#off.push(this.#backend.subscribeState(() => this.#notify()));
      this.#applyTuning();
    }
    this.#decider.reset();
    await this.#backend.start(this.#deviceId);
    this.#notify();
  }

  stop(): void {
    this.#backend?.stop();
    this.#decider.reset();
    if (this.#notes.length > 0) {
      this.#notes = [];
      this.#emit({ t: performance.now(), notes: [], confidence: 0, onset: false, chroma: null });
    }
    this.#notify();
  }

  dispose(): void {
    this.stop();
    for (const off of this.#off) off();
    this.#off = [];
  }

  /** Acordes que se esperan ahora (verificación de hipótesis); null para reconocer libremente. */
  expect(chords: readonly Chord[] | null): void {
    this.#decider.expect(chords);
  }

  configure(tuning: MicTuning): void {
    this.#tuning = { ...this.#tuning, ...tuning };
    this.#applyTuning();
  }

  get tuning(): MicTuning {
    return this.#tuning;
  }

  #applyTuning(): void {
    const { decide, listen, harmonics, latencyMs } = this.#tuning;
    if (latencyMs !== undefined) this.#latencyMs = latencyMs;
    if (decide || harmonics || listen) {
      this.#decider.configure({
        ...decide,
        ...(harmonics ? { harmonics } : {}),
        ...(listen?.lowMidi !== undefined ? { lowMidi: listen.lowMidi } : {}),
        ...(listen?.highMidi !== undefined ? { highMidi: listen.highMidi } : {}),
      });
    }
    if (this.#backend && (listen || harmonics)) this.#backend.configure(listen ?? {}, harmonics);
  }

  subscribe(listener: FrameListener): () => void {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  /** Cada decisión con su ventana, para el indicador de escucha y la calibración. */
  subscribeDecisions(listener: DecisionListener): () => void {
    this.#decisionListeners.add(listener);
    return () => this.#decisionListeners.delete(listener);
  }

  subscribeState(listener: () => void): () => void {
    this.#stateListeners.add(listener);
    return () => this.#stateListeners.delete(listener);
  }

  #notify(): void {
    for (const listener of this.#stateListeners) listener();
  }

  /**
   * Avisa de notas que la app manda al altavoz para restarlas del análisis. Llegan al micrófono
   * con la latencia de salida más la de entrada: la medida en la calibración, o 40 ms sin medir.
   */
  addReference(notes: readonly PlayedNote[]): void {
    const backend = this.#backend;
    if (!backend || !this.active) return;
    const delay = this.#tuning.outputDelayMs ?? 40;
    const converted = notes.flatMap((note) => {
      const start = backend.toCaptureTime(note.at + delay);
      if (start === null) return [];
      return [
        {
          midi: note.midi,
          start,
          end: start + note.durationMs / 1000,
          velocity: note.velocity,
          decay: note.click ? 0.04 : 1.2,
        },
      ];
    });
    if (converted.length > 0) backend.addReference(converted);
  }

  clearReference(): void {
    this.#backend?.clearReference();
  }

  /** Entrega una ventana como si llegara de la captura (pruebas y regresión). */
  push(frame: AnalysisFrame): void {
    this.#onFrame(frame);
  }

  #onFrame(frame: AnalysisFrame): void {
    const decision = this.#decider.push(frame);
    for (const listener of this.#decisionListeners) listener(decision, frame);
    if (!decision.changed && !decision.onset) return;
    this.#notes = decision.notes;
    this.#emit({
      t: decision.time - this.#latencyMs,
      notes: decision.notes,
      confidence: decision.confidence,
      onset: decision.onset,
      chroma: Array.from(frame.chroma),
    });
  }

  #emit(part: Pick<ChordFrame, 't' | 'notes' | 'confidence' | 'onset' | 'chroma'>): void {
    const frame: ChordFrame = { source: 'mic', ...part };
    for (const listener of this.#listeners) listener(frame);
  }
}
