import { browserClock, type Clock } from '../sequencer';
import type { NoteEvent } from './types';

/** Sesión MIDI grabada. Los eventos llevan `t` en ms desde el primero, de modo que se pueden reproducir tal cual. */
export interface MidiSession {
  id: string;
  /** Instante de la primera nota, en ms desde 1970. */
  startedAt: number;
  /** Dispositivo o dispositivos que la tocaron. */
  device: string;
  durationMs: number;
  events: NoteEvent[];
}

export interface RecorderOptions {
  /** Origen de eventos brutos (un `NoteInputSource`, por ejemplo `MidiInput`). */
  source: { subscribeEvents(listener: (event: NoteEvent) => void): () => void };
  /** Se llama con cada sesión terminada. */
  onsession: (session: MidiSession) => void;
  device?: () => string;
  /** Silencio tras el que la sesión se da por terminada, en ms. */
  idleMs?: number;
  clock?: Clock;
  wallClock?: () => number;
  makeId?: () => string;
}

const DEFAULT_IDLE_MS = 30_000;

/**
 * Graba lo que llega por una entrada de teclas. Una sesión empieza con la primera nota y termina
 * tras un silencio largo, al parar o al llamar a `flush`. Solo se guardan las que tienen alguna nota.
 */
export class SessionRecorder {
  #options: Required<Omit<RecorderOptions, 'source' | 'onsession'>> &
    Pick<RecorderOptions, 'source' | 'onsession'>;
  #off: (() => void) | null = null;
  #events: NoteEvent[] = [];
  #startedAt = 0;
  #device = '';
  #timer: unknown = null;
  /** Pedal pisado ahora, también fuera de una sesión: una sesión que empieza con el pedal abajo lo recuerda. */
  #pedal = false;

  constructor(options: RecorderOptions) {
    this.#options = {
      device: () => 'MIDI',
      idleMs: DEFAULT_IDLE_MS,
      clock: browserClock,
      wallClock: () => Date.now(),
      makeId: () => crypto.randomUUID(),
      ...options,
    };
  }

  get recording(): boolean {
    return this.#off !== null;
  }

  /** Cuántos eventos lleva la sesión en curso. */
  get pending(): number {
    return this.#events.length;
  }

  start(): void {
    if (this.#off) return;
    this.#off = this.#options.source.subscribeEvents((event) => this.#onEvent(event));
  }

  /** Deja de grabar y cierra la sesión en curso. */
  stop(): void {
    this.#off?.();
    this.#off = null;
    this.flush();
  }

  /** Cierra la sesión en curso, si la hay. */
  flush(): void {
    const { clock } = this.#options;
    if (this.#timer !== null) clock.clearTimeout(this.#timer);
    this.#timer = null;
    const events = this.#events;
    this.#events = [];
    if (!events.some((event) => event.kind === 'on')) return;
    const origin = events[0]?.t ?? 0;
    const normalized = events.map((event) => ({ ...event, t: Math.round(event.t - origin) }));
    this.#options.onsession({
      id: this.#options.makeId(),
      startedAt: this.#startedAt,
      device: this.#device,
      durationMs: normalized.at(-1)?.t ?? 0,
      events: normalized,
    });
  }

  #onEvent(event: NoteEvent): void {
    const { clock, idleMs } = this.#options;
    if (event.kind === 'sustain') this.#pedal = event.down;
    if (this.#events.length === 0) {
      // Los "soltar" y el pedal sueltos antes de la primera nota no abren una sesión.
      if (event.kind !== 'on') return;
      this.#startedAt = this.#options.wallClock();
      this.#device = this.#options.device();
      if (this.#pedal) this.#events.push({ t: event.t, kind: 'sustain', down: true });
    }
    this.#events.push(event);
    if (this.#timer !== null) clock.clearTimeout(this.#timer);
    this.#timer = clock.setTimeout(() => this.flush(), idleMs);
  }
}
