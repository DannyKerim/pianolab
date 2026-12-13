import type { Chord } from '../theory/types';
import {
  DEFAULT_VALIDATION,
  validate,
  type ChordTarget,
  type ValidationOptions,
  type Verdict,
} from './validator';

/**
 * Práctica por manos en el Escenario (Fase 6, #57). Núcleo puro que reutiliza el validador:
 *
 * - `both`: el acorde completo con su bajo escrito, como hasta ahora.
 * - `chord`: solo el acorde (la mano derecha); el bajo escrito no se exige.
 * - `bass`: solo el bajo (la mano izquierda): el escrito tras la barra o, si no hay, la raíz. Se
 *   juzga la nota más grave que suena.
 */
export type PracticePart = 'both' | 'chord' | 'bass';

function pc(midi: number): number {
  return ((midi % 12) + 12) % 12;
}

/** La nota del bajo de un acorde: la escrita tras la barra o la raíz. */
export function bassNote(chord: Chord): { name: string; pitchClass: number } {
  if (chord.bass) return { name: chord.bass.name, pitchClass: chord.bass.pitchClass };
  const root = chord.notes.find((note) => note.role === 'root') ?? chord.notes[0];
  return {
    name: root?.name ?? '',
    pitchClass: root?.pitchClass ?? chord.rootPitchClass,
  };
}

/** Tecla del bajo por debajo de la disposición del acorde (como `bassMidi`, también para la raíz). */
function bassKey(target: ChordTarget, pitchClass: number): number {
  const midi = [...(target.midi ?? [])].sort((a, b) => a - b);
  // Con bajo escrito, la disposición ya lo lleva como nota más grave.
  if (target.chord.bass && midi[0] !== undefined && pc(midi[0]) === pitchClass) return midi[0];
  const lowest = midi[0] ?? 60;
  const key = lowest - 1 - ((lowest - 1 - pitchClass + 120) % 12);
  return key < 36 ? key + 12 : key;
}

/** El bajo escrito no pertenece al acorde (`G/F`): la mano derecha no lo toca. */
function foreignBass(chord: Chord): number | null {
  const bass = chord.bass;
  if (!bass) return null;
  return chord.notes.some((note) => note.pitchClass === bass.pitchClass) ? null : bass.pitchClass;
}

/** Lo que se pide a la parte: el acorde sin bajo escrito o solo la nota del bajo. */
export function partTarget(target: ChordTarget, part: PracticePart): ChordTarget {
  if (part === 'both') return target;
  const chord = target.chord;
  if (part === 'chord') {
    const midi = target.midi ? [...target.midi].sort((a, b) => a - b) : undefined;
    return {
      chord: { ...chord, bass: null },
      ...(target.inversion === undefined ? {} : { inversion: target.inversion }),
      // `buildTargets` pone el bajo escrito como la nota más grave de la disposición.
      ...(midi ? { midi: chord.bass ? midi.slice(1) : midi } : {}),
    };
  }
  const bass = bassNote(chord);
  return {
    chord: { rootPitchClass: bass.pitchClass, quality: chord.quality, notes: [], bass },
    midi: [bassKey(target, bass.pitchClass)],
  };
}

/** Las notas que cuentan para la parte. */
export function partNotes(
  target: ChordTarget,
  notes: readonly number[],
  part: PracticePart,
): number[] {
  const sorted = [...new Set(notes)].sort((a, b) => a - b);
  if (part === 'bass') return sorted.slice(0, 1);
  if (part === 'chord') {
    const foreign = foreignBass(target.chord);
    const lowest = sorted[0];
    // El bajo de la izquierda en un acorde con barra no estorba al juzgar solo el acorde.
    if (foreign !== null && lowest !== undefined && pc(lowest) === foreign) return sorted.slice(1);
  }
  return sorted;
}

/** Veredicto de una parte con las notas que suenan. */
export function validatePart(
  target: ChordTarget,
  notes: readonly number[],
  part: PracticePart,
  options: ValidationOptions = DEFAULT_VALIDATION,
): Verdict {
  return validate(
    partTarget(target, part),
    partNotes(target, notes, part),
    part === 'bass' ? DEFAULT_VALIDATION : options,
  );
}
