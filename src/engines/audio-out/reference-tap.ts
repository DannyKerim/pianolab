import { planChord } from './plan';
import type { BandSound } from '../../core/song';
import type { AudioOut, AudioStatus, BandTrack, ChordMode, ScheduledEvent } from './types';

/** Una nota que la app acaba de mandar al altavoz. */
export interface PlayedNote {
  midi: number;
  velocity: number;
  /** Milisegundos de `performance.now()` en que empieza. */
  at: number;
  durationMs: number;
  /** Es el clic del metrónomo (se apaga en unos milisegundos). */
  click: boolean;
}

/** Notas del clic del metrónomo (ver `ToneAudioOut.click`). */
export const CLICK_MIDI = { accent: 84, normal: 79 } as const;
/** Una nota mantenida con `noteOn` se da por apagada pasado este tiempo. */
const HELD_MS = 1500;

/**
 * Envuelve el audio de salida y avisa de cada nota que manda al altavoz, para que el micrófono la
 * reste del análisis (mitigación de la banda, apartado 5.5). No cambia lo que suena.
 */
export class ReferenceTap implements AudioOut {
  readonly inner: AudioOut;
  readonly #now: () => number;
  #listeners = new Set<(notes: PlayedNote[]) => void>();

  constructor(inner: AudioOut, now: () => number = () => performance.now()) {
    this.inner = inner;
    this.#now = now;
  }

  /** Avisa de lo que va a sonar. Devuelve la función para cancelar. */
  subscribePlayed(listener: (notes: PlayedNote[]) => void): () => void {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  #emit(notes: PlayedNote[]): void {
    if (notes.length === 0) return;
    for (const listener of this.#listeners) listener(notes);
  }

  get status(): AudioStatus {
    return this.inner.status;
  }

  subscribe(listener: (status: AudioStatus) => void): () => void {
    return this.inner.subscribe(listener);
  }

  prepare(): Promise<void> {
    return this.inner.prepare();
  }

  load(): Promise<void> {
    return this.inner.load();
  }

  noteOn(midi: number, velocity = 0.8): void {
    this.inner.noteOn(midi, velocity);
    this.#emit([{ midi, velocity, at: this.#now(), durationMs: HELD_MS, click: false }]);
  }

  noteOff(midi: number): void {
    this.inner.noteOff(midi);
  }

  playNote(midi: number, durationSeconds = 1.2): void {
    this.inner.playNote(midi, durationSeconds);
    this.#emit([
      { midi, velocity: 0.8, at: this.#now(), durationMs: durationSeconds * 1000, click: false },
    ]);
  }

  playChord(midis: readonly number[], mode: ChordMode = 'block'): void {
    this.inner.playChord(midis, mode);
    const now = this.#now();
    this.#emit(
      planChord(midis, mode).map((note) => ({
        midi: note.midi,
        velocity: 0.8,
        at: now + note.delay * 1000,
        durationMs: note.duration * 1000,
        click: false,
      })),
    );
  }

  click(accent = false): void {
    this.inner.click(accent);
    this.#emit([
      {
        midi: accent ? CLICK_MIDI.accent : CLICK_MIDI.normal,
        velocity: 1,
        at: this.#now(),
        durationMs: 30,
        click: true,
      },
    ]);
  }

  audioTime(): number | null {
    return this.inner.audioTime();
  }

  /**
   * Lo programado se avisa con su hora convertida a `performance.now()`: el instante del reloj de
   * audio menos el actual, sumado a ahora. La batería no se avisa (sin altura, no cambia el cromagrama).
   */
  schedule(events: readonly ScheduledEvent[]): void {
    this.inner.schedule(events);
    const audioNow = this.inner.audioTime();
    if (audioNow === null) return;
    const now = this.#now();
    const notes: PlayedNote[] = [];
    for (const event of events) {
      const at = now + (event.at - audioNow) * 1000;
      if (event.type === 'click') {
        notes.push({
          midi: event.accent ? CLICK_MIDI.accent : CLICK_MIDI.normal,
          velocity: 1,
          at,
          durationMs: 30,
          click: true,
        });
      } else if (event.type === 'note') {
        notes.push({
          midi: event.midi,
          velocity: event.velocity,
          at,
          durationMs: event.duration * 1000,
          click: false,
        });
      }
    }
    this.#emit(notes);
  }

  setBandSound(sound: BandSound): void {
    this.inner.setBandSound(sound);
  }

  setTrackVolume(track: BandTrack, db: number): void {
    this.inner.setTrackVolume(track, db);
  }

  cancelScheduled(): void {
    this.inner.cancelScheduled();
  }

  keepAwake(enabled: boolean, level: 'normal' | 'alto' = 'normal'): void {
    this.inner.keepAwake(enabled, level);
  }

  duck(on: boolean): void {
    this.inner.duck(on);
  }

  stop(): void {
    this.inner.stop();
  }
}
