export interface Clock {
  /** Milisegundos desde un origen cualquiera; solo importan las diferencias. */
  now(): number;
  setTimeout(callback: () => void, delayMs: number): unknown;
  clearTimeout(handle: unknown): void;
}

export const browserClock: Clock = {
  now: () => performance.now(),
  setTimeout: (callback, delayMs) => setTimeout(callback, delayMs),
  clearTimeout: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
};

export interface SequencerStep {
  /** Duración en pulsos. */
  beats: number;
}

export type StopReason = 'stopped' | 'ended';

export interface SequencerHandlers {
  /** Se llama al empezar cada paso. `loop` cuenta las vueltas completas ya terminadas. */
  onstep(index: number, loop: number): void;
  /** Se llama una vez al parar: `stopped` por `stop()` y `ended` al acabar sin repetir. */
  onstop?(reason: StopReason): void;
}

export interface StartOptions {
  bpm: number;
  loop?: boolean;
  /** Paso por el que empieza. */
  from?: number;
}

export const MIN_BPM = 40;
export const MAX_BPM = 200;

/** Duración de un paso en milisegundos. */
export function stepDuration(beats: number, bpm: number): number {
  return (beats * 60_000) / bpm;
}

/**
 * Secuenciador de pasos con temporizador propio (ADR 0005). Cada paso se programa contra el
 * instante absoluto previsto, de modo que un retraso del temporizador no se acumula. El audio
 * no es asunto suyo: quien lo usa toca el acorde en `onstep` y corta el sonido en `onstop`.
 */
export class Sequencer {
  #handlers: SequencerHandlers;
  #clock: Clock;
  #steps: SequencerStep[] = [];
  #bpm = 100;
  #loop = true;
  #index = 0;
  #loops = 0;
  #stepStart = 0;
  #timer: unknown = null;
  #generation = 0;
  #playing = false;

  constructor(handlers: SequencerHandlers, clock: Clock = browserClock) {
    this.#handlers = handlers;
    this.#clock = clock;
  }

  get playing(): boolean {
    return this.#playing;
  }

  get bpm(): number {
    return this.#bpm;
  }

  start(steps: readonly SequencerStep[], options: StartOptions): void {
    if (steps.length === 0) return;
    this.#cancelTimer();
    this.#generation++;
    this.#steps = steps.map((step) => ({ beats: step.beats }));
    this.#bpm = clampBpm(options.bpm);
    this.#loop = options.loop ?? true;
    this.#index = Math.min(Math.max(0, options.from ?? 0), steps.length - 1);
    this.#loops = 0;
    this.#stepStart = this.#clock.now();
    this.#playing = true;
    this.#fire(this.#generation);
  }

  /** El nuevo tempo vale desde el siguiente paso; el que suena termina como estaba previsto. */
  setBpm(bpm: number): void {
    this.#bpm = clampBpm(bpm);
  }

  setLoop(loop: boolean): void {
    this.#loop = loop;
  }

  stop(): void {
    if (!this.#playing) return;
    this.#cancelTimer();
    this.#generation++;
    this.#playing = false;
    this.#handlers.onstop?.('stopped');
  }

  #cancelTimer() {
    if (this.#timer !== null) this.#clock.clearTimeout(this.#timer);
    this.#timer = null;
  }

  #fire(generation: number) {
    const step = this.#steps[this.#index] as SequencerStep;
    this.#handlers.onstep(this.#index, this.#loops);
    // Un `onstep` puede haber parado o reiniciado el secuenciador.
    if (generation !== this.#generation || !this.#playing) return;
    const duration = stepDuration(step.beats, this.#bpm);
    const due = this.#stepStart + duration;
    this.#timer = this.#clock.setTimeout(
      () => this.#advance(generation, due, duration),
      Math.max(0, due - this.#clock.now()),
    );
  }

  #advance(generation: number, due: number, duration: number) {
    if (generation !== this.#generation) return;
    this.#timer = null;
    const next = this.#index + 1;
    if (next >= this.#steps.length) {
      if (!this.#loop) {
        this.#generation++;
        this.#playing = false;
        this.#handlers.onstop?.('ended');
        return;
      }
      this.#index = 0;
      this.#loops++;
    } else {
      this.#index = next;
    }
    // Si el sistema se quedó dormido más de un paso, se retoma desde ahora en lugar de recuperar.
    this.#stepStart = this.#clock.now() - due > duration ? this.#clock.now() : due;
    this.#fire(generation);
  }
}

function clampBpm(bpm: number): number {
  return Math.min(MAX_BPM, Math.max(MIN_BPM, Math.round(bpm)));
}
