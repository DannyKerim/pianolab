import { pitchClassOf } from '../theory/notes';
import type { Chord, ChordNote } from '../theory/types';
import type { TimeSignature } from './types';

/**
 * Figuras de la parte de una mano (ADR 0029). Un acorde de `{start_of_right}` o `{start_of_left}`
 * puede tocarse en bloque (lo de siempre), con un patrón que recorre su disposición (arpegio,
 * Alberti, bajo y acorde, acorde repetido) o como notas sueltas escritas con su octava.
 */

/** Patrones que recorren las notas del acorde colocado en la octava de la mano. */
export type FigurePattern = 'arpUp' | 'arpDown' | 'arpUpDown' | 'alberti' | 'bassChord' | 'repeat';

/** Valor de cada paso del patrón: negra (4), corchea (8) o semicorchea (16). */
export type Subdivision = 4 | 8 | 16;

/** Nota escrita en la parte de una mano, con su ortografía americana sin octava ("Bb"). */
export interface FigureNote {
  name: string;
  midi: number;
}

export type Figure =
  | { kind: 'pattern'; pattern: FigurePattern; subdivision: Subdivision }
  | { kind: 'notes'; notes: FigureNote[] };

/** Un paso de la figura ya colocado: desde el inicio del acorde, en pulsos, y con sus notas. */
export interface FigureStep {
  offset: number;
  beats: number;
  midis: number[];
}

const PATTERN_WORDS: Record<string, { pattern: FigurePattern; subdivision: Subdivision }> = {
  arp: { pattern: 'arpUp', subdivision: 8 },
  arpd: { pattern: 'arpDown', subdivision: 8 },
  arpud: { pattern: 'arpUpDown', subdivision: 8 },
  alb: { pattern: 'alberti', subdivision: 8 },
  alberti: { pattern: 'alberti', subdivision: 8 },
  bajo: { pattern: 'bassChord', subdivision: 4 },
  rep: { pattern: 'repeat', subdivision: 8 },
};

/** "arp", "arp16", "bajo8": el patrón y su valor, o null si no se reconoce. */
export function parseFigureSuffix(text: string): Figure | null {
  const match = /^([a-z]+)(4|8|16)?$/.exec(text.trim().toLowerCase());
  if (!match) return null;
  const known = PATTERN_WORDS[match[1] as string];
  if (!known) return null;
  const subdivision = match[2] ? (Number(match[2]) as Subdivision) : known.subdivision;
  return { kind: 'pattern', pattern: known.pattern, subdivision };
}

const LATIN_LOWER: Record<string, string> = {
  do: 'C',
  re: 'D',
  mi: 'E',
  fa: 'F',
  sol: 'G',
  la: 'A',
  si: 'B',
};

