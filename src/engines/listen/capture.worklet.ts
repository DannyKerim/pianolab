/**
 * AudioWorklet de captura (ADR 0010): junta los bloques de 128 muestras del micrófono en trozos de
 * 256 y los pasa al Worker por el puerto que recibe al arrancar, sin pasar por el hilo principal.
 */

declare class AudioWorkletProcessor {
  readonly port: MessagePort;
}
declare function registerProcessor(name: string, processor: unknown): void;
declare const currentFrame: number;
declare const sampleRate: number;

const CHUNK = 256;

class CaptureProcessor extends AudioWorkletProcessor {
  #target: MessagePort | null = null;
  #buffer = new Float32Array(CHUNK);
  #filled = 0;
  #start = 0;

  constructor() {
    super();
    this.port.onmessage = (event: MessageEvent<{ port?: MessagePort }>) => {
      if (event.data.port) this.#target = event.data.port;
    };
  }

  process(inputs: Float32Array[][]): boolean {
    const channel = inputs[0]?.[0];
    if (!channel || !this.#target) return true;
    for (let i = 0; i < channel.length; i++) {
      if (this.#filled === 0) this.#start = (currentFrame + i) / sampleRate;
      this.#buffer[this.#filled++] = channel[i] as number;
      if (this.#filled === CHUNK) {
        const samples = this.#buffer;
        this.#target.postMessage({ samples, time: this.#start }, [samples.buffer]);
        this.#buffer = new Float32Array(CHUNK);
        this.#filled = 0;
      }
    }
    return true;
  }
}

registerProcessor('pianolab-capture', CaptureProcessor);
