import type { InputClock } from './clock';
import { NoteInputSource } from './note-source';
import type { ChordFrame, InputSourceKind, NoteEvent } from './types';

/** Una nota con duración, la forma cómoda de escribir secuencias de prueba. */
export interface SimulatedNote {
  midi: number;
  /** Instante de la pulsación, en ms desde el inicio de la secuencia. */
  at: number;
  /** Cuánto se mantiene pulsada, en ms. */
  duration: number;
  velocity?: number;
}

/** Eventos ordenados por tiempo a partir de notas con duración. */
export function notesToEvents(notes: readonly SimulatedNote[], origin = 0): NoteEvent[] {
  const events: NoteEvent[] = notes.flatMap((note) => [
    { t: origin + note.at, kind: 'on' as const, midi: note.midi, velocity: note.velocity ?? 0.8 },
    { t: origin + note.at + note.duration, kind: 'off' as const, midi: note.midi },
  ]);
  // A igual instante, soltar antes de pulsar: así un legato exacto no deja notas de más.
  const rank = (event: NoteEvent) => (event.kind === 'off' ? 0 : 1);
  return events.sort((a, b) => a.t - b.t || rank(a) - rank(b));
}

/** Acorde de notas simultáneas: pulsa todas en `at` y las suelta tras `duration`. */
export function chordEvents(
  midis: readonly number[],
  at = 0,
  duration = 500,
  origin = 0,
): NoteEvent[] {
  return notesToEvents(
    midis.map((midi) => ({ midi, at, duration })),
    origin,
  );
}

/**
 * Fuente para pruebas y para reproducir sesiones grabadas. `feedAll` entrega todo de golpe con las
 * marcas de tiempo originales; `replay` lo reparte en el tiempo con los temporizadores que se le den.
 */
export class SimulatedInput extends NoteInputSource {
  /** Todos los fotogramas emitidos, en orden. */
  readonly frames: ChordFrame[] = [];

  constructor(kind: InputSourceKind = 'midi', clock?: InputClock) {
    super(kind, clock);
    this.subscribe((frame) => this.frames.push(frame));
  }

  /** Entrega los eventos sin esperar. Devuelve los fotogramas generados. */
  feedAll(events: readonly NoteEvent[]): ChordFrame[] {
    return events.map((event) => this.feed(event));
  }

  /**
   * Reparte los eventos en el tiempo (el primero sale en el siguiente turno). Devuelve una función que cancela lo
   * pendiente. La marca de cada fotograma sigue siendo la del evento, no la del momento de entrega.
   */
  replay(
    events: readonly NoteEvent[],
    schedule: (callback: () => void, delayMs: number) => unknown = setTimeout,
    cancel: (handle: unknown) => void = (handle) =>
      clearTimeout(handle as ReturnType<typeof setTimeout>),
  ): () => void {
    const first = events[0]?.t ?? 0;
    const handles = events.map((event) =>
      schedule(() => this.feed(event), Math.max(0, event.t - first)),
    );
    return () => handles.forEach(cancel);
  }
}
