import { chordMidiNotes, defaultRootMidi } from './chords';
import type { Chord, ChordMidiNote, ChordNote } from './types';

/** Límites de la mano derecha en la conducción de voces: de Do3 a Sol5. */
export const VOICING_LOW = 48;
export const VOICING_HIGH = 79;
const CENTER = 66;
const OCTAVE_SHIFTS = [0, -12, 12] as const;

const INVERSION_LABELS = [
  'Fundamental',
  '1.ª inversión',
  '2.ª inversión',
  '3.ª inversión',
] as const;

/** Las cuatriadas tienen tres inversiones; triadas, suspendidos y add9 tienen dos (ADR 0004). */
export function maxInversion(chord: Chord): number {
  return chord.notes.some((note) => note.role === 'seventh') ? 3 : 2;
}

export function inversionLabel(inversion: number): string {
  return INVERSION_LABELS[inversion] ?? `${inversion}.ª inversión`;
}

function clampInversion(chord: Chord, inversion: number): number {
  return Math.min(maxInversion(chord), Math.max(0, Math.trunc(inversion)));
}

/**
 * Coloca el acorde en el teclado. La inversión `k` sube una octava las `k` notas más graves del
 * estado fundamental. `octaveShift` mueve todo el acorde en octavas completas. Las notas salen
 * ordenadas de grave a aguda.
 */
export function voiceChord(chord: Chord, inversion = 0, octaveShift = 0): ChordMidiNote[] {
  const notes = chordMidiNotes(chord, defaultRootMidi(chord)).sort((a, b) => a.midi - b.midi);
  for (let step = 0; step < clampInversion(chord, inversion); step++) {
    const lowest = notes.shift() as ChordMidiNote;
    notes.push({ ...lowest, midi: lowest.midi + 12 });
  }
  return notes.map((note) => ({ ...note, midi: note.midi + octaveShift }));
}

/** La nota que sube una octava al pasar de la inversión anterior a esta; null en la fundamental. */
export function raisedNote(chord: Chord, inversion: number): ChordNote | null {
  const k = clampInversion(chord, inversion);
  if (k === 0) return null;
  return [...chord.notes].sort((a, b) => a.semitones - b.semitones)[k - 1] ?? null;
}

/**
 * Movimiento total entre dos disposiciones, en semitonos. Empareja voces respetando el orden de
 * altura; si una tiene más notas que la otra, las sobrantes no cuestan (ADR 0006).
 */
export function voiceMovement(previous: readonly number[], next: readonly number[]): number {
  const a = [...previous].sort((x, y) => x - y);
  const b = [...next].sort((x, y) => x - y);
  const [small, large] = a.length <= b.length ? [a, b] : [b, a];
  // best[i][j]: coste mínimo de emparejar las i primeras notas de `small` con las j primeras de `large`.
  const best = Array.from({ length: small.length + 1 }, (_, i) =>
    Array.from({ length: large.length + 1 }, () => (i === 0 ? 0 : Infinity)),
  );
  for (let i = 1; i <= small.length; i++) {
    for (let j = i; j <= large.length; j++) {
      const skip = best[i]?.[j - 1] ?? Infinity;
      const match =
        (best[i - 1]?.[j - 1] ?? Infinity) + Math.abs((small[i - 1] ?? 0) - (large[j - 1] ?? 0));
      (best[i] as number[])[j] = Math.min(skip, match);
    }
  }
  return best[small.length]?.[large.length] ?? 0;
}

export interface Voicing {
  inversion: number;
  octaveShift: number;
  notes: ChordMidiNote[];
  /** Movimiento total desde la disposición anterior; 0 si no había. */
  movement: number;
}

function inRange(notes: readonly ChordMidiNote[]): boolean {
  const low = notes[0]?.midi ?? 0;
  const high = notes.at(-1)?.midi ?? 0;
  return low >= VOICING_LOW && high <= VOICING_HIGH;
}

function centerDistance(notes: readonly ChordMidiNote[]): number {
  const mean = notes.reduce((sum, note) => sum + note.midi, 0) / notes.length;
  return Math.abs(mean - CENTER);
}

