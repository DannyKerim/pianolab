import { Note } from 'tonal';
import type { Notation } from './types';

const LATIN_LETTERS: Record<string, string> = {
  C: 'Do',
  D: 'Re',
  E: 'Mi',
  F: 'Fa',
  G: 'Sol',
  A: 'La',
  B: 'Si',
};

const SPOKEN_ACCIDENTALS: Record<string, string> = {
  '#': 'sostenido',
  '##': 'doble sostenido',
  b: 'bemol',
  bb: 'doble bemol',
};

const SHARP_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'] as const;

function split(name: string): { letter: string; accidental: string } {
  const note = Note.get(name);
  if (note.empty) throw new Error(`Nota no válida: ${name}`);
  return { letter: note.letter, accidental: note.acc };
}

/** Clase de nota (0 a 11) de un nombre de nota con o sin octava. */
export function pitchClassOf(name: string): number {
  const note = Note.get(name);
  if (note.empty) throw new Error(`Nota no válida: ${name}`);
  return note.chroma;
}

/** Nombre de nota sin octava ("Bb" pasa a "Sib" en latina). */
export function formatNote(name: string, notation: Notation): string {
  const { letter, accidental } = split(name);
  return `${notation === 'latina' ? LATIN_LETTERS[letter] : letter}${accidental}`;
}

/** Nombre pensado para lectores de pantalla ("Mib" se lee "Mi bemol"). */
export function spokenNote(name: string, notation: Notation): string {
  const { letter, accidental } = split(name);
  const base = notation === 'latina' ? LATIN_LETTERS[letter] : letter;
  const spoken = SPOKEN_ACCIDENTALS[accidental];
  return spoken ? `${base} ${spoken}` : `${base}`;
}

/** Nombre hablado con octava: "Mi bemol 4". */
export function spokenNoteWithOctave(name: string, midi: number, notation: Notation): string {
  return `${spokenNote(name, notation)} ${midiOctave(midi - Note.get(name).alt)}`;
}

/** Octava científica de una nota MIDI (60 es Do4). */
export function midiOctave(midi: number): number {
  return Math.floor(midi / 12) - 1;
}

/** Nombre con octava respetando la ortografía: Cb en la nota MIDI 59 es "Cb4", no "Cb3". */
export function noteWithOctave(name: string, midi: number): string {
  return `${name}${midiOctave(midi - Note.get(name).alt)}`;
}

/** Nombre con octava de una nota MIDI usando sostenidos ("C#4"). Para teclas fuera de un acorde. */
export function midiNoteName(midi: number): string {
  return `${SHARP_NAMES[((midi % 12) + 12) % 12]}${midiOctave(midi)}`;
}

/** Nombre sin octava de una clase de nota usando sostenidos. */
export function sharpName(pitchClass: number): string {
  return SHARP_NAMES[((pitchClass % 12) + 12) % 12] as string;
}

/** Distancia más corta entre dos clases de nota, de -6 a 5 (positivo sube). */
export function shortestMovement(fromPitchClass: number, toPitchClass: number): number {
  const diff = (((toPitchClass - fromPitchClass) % 12) + 12) % 12;
  return diff > 6 ? diff - 12 : diff;
}