const NOTE_TOKEN = /^(do|re|mi|fa|sol|la|si|[a-g])(#|b|♯|♭)?(-?\d)$/;

/** Una nota escrita en minúscula y con octava ("mi5", "sib3", "f#4"), o null. */
export function parseNoteName(text: string): FigureNote | null {
  const match = NOTE_TOKEN.exec(text.trim());
  if (!match) return null;
  const word = match[1] as string;
  const letter = LATIN_LOWER[word] ?? word.toUpperCase();
  const sign = match[2] ?? '';
  const accidental = sign === '#' || sign === '♯' ? '#' : sign === '' ? '' : 'b';
  const octave = Number(match[3]);
  const name = `${letter}${accidental}`;
  const natural = pitchClassOf(letter);
  const alter = accidental === '#' ? 1 : accidental === 'b' ? -1 : 0;
  const midi = 12 * (octave + 1) + natural + alter;
  if (midi < 21 || midi > 108) return null;
  return { name, midi };
}

/** Notas sueltas de un compás de mano ("mi5", "do4+mi4+sol4"), o null si no lo son. */
export function parseNotesToken(token: string): FigureNote[] | null {
  const parts = token.split('+');
  if (parts.length === 0 || parts.some((part) => part === '')) return null;
  const notes: FigureNote[] = [];
  for (const part of parts) {
    const note = parseNoteName(part);
    if (!note) return null;
    notes.push(note);
  }
  return notes.sort((a, b) => a.midi - b.midi);
}

/**
 * Acorde que representa unas notas sueltas, solo para validar y guiar el teclado: cada clase de
 * nota es una nota pedida y la más grave hace de raíz. No tiene una calidad real.
 */
export function noteSetChord(notes: readonly FigureNote[]): Chord {
  const seen = new Set<number>();
  const distinct: FigureNote[] = [];
  for (const note of [...notes].sort((a, b) => a.midi - b.midi)) {
    const pc = ((note.midi % 12) + 12) % 12;
    if (seen.has(pc)) continue;
    seen.add(pc);
    distinct.push(note);
  }
  const rootPc = (((distinct[0]?.midi ?? 60) % 12) + 12) % 12;
  const chordNotes: ChordNote[] = distinct.map((note, index) => {
    const pitchClass = ((note.midi % 12) + 12) % 12;
    return {
      name: note.name,
      pitchClass,
      role: index === 0 ? 'root' : 'ext',
      interval: '',
      semitones: (pitchClass - rootPc + 12) % 12,
    };
  });
  return { rootPitchClass: rootPc, quality: 'major', notes: chordNotes, bass: null };
}

/** Negras que dura un pulso de la canción: 1 en 4/4, 1,5 en 6/8, 0,5 en 3/8, 2 en 2/2. */
export function quarterPerBeat(time: TimeSignature): number {
  const compound = time.denominator === 8 && time.numerator >= 6 && time.numerator % 3 === 0;
  return (compound ? 3 : 1) * (4 / time.denominator);
}

function patternOrder(pattern: FigurePattern, count: number, steps: number): number[][] {
  const all = Array.from({ length: count }, (_, index) => index);
  const pick = (cycle: number[][]) =>
    Array.from({ length: steps }, (_, step) => cycle[step % cycle.length] as number[]);
  switch (pattern) {
    case 'arpUp':
      return pick(all.map((index) => [index]));
    case 'arpDown':
      return pick([...all].reverse().map((index) => [index]));
    case 'arpUpDown': {
      const down = all.slice(1, -1).reverse();
      return pick([...all, ...down].map((index) => [index]));
    }
    case 'alberti': {
      if (count < 3) return pick(all.map((index) => [index]));
      const top = count - 1;
      const middle = Math.floor(top / 2) || 1;
      return pick([[0], [top], [middle], [top]]);
    }
    case 'bassChord': {
      const upper = count > 1 ? all.slice(1) : all;
      return Array.from({ length: steps }, (_, step) => (step === 0 ? [0] : upper));
    }
    case 'repeat':
      return pick([all]);
  }
}

/**
 * Coloca la figura de un acorde de `beats` pulsos sobre su disposición (`midis`, de grave a
 * aguda). Sin figura es un solo golpe con todas las notas. El último paso se alarga hasta el final
 * del acorde si los pasos no lo llenan.
 */
export function realizeFigure(
  figure: Figure | undefined,
  midis: readonly number[],
  beats: number,
  time: TimeSignature,
  /** Clase de nota del bajo del acorde (su bajo escrito o su raíz), para `bajo`. */
  bassPitchClass?: number,
): FigureStep[] {
  if (figure?.kind === 'notes') {
    return [{ offset: 0, beats, midis: figure.notes.map((note) => note.midi) }];
  }
  const sorted = [...midis].sort((a, b) => a - b);
  if (!figure || sorted.length === 0) return [{ offset: 0, beats, midis: sorted }];
  const stepBeats = 4 / figure.subdivision / quarterPerBeat(time);
  const count = Math.max(1, Math.floor(beats / stepBeats + 1e-9));
  if (figure.pattern === 'bassChord' && bassPitchClass !== undefined) {
    // El bajo es la raíz (o el bajo escrito), por debajo de la disposición si no es su nota grave.
    const lowest = sorted[0] as number;
    const pc = ((lowest % 12) + 12) % 12;
    const target = ((bassPitchClass % 12) + 12) % 12;
    const bass = pc === target ? lowest : lowest - ((((pc - target) % 12) + 12) % 12);
    const upper = pc === target && sorted.length > 1 ? sorted.slice(1) : sorted;
    return Array.from({ length: count }, (_, step) => {
      const offset = step * stepBeats;
      return {
        offset,
        beats: step === count - 1 ? beats - offset : stepBeats,
        midis: step === 0 ? [bass] : [...upper],
      };
    });
  }
  const order = patternOrder(figure.pattern, sorted.length, count);
  return order.map((indexes, step) => {
    const offset = step * stepBeats;
    const last = step === count - 1;
    return {
      offset,
      beats: last ? beats - offset : stepBeats,
      midis: indexes.map((index) => sorted[index] as number),
    };
  });
}

/** Desplaza unas notas escritas, al intervalo más corto (de -5 a +6 semitonos). */
export function shiftNotes(
  notes: readonly FigureNote[],
  semitones: number,
  spell: (pitchClass: number) => string,
): FigureNote[] {
  const shift = ((Math.trunc(semitones) % 12) + 12) % 12;
  const delta = shift > 6 ? shift - 12 : shift;
  return notes.map((note) => {
    const midi = note.midi + delta;
    return { name: spell(((midi % 12) + 12) % 12), midi };
  });
}

/** Una nota escrita como en el texto de la canción ("mi5" en latina, "e5" en americana). */
export function writeNote(note: FigureNote, latin: boolean): string {
  const letter = note.name.charAt(0);
  const accidental = note.name.slice(1);
  const octave =
    Math.floor((note.midi - (accidental === '#' ? 1 : accidental === 'b' ? -1 : 0)) / 12) - 1;
  const word = latin
    ? (Object.entries(LATIN_LOWER).find(([, value]) => value === letter)?.[0] ?? letter)
    : letter.toLowerCase();
  return `${word}${accidental}${octave}`;
}
