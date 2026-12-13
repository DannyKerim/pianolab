import {
  DEFAULT_HARMONICS,
  type AnalysisFrame,
  type ListenConfig,
  type ReferenceNote,
} from '../../core/listen';
import { AudioClockBridge } from '../input/clock';
import type { FromWorker, ToWorker } from './protocol';
import workletUrl from './capture.worklet.ts?worker&url';

export type MicStatus =
  /** Sin `getUserMedia`, `AudioWorklet` o `Worker`. */
  | 'unsupported'
  | 'idle'
  | 'requesting'
  | 'listening'
  /** El usuario rechazó el permiso. */
  | 'denied'
  /** No hay micrófono o no se pudo abrir. */
  | 'error';

/** Cómo quedó la captura frente a lo que se pidió (apartado 5.2). */
export interface ConstraintReport {
  /** Valor que aplicó el navegador, o null si no lo informa. */
  echoCancellation: boolean | null;
  noiseSuppression: boolean | null;
  autoGainControl: boolean | null;
  /** Ninguno de los tres filtros quedó activado. */
  respected: boolean;
  /** Nombre del micrófono. */
  label: string;
  sampleRate: number;
}

export interface MicDevice {
  id: string;
  label: string;
}

/** Señal analizada grabada para el conjunto etiquetado (ADR 0011). */
export interface RecordedAudio {
  samples: Int16Array;
  sampleRate: number;
  /** Milisegundos de `performance.now()` de la primera muestra. */
  startMs: number;
}

/**
 * Lo que la fuente `mic` necesita de la captura. Las ventanas llegan con `time` y `onsetTime` ya
 * en milisegundos de `performance.now()` (ADR 0008). Las pruebas usan una implementación simulada.
 */
export interface MicBackend {
  readonly status: MicStatus;
  readonly report: ConstraintReport | null;
  start(deviceId?: string | null): Promise<void>;
  stop(): void;
  configure(config: Partial<ListenConfig>, harmonics?: readonly number[]): void;
  subscribe(listener: (frame: AnalysisFrame) => void): () => void;
  subscribeState(listener: () => void): () => void;
  startRecording(): void;
  stopRecording(): Promise<RecordedAudio | null>;
  devices(): Promise<MicDevice[]>;
  /** Convierte un instante de `performance.now()` al reloj de la captura (s), o null. */
  toCaptureTime(performanceMs: number): number | null;
  /** Notas de la app que suenan por el altavoz, en el reloj de la captura. */
  addReference(notes: ReferenceNote[]): void;
  clearReference(): void;
}

/** Restricciones de captura: los filtros pensados para la voz deforman la música (apartado 5.2). */
export function captureConstraints(deviceId?: string | null): MediaStreamConstraints {
  return {
    audio: {
      ...(deviceId ? { deviceId: { exact: deviceId } } : {}),
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false,
      channelCount: 1,
    },
    video: false,
  };
}

/** Lee lo que el navegador aplicó de verdad. */
export function constraintReport(
  settings: MediaTrackSettings,
  label: string,
  sampleRate: number,
): ConstraintReport {
  const read = (value: unknown) => (typeof value === 'boolean' ? value : null);
  const echoCancellation = read(settings.echoCancellation);
  const noiseSuppression = read(settings.noiseSuppression);
  const autoGainControl = read(settings.autoGainControl);
  return {
    echoCancellation,
    noiseSuppression,
    autoGainControl,
    respected: echoCancellation !== true && noiseSuppression !== true && autoGainControl !== true,
    label,
    sampleRate,
  };
}

/**
 * Captura real: micrófono sin filtros, AudioWorklet que trocea la señal y Worker que la analiza,
 * unidos por un `MessageChannel` (ADR 0010). El hilo principal solo recibe ventanas analizadas.
 */
export class MicCapture implements MicBackend {
  #status: MicStatus;
  #report: ConstraintReport | null = null;
  #stream: MediaStream | null = null;
  #context: AudioContext | null = null;
  #nodes: AudioNode[] = [];
  #worker: Worker | null = null;
  #bridge: AudioClockBridge | null = null;
  /** Diferencia entre los dos relojes mientras el puente no tiene par (contexto sin salida). */
  #fallbackOffset = 0;
  #syncTimer: ReturnType<typeof setInterval> | null = null;
  #config: Partial<ListenConfig> = {};
  #harmonics: readonly number[] = DEFAULT_HARMONICS;
  #listeners = new Set<(frame: AnalysisFrame) => void>();
  #stateListeners = new Set<() => void>();
  #pendingRecording: ((audio: RecordedAudio | null) => void) | null = null;

  constructor() {
    this.#status = MicCapture.isSupported() ? 'idle' : 'unsupported';
  }

  static isSupported(): boolean {
    return (
      typeof navigator !== 'undefined' &&
      typeof navigator.mediaDevices?.getUserMedia === 'function' &&
      typeof AudioContext !== 'undefined' &&
      typeof AudioWorkletNode !== 'undefined' &&
      typeof Worker !== 'undefined'
    );
  }

  get status(): MicStatus {
    return this.#status;
  }

  get report(): ConstraintReport | null {
    return this.#report;
  }

