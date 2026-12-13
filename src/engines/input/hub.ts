import type { Chord } from '../../core/theory/types';
import type { ChordFrame, FrameListener, InputSource, InputSourceKind } from './types';

/** Fuentes cuyas notas son exactas: se suman entre sí. El micrófono estima y va aparte. */
const EXACT: readonly InputSourceKind[] = ['touch', 'pc-keyboard', 'midi'];

/**
 * Une varias entradas en una sola corriente de fotogramas. Las fuentes exactas (toque, teclado
 * del ordenador, MIDI) suman sus notas, de modo que sirven a la vez. El micrófono solo cuenta si no
 * hay un MIDI activo: con un piano digital conectado la verdad es el MIDI y el micrófono queda
 * para aprender en la calibración (apartado 4.3 del plan).
 */
export class InputHub {
  #sources: InputSource[];
  #latest = new Map<InputSourceKind, ChordFrame>();
  #listeners = new Set<FrameListener>();
  #off: (() => void)[] = [];

  constructor(sources: readonly InputSource[]) {
    this.#sources = [...sources];
    for (const source of this.#sources) {
      this.#off.push(source.subscribe((frame) => this.#onFrame(frame)));
    }
  }

  subscribe(listener: FrameListener): () => void {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  /**
   * Avisa a las fuentes que estiman (el micrófono) de qué acordes se esperan: así verifican una
   * hipótesis en lugar de reconocer cualquier acorde (apartado 5.1 del plan).
   */
  expect(chords: readonly Chord[] | null): void {
    for (const source of this.#sources) source.expect?.(chords);
  }

  /** Notas que suenan ahora según todas las fuentes que cuentan. */
  get notes(): number[] {
    return this.#merge();
  }

  dispose(): void {
    for (const off of this.#off) off();
    this.#off = [];
    this.#listeners.clear();
  }

  #midiActive(): boolean {
    return this.#sources.some((source) => source.kind === 'midi' && source.active);
  }

  #merge(): number[] {
    const notes = new Set<number>();
    for (const kind of EXACT)
      for (const note of this.#latest.get(kind)?.notes ?? []) notes.add(note);
    if (!this.#midiActive() && notes.size === 0) {
      for (const note of this.#latest.get('mic')?.notes ?? []) notes.add(note);
    }
    return [...notes].sort((a, b) => a - b);
  }

  #onFrame(frame: ChordFrame) {
    if (frame.source === 'mic' && this.#midiActive()) return;
    this.#latest.set(frame.source, frame);
    const merged: ChordFrame = {
      t: frame.t,
      source: frame.source,
      notes: this.#merge(),
      chroma: frame.chroma,
      confidence: frame.confidence,
      onset: frame.onset,
      ...(frame.attack === undefined ? {} : { attack: frame.attack }),
    };
    for (const listener of this.#listeners) listener(merged);
  }
}
