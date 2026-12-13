import { formatNote, shortestMovement } from './notes';
import type {
  Chord,
  ChordChange,
  ChordDiff,
  ChordNote,
  ChordRole,
  Notation,
  Triad,
  TriadDiff,
} from './types';

const ROLE_ORDER: ChordRole[] = ['root', 'third', 'fifth', 'seventh', 'ext'];

const FIXED_LABEL: Record<Exclude<ChordRole, 'ext'>, string> = {
  root: 'la raíz',
  third: 'la tercera',
  fifth: 'la quinta',
  seventh: 'la séptima',
};

const EXT_LABEL: Record<string, string> = {
  '2M': 'la segunda',
  '4P': 'la cuarta',
  '9M': 'la novena',
};

/** "la tercera", "la séptima", "la cuarta": el papel de la nota dentro de su acorde. */
export function noteRoleLabel(note: ChordNote): string {
  return note.role === 'ext'
    ? (EXT_LABEL[note.interval] ?? 'la nota añadida')
    : FIXED_LABEL[note.role];
}

/** En un suspendido la segunda o la cuarta ocupan el lugar de la tercera. */
function isSuspension(note: ChordNote): boolean {
  return note.role === 'ext' && (note.interval === '2M' || note.interval === '4P');
}

/**
 * Compara voz por voz (raíz con raíz, tercera con tercera...) y devuelve las que se mueven,
 * entran o salen. En un suspendido, la tercera se empareja con la segunda o la cuarta.
 */
export function diffChords(from: Chord, to: Chord): ChordDiff {
  const before = new Map(from.notes.map((note) => [note.role, note]));
  const after = new Map(to.notes.map((note) => [note.role, note]));
  const changes: ChordChange[] = [];
  const unpairedFrom: ChordNote[] = [];
  const unpairedTo: ChordNote[] = [];

  for (const role of ROLE_ORDER) {
    const a = before.get(role);
    const b = after.get(role);
    if (a && b) {
      if (a.name !== b.name) {
        changes.push({
          role,
          from: a,
          to: b,
          movement: shortestMovement(a.pitchClass, b.pitchClass),
        });
      }
    } else if (a) {
      unpairedFrom.push(a);
    } else if (b) {
      unpairedTo.push(b);
    }
  }

  const removedThird = unpairedFrom.find((note) => note.role === 'third');
  const addedSuspension = unpairedTo.find(isSuspension);
  const removedSuspension = unpairedFrom.find(isSuspension);
  const addedThird = unpairedTo.find((note) => note.role === 'third');
  const pairs: [ChordNote, ChordNote][] = [];
  if (removedThird && addedSuspension) pairs.push([removedThird, addedSuspension]);
  if (removedSuspension && addedThird) pairs.push([removedSuspension, addedThird]);

  for (const [a, b] of pairs) {
    changes.push({
      role: a.role,
      from: a,
      to: b,
      movement: shortestMovement(a.pitchClass, b.pitchClass),
    });
  }
  const paired = new Set(pairs.flat());
  for (const note of unpairedFrom) {
    if (!paired.has(note)) changes.push({ role: note.role, from: note, to: null, movement: 0 });
  }
  for (const note of unpairedTo) {
    if (!paired.has(note)) changes.push({ role: note.role, from: null, to: note, movement: 0 });
  }

  changes.sort((x, y) => ROLE_ORDER.indexOf(x.role) - ROLE_ORDER.indexOf(y.role));
  return { from, to, sameRoot: from.rootPitchClass === to.rootPitchClass, changes };
}

/** Compara dos triadas. Es `diffChords` con los tipos de la Fase 1. */
export function diffTriads(from: Triad, to: Triad): TriadDiff {
  return diffChords(from, to) as TriadDiff;
}

function semitonesText(count: number): string {
  return `${count} ${count === 1 ? 'semitono' : 'semitonos'}`;
}

/**
 * Frase didáctica de un cambio. Con la misma raíz habla de semitonos desde la raíz:
 * "la tercera baja de Mi a Mib: de 4 a 3 semitonos". Con otra raíz habla del movimiento
 * de la voz: "la tercera sube de Mi a Fa: 1 semitono". Si una nota entra o sale lo dice:
 * "entra la séptima: Sib (10 semitonos desde la raíz)".
 */
export function describeChange(change: ChordChange, sameRoot: boolean, notation: Notation): string {
  const { from, to } = change;
  if (from && to) {
    const verb = change.movement < 0 ? 'baja' : 'sube';
    const head = `${noteRoleLabel(from)} ${verb} de ${formatNote(from.name, notation)} a ${formatNote(to.name, notation)}`;
    if (sameRoot) return `${head}: de ${from.semitones} a ${to.semitones} semitonos`;
    return `${head}: ${semitonesText(Math.abs(change.movement))}`;
  }
  if (to) {
    return `entra ${noteRoleLabel(to)}: ${formatNote(to.name, notation)} (${semitonesText(to.semitones)} desde la raíz)`;
  }
  if (from) return `sale ${noteRoleLabel(from)} (${formatNote(from.name, notation)})`;
  return '';
}

/** Explica un cambio de acorde completo, una frase por voz que se mueve. */
export function describeDiff(diff: ChordDiff, notation: Notation): string[] {
  return diff.changes.map((change) => describeChange(change, diff.sameRoot, notation));
}