  subscribe(listener: (frame: AnalysisFrame) => void): () => void {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  subscribeState(listener: () => void): () => void {
    this.#stateListeners.add(listener);
    return () => this.#stateListeners.delete(listener);
  }

  #setStatus(status: MicStatus): void {
    this.#status = status;
    for (const listener of this.#stateListeners) listener();
  }

  async devices(): Promise<MicDevice[]> {
    if (!navigator.mediaDevices?.enumerateDevices) return [];
    const list = await navigator.mediaDevices.enumerateDevices();
    return list
      .filter((device) => device.kind === 'audioinput')
      .map((device, index) => ({
        id: device.deviceId,
        label: device.label || `Micrófono ${index + 1}`,
      }));
  }

  async start(deviceId?: string | null): Promise<void> {
    if (this.#status === 'unsupported' || this.#status === 'requesting') return;
    if (this.#status === 'listening') this.stop();
    this.#setStatus('requesting');
    try {
      const stream = await navigator.mediaDevices.getUserMedia(captureConstraints(deviceId));
      this.#stream = stream;
      const context = new AudioContext({ latencyHint: 'interactive' });
      this.#context = context;
      await context.audioWorklet.addModule(workletUrl);
      const track = stream.getAudioTracks()[0];
      this.#report = constraintReport(
        track?.getSettings() ?? {},
        track?.label ?? '',
        context.sampleRate,
      );

      const source = context.createMediaStreamSource(stream);
      const node = new AudioWorkletNode(context, 'pianolab-capture', {
        numberOfInputs: 1,
        numberOfOutputs: 1,
        channelCount: 1,
        channelCountMode: 'explicit',
      });
      // El worklet no produce sonido, pero conectado a la salida el contexto lo procesa siempre.
      const mute = context.createGain();
      mute.gain.value = 0;
      source.connect(node).connect(mute).connect(context.destination);
      this.#nodes = [source, node, mute];

      const worker = new Worker(new URL('./dsp.worker.ts', import.meta.url), { type: 'module' });
      this.#worker = worker;
      worker.onmessage = (event: MessageEvent<FromWorker>) => this.#onWorker(event.data);
      const channel = new MessageChannel();
      node.port.postMessage({ port: channel.port1 }, [channel.port1]);
      this.#post(
        {
          type: 'init',
          port: channel.port2,
          inputRate: context.sampleRate,
          config: this.#config,
          harmonics: this.#harmonics,
        },
        [channel.port2],
      );

      if (context.state === 'suspended') await context.resume();
      this.#bridge = new AudioClockBridge(context);
      this.#fallbackOffset = performance.now() - context.currentTime * 1000;
      this.#bridge.sync();
      this.#syncTimer = setInterval(() => this.#bridge?.sync(), 2000);
      this.#setStatus('listening');
    } catch (error) {
      const name = (error as { name?: string } | null)?.name;
      this.#teardown();
      this.#setStatus(name === 'NotAllowedError' || name === 'SecurityError' ? 'denied' : 'error');
    }
  }

  stop(): void {
    this.#teardown();
    if (this.#status !== 'unsupported') this.#setStatus('idle');
  }

  #teardown(): void {
    if (this.#syncTimer !== null) clearInterval(this.#syncTimer);
    this.#syncTimer = null;
    for (const track of this.#stream?.getTracks() ?? []) track.stop();
    this.#stream = null;
    for (const node of this.#nodes) node.disconnect();
    this.#nodes = [];
    void this.#context?.close();
    this.#context = null;
    this.#worker?.terminate();
    this.#worker = null;
    this.#bridge = null;
    this.#pendingRecording?.(null);
    this.#pendingRecording = null;
  }

  configure(config: Partial<ListenConfig>, harmonics?: readonly number[]): void {
    this.#config = { ...this.#config, ...config };
    if (harmonics) this.#harmonics = harmonics;
    this.#post({ type: 'config', config, ...(harmonics ? { harmonics } : {}) });
  }

  startRecording(): void {
    this.#post({ type: 'record', on: true });
  }

  addReference(notes: ReferenceNote[]): void {
    this.#post({ type: 'reference', notes });
  }

  clearReference(): void {
    this.#post({ type: 'reference-clear' });
  }

  stopRecording(): Promise<RecordedAudio | null> {
    if (!this.#worker) return Promise.resolve(null);
    return new Promise((resolve) => {
      this.#pendingRecording?.(null);
      this.#pendingRecording = resolve;
      this.#post({ type: 'record', on: false });
    });
  }

  toCaptureTime(performanceMs: number): number | null {
    if (!this.#context) return null;
    return (
      this.#bridge?.toAudioTime(performanceMs) ?? (performanceMs - this.#fallbackOffset) / 1000
    );
  }

  #toMs(seconds: number): number {
    return this.#bridge?.toPerformanceMs(seconds) ?? seconds * 1000 + this.#fallbackOffset;
  }

  #post(message: ToWorker, transfer: Transferable[] = []): void {
    this.#worker?.postMessage(message, transfer);
  }

  #onWorker(message: FromWorker): void {
    if (message.type === 'frame') {
      const frame = message.frame;
      frame.time = this.#toMs(frame.time);
      if (frame.onsetTime !== null) frame.onsetTime = this.#toMs(frame.onsetTime);
      for (const listener of this.#listeners) listener(frame);
    } else if (message.type === 'recording') {
      this.#pendingRecording?.({
        samples: message.samples,
        sampleRate: message.sampleRate,
        startMs: this.#toMs(message.startTime),
      });
      this.#pendingRecording = null;
    }
  }
}