/**
 * Inversión y octava del acorde con menor movimiento total desde la disposición anterior.
 * A igual movimiento gana la inversión más baja, luego la octava sin desplazar y luego la
 * más cercana al centro del teclado. Sin disposición anterior devuelve el estado fundamental.
 */
export function suggestVoicing(chord: Chord, previous: readonly number[] | null): Voicing {
  if (!previous || previous.length === 0) {
    return { inversion: 0, octaveShift: 0, notes: voiceChord(chord), movement: 0 };
  }
  const candidates: Voicing[] = [];
  for (let inversion = 0; inversion <= maxInversion(chord); inversion++) {
    for (const octaveShift of OCTAVE_SHIFTS) {
      const notes = voiceChord(chord, inversion, octaveShift);
      const movement = voiceMovement(
        previous,
        notes.map((note) => note.midi),
      );
      candidates.push({ inversion, octaveShift, notes, movement });
    }
  }
  const pool = candidates.filter((candidate) => inRange(candidate.notes));
  return (pool.length > 0 ? pool : candidates).reduce((best, candidate) =>
    isBetter(candidate, best) ? candidate : best,
  );
}

function isBetter(a: Voicing, b: Voicing): boolean {
  if (a.movement !== b.movement) return a.movement < b.movement;
  if (a.inversion !== b.inversion) return a.inversion < b.inversion;
  if (a.octaveShift !== b.octaveShift) return Math.abs(a.octaveShift) < Math.abs(b.octaveShift);
  return centerDistance(a.notes) < centerDistance(b.notes);
}

/** Conduce las voces de toda una progresión: el primer acorde en fundamental y el resto al más cercano. */
export function voiceLead(chords: readonly Chord[]): Voicing[] {
  const result: Voicing[] = [];
  let previous: number[] | null = null;
  for (const chord of chords) {
    const voicing = suggestVoicing(chord, previous);
    result.push(voicing);
    previous = voicing.notes.map((note) => note.midi);
  }
  return result;
}

/** Disposición de un acorde colocada dentro de una ventana del teclado. */
export interface WindowedVoicing {
  inversion: number;
  /** Notas MIDI de grave a aguda. */
  midi: number[];
}

/**
 * Conduce las voces de una lista de acordes dentro de una ventana del teclado (`low` a `high`
 * incluidos). Cada acorde toma la inversión y la octava que caben en la ventana con menor
 * movimiento desde el anterior; el primero, la inversión más baja que cabe y más cerca del centro.
 * Si un acorde no cabe, se elige la disposición que menos se sale. Los silencios (`null`) no
 * mueven las voces.
 */
export function voiceLeadInWindow(
  chords: readonly (Chord | null)[],
  low: number,
  high: number,
  options: { rootPosition?: boolean } = {},
): (WindowedVoicing | null)[] {
  const center = (low + high) / 2;
  const outside = (midi: readonly number[]) =>
    midi.reduce((sum, note) => sum + Math.max(0, low - note) + Math.max(0, note - high), 0);
  let previous: number[] | null = null;
  return chords.map((chord) => {
    if (!chord) return null;
    let best: (WindowedVoicing & { out: number; movement: number; away: number }) | null = null;
    const top = options.rootPosition ? 0 : maxInversion(chord);
    for (let inversion = 0; inversion <= top; inversion++) {
      for (let octaves = -5; octaves <= 6; octaves++) {
        const midi = voiceChord(chord, inversion, octaves * 12).map((note) => note.midi);
        const out = outside(midi);
        const movement = previous ? voiceMovement(previous, midi) : 0;
        const away = Math.abs(midi.reduce((sum, note) => sum + note, 0) / midi.length - center);
        const better =
          !best ||
          out < best.out ||
          (out === best.out &&
            (movement < best.movement ||
              (movement === best.movement &&
                (inversion < best.inversion ||
                  (inversion === best.inversion && away < best.away)))));
        if (better) best = { inversion, midi, out, movement, away };
      }
    }
    const chosen = best as NonNullable<typeof best>;
    previous = chosen.midi;
    return { inversion: chosen.inversion, midi: chosen.midi };
  });
}
