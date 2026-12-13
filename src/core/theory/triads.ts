import { buildChord, buildChordFromName, chordMidiNotes } from './chords';
import type { Triad, TriadMidiNote, TriadQuality, TriadRole } from './types';

export { TRIAD_QUALITIES } from './chords';

/** Construye la triada de una raíz (clase de nota 0 a 11) y una calidad. */
export function buildTriad(rootPitchClass: number, quality: TriadQuality): Triad {
  return buildChord(rootPitchClass, quality) as Triad;
}

/** Construye la triada desde una raíz con nombre ("Bb", "F#"), respetando esa ortografía. */
export function buildTriadFromName(rootName: string, quality: TriadQuality): Triad {
  return buildChordFromName(rootName, quality) as Triad;
}

/** Posiciona la triada en estado fundamental con la raíz en la nota MIDI indicada. */
export function triadMidiNotes(triad: Triad, rootMidi: number): TriadMidiNote[] {
  return chordMidiNotes(triad, rootMidi) as TriadMidiNote[];
}

export interface TriadStep {
  from: TriadRole;
  to: TriadRole;
  semitones: number;
  /** Intervalo entre las dos notas consecutivas ("tercera mayor"). */
  label: string;
}

/** Semitonos entre notas consecutivas: raíz a tercera y tercera a quinta. */
export function triadSteps(triad: Triad): [TriadStep, TriadStep] {
  const [root, third, fifth] = triad.notes;
  const label = (semitones: number) =>
    semitones === 4 ? 'tercera mayor' : semitones === 3 ? 'tercera menor' : 'segunda aumentada';
  const first = third.semitones - root.semitones;
  const second = fifth.semitones - third.semitones;
  return [
    { from: 'root', to: 'third', semitones: first, label: label(first) },
    { from: 'third', to: 'fifth', semitones: second, label: label(second) },
  ];
}
