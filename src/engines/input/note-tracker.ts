import type { ChordFrame, InputSourceKind, NoteEvent } from './types';

/**
 * Convierte eventos de teclas en fotogramas. Lleva la cuenta de las teclas pisadas y del pedal de
 * sustain: con el pedal abajo, una nota soltada sigue sonando hasta que se levanta el pedal.
 */
export class NoteTracker {
  #held = new Map<number, number>();
  #sustained = new Set<number>();
  #sustain = false;
  #velocities = new Map<number, number>();

  /** Aplica un evento y devuelve el fotograma resultante. */
  apply(event: NoteEvent, source: InputSourceKind): ChordFrame {
    let onset = false;
    let attack: number | undefined;
    if (event.kind === 'on') {
      attack = event.midi;
      this.#held.set(event.midi, event.velocity);
      this.#sustained.delete(event.midi);
      this.#velocities.set(event.midi, event.velocity);
      onset = true;
    } else if (event.kind === 'off') {
      if (this.#held.delete(event.midi) && this.#sustain) this.#sustained.add(event.midi);
      else this.#sustained.delete(event.midi);
      if (!this.#sounds(event.midi)) this.#velocities.delete(event.midi);
    } else {
      this.#sustain = event.down;
      if (!event.down) {
        for (const midi of this.#sustained) {
          this.#sustained.delete(midi);
          if (!this.#held.has(midi)) this.#velocities.delete(midi);
        }
      }
    }
    return this.frame(event.t, source, onset, attack);
  }

  /** Fotograma del estado actual sin aplicar ningún evento. */
  frame(t: number, source: InputSourceKind, onset = false, attack?: number): ChordFrame {
    const notes = this.notes();
    return {
      t,
      source,
      notes,
      chroma: null,
      confidence: 1,
      onset,
      ...(attack === undefined ? {} : { attack }),
      velocities: Object.fromEntries(notes.map((midi) => [midi, this.#velocities.get(midi) ?? 1])),
      sustain: this.#sustain,
    };
  }

  #sounds(midi: number): boolean {
    return this.#held.has(midi) || this.#sustained.has(midi);
  }

  /** Notas que suenan ahora, de grave a aguda. */
  notes(): number[] {
    return [...new Set([...this.#held.keys(), ...this.#sustained])].sort((a, b) => a - b);
  }

  /** Eventos que dejarían todo en silencio, para cuando la entrada se corta de golpe. */
  releaseAll(t: number): NoteEvent[] {
    const events: NoteEvent[] = [];
    if (this.#sustain) events.push({ t, kind: 'sustain', down: false });
    for (const midi of [...this.#held.keys()]) events.push({ t, kind: 'off', midi });
    return events;
  }

  get sustain(): boolean {
    return this.#sustain;
  }

  get isSilent(): boolean {
    return this.#held.size === 0 && this.#sustained.size === 0;
  }

  reset(): void {
    this.#held.clear();
    this.#sustained.clear();
    this.#velocities.clear();
    this.#sustain = false;
  }
}
