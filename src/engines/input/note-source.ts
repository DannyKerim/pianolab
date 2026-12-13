import { performanceClock, type InputClock } from './clock';
import { NoteTracker } from './note-tracker';
import type {
  ChordFrame,
  EventListener,
  FrameListener,
  InputSource,
  InputSourceKind,
  NoteEvent,
} from './types';

/**
 * Fuente basada en teclas con pulsar y soltar: toque en pantalla, teclado del ordenador y, por
 * herencia, MIDI y la fuente simulada. Quien la usa llama a `noteOn` y `noteOff`.
 */
export class NoteInputSource implements InputSource {
  readonly kind: InputSourceKind;
  #clock: InputClock;
  #tracker = new NoteTracker();
  #listeners = new Set<FrameListener>();
  #eventListeners = new Set<EventListener>();
  #running = false;

  constructor(kind: InputSourceKind, clock: InputClock = performanceClock) {
    this.kind = kind;
    this.#clock = clock;
  }

  get active(): boolean {
    return this.#running;
  }

  /** Notas que suenan ahora, de grave a aguda. */
  get notes(): readonly number[] {
    return this.#tracker.notes();
  }

  get clock(): InputClock {
    return this.#clock;
  }

  async start(): Promise<void> {
    this.#running = true;
  }

  stop(): void {
    this.#running = false;
    this.releaseAll();
  }

  subscribe(listener: FrameListener): () => void {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  /** Eventos brutos, para grabar sesiones. */
  subscribeEvents(listener: EventListener): () => void {
    this.#eventListeners.add(listener);
    return () => this.#eventListeners.delete(listener);
  }

  noteOn(midi: number, velocity = 1, t = this.#clock.now()): void {
    this.feed({ t, kind: 'on', midi, velocity });
  }

  noteOff(midi: number, t = this.#clock.now()): void {
    this.feed({ t, kind: 'off', midi });
  }

  setSustain(down: boolean, t = this.#clock.now()): void {
    this.feed({ t, kind: 'sustain', down });
  }

  /** Suelta todo lo que suena (pedal incluido). */
  releaseAll(t = this.#clock.now()): void {
    for (const event of this.#tracker.releaseAll(t)) this.feed(event);
  }

  /** Aplica un evento con su propia marca de tiempo y avisa a los oyentes. */
  feed(event: NoteEvent): ChordFrame {
    const frame = this.#tracker.apply(event, this.kind);
    for (const listener of this.#eventListeners) listener(event);
    for (const listener of this.#listeners) listener(frame);
    return frame;
  }
}
