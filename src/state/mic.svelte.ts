import type { DoubtReason } from '../core/listen';
import type { Chord } from '../core/theory/types';
import { MicInput, micSupported } from '../engines/input';
import type { ConstraintReport, MicDevice, MicStatus } from '../engines/listen';

/** Cada cuánto se refresca el indicador de escucha: más a menudo no se ve y ocupa el hilo. */
const INDICATOR_MS = 60;
/** Aciertos con los que se calcula la latencia de detección. */
const LATENCY_SAMPLES = 20;

/** Estado reactivo del micrófono para la UI: estado, avisos e indicador de escucha. */
export class MicState {
  readonly source: MicInput;
  readonly supported: boolean;
  status = $state<MicStatus>('idle');
  report = $state<ConstraintReport | null>(null);
  devices = $state<MicDevice[]>([]);
  // Indicador de escucha (apartado 5.5)
  levelDb = $state(-90);
  peak = $state(0);
  dominant = $state<number | null>(null);
  confidence = $state(0);
  reason = $state<DoubtReason>('silence');
  /** Lo que la app cree que suena cuando no acepta el acorde pedido. */
  heard = $state<Chord | null>(null);
  accepted = $state<boolean | null>(null);
  /**
   * Percentil 95 de la latencia de detección (del ataque a la decisión en el hilo principal) de
   * los últimos aciertos, en ms, o null con menos de cinco. Sirve para medir el criterio de 150 ms
   * en el dispositivo; no incluye el render ni la latencia del micrófono antes del worklet.
   */
  latencyP95 = $state<number | null>(null);
  #lastIndicator = 0;
  #latencies: number[] = [];

  constructor(source?: MicInput) {
    this.source =
      source ??
      new MicInput(async () => {
        const { MicCapture } = await import('../engines/listen/capture');
        return new MicCapture();
      });
    this.supported = source ? true : micSupported();
    this.status = this.supported ? this.source.status : 'unsupported';
    this.source.subscribeState(() => this.#copy());
    this.source.subscribeDecisions((decision, frame) => {
      const now = performance.now();
      if (decision.onset && decision.accepted) this.#recordLatency(now - decision.time);
      if (now - this.#lastIndicator < INDICATOR_MS && decision.reason === this.reason) return;
      this.#lastIndicator = now;
      this.levelDb = decision.levelDb;
      this.peak = frame.peak;
      this.dominant = decision.dominant;
      this.confidence = decision.confidence;
      this.reason = decision.reason;
      this.heard = decision.heard;
      this.accepted = decision.accepted;
    });
  }

  #recordLatency(ms: number): void {
    this.#latencies.push(ms);
    if (this.#latencies.length > LATENCY_SAMPLES) this.#latencies.shift();
    if (this.#latencies.length < 5) return;
    const sorted = [...this.#latencies].sort((a, b) => a - b);
    this.latencyP95 = Math.round(sorted[Math.ceil(sorted.length * 0.95) - 1] as number);
  }

  get listening(): boolean {
    return this.status === 'listening';
  }

  #copy(): void {
    this.status = this.source.status;
    this.report = this.source.backend?.report ?? null;
  }

  /** Empieza a escuchar. Pide el permiso la primera vez. */
  async enable(): Promise<void> {
    if (!this.supported) return;
    await this.source.start();
    this.#copy();
    if (this.listening) await this.refreshDevices();
  }

  disable(): void {
    this.source.stop();
    this.#copy();
    this.levelDb = -90;
    this.dominant = null;
    this.confidence = 0;
    this.reason = 'silence';
    this.heard = null;
    this.accepted = null;
  }

  async refreshDevices(): Promise<void> {
    this.devices = (await this.source.backend?.devices()) ?? [];
  }
}

export const mic = new MicState();
