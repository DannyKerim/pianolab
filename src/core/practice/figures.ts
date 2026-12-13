import type { ChordEvent } from '../song/types';
import type { Hand } from './kpi';
import type { ChordTarget } from './validator';

/**
 * Práctica con figuras en las manos (ADR 0029): se valida por acorde, acumulando las notas de un
 * arpegio, y las notas sueltas escritas (una melodía) no cuentan como sobrantes.
 */

function pc(midi: number): number {
  return ((midi % 12) + 12) % 12;
}

/** Sin figuras: ningún acorde acumula. */
export const NO_FIGURE_SPANS: ReadonlyMap<number, ReadonlySet<number>> = new Map();

/**
 * Acordes de la canción en cuyo tramo alguna mano toca una figura, cada uno con las clases de
 * nota sueltas que esas figuras escriben (vacío si solo hay arpegios o patrones).
 */
export function figureSpans(
  events: readonly ChordEvent[],
  hands: Record<Hand, readonly ChordEvent[]>,
): Map<number, Set<number>> {
  const spans = new Map<number, Set<number>>();
  for (const hand of ['right', 'left'] as const) {
    for (const event of hands[hand]) {
      const figure = event.figure;
      if (!figure) continue;
      const end = event.startBeat + event.beats;
      events.forEach((main, index) => {
        if (main.startBeat >= end - 1e-9 || main.startBeat + main.beats <= event.startBeat + 1e-9)
          return;
        const allowed = spans.get(index) ?? new Set<number>();
        if (figure.kind === 'notes') for (const note of figure.notes) allowed.add(pc(note.midi));
        spans.set(index, allowed);
      });
    }
  }
  return spans;
}

/** Objetivos de las notas sueltas de cada mano: no son acordes y no se piden al micrófono. */
export function noteTargets(
  hands: Record<Hand, readonly ChordEvent[]>,
  targets: Record<Hand, readonly (ChordTarget | null)[]>,
): Set<ChordTarget> {
  const set = new Set<ChordTarget>();
  for (const hand of ['right', 'left'] as const) {
    hands[hand].forEach((event, index) => {
      const target = targets[hand][index];
      if (event.figure?.kind === 'notes' && target) set.add(target);
    });
  }
  return set;
}

/**
 * Quita de lo tocado las notas que la melodía escrita permite en el tramo de un acorde, salvo
 * las que son del propio acorde.
 */
export function withoutMelody(
  target: ChordTarget,
  notes: readonly number[],
  allowed: ReadonlySet<number> | undefined,
): readonly number[] {
  if (!allowed || allowed.size === 0) return notes;
  const own = new Set(target.chord.notes.map((note) => note.pitchClass));
  if (target.chord.bass) own.add(target.chord.bass.pitchClass);
  return notes.filter((midi) => own.has(pc(midi)) || !allowed.has(pc(midi)));
}

/**
 * Notas que se van tocando durante un acorde con figura: se suman desde que empieza y recuerdan
 * el primer ataque, que es el que cuenta para la puntualidad.
 */
export class NoteAccumulator {
  #notes = new Set<number>();
  #anchor: number | null = null;
  #active = false;

  /** Empieza de nuevo; si `active`, las notas que ya suenan cuentan. */
  reset(active: boolean, sounding: readonly number[] = []): void {
    this.#active = active;
    this.#notes = new Set(active ? sounding : []);
    this.#anchor = null;
  }

  get active(): boolean {
    return this.#active;
  }

  get anchor(): number | null {
    return this.#anchor;
  }

  add(notes: readonly number[], t: number, onset: boolean): void {
    if (!this.#active) return;
    for (const midi of notes) this.#notes.add(midi);
    if (onset && this.#anchor === null) this.#anchor = t;
  }

  /** Lo acumulado, de grave a aguda. */
  notes(): number[] {
    return [...this.#notes].sort((a, b) => a - b);
  }
}
