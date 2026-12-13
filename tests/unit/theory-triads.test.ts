import { describe, expect, it } from 'vitest';
import {
  TRIAD_QUALITIES,
  buildTriad,
  buildTriadFromName,
  chordLongName,
  chordSymbol,
  formatNote,
  noteWithOctave,
  qualityFormula,
  spokenNote,
  spokenNoteWithOctave,
  intervalLabel,
  triadSteps,
  triadMidiNotes,
  type TriadQuality,
} from '../../src/core/theory';

/** Raíz y notas esperadas, por calidad y clase de nota 0 a 11. Escritas a mano desde la teoría. */
const EXPECTED: Record<TriadQuality, string[][]> = {
  major: [
    ['C', 'E', 'G'],
    ['Db', 'F', 'Ab'],
    ['D', 'F#', 'A'],
    ['Eb', 'G', 'Bb'],
    ['E', 'G#', 'B'],
    ['F', 'A', 'C'],
    ['F#', 'A#', 'C#'],
    ['G', 'B', 'D'],
    ['Ab', 'C', 'Eb'],
    ['A', 'C#', 'E'],
    ['Bb', 'D', 'F'],
    ['B', 'D#', 'F#'],
  ],
  minor: [
    ['C', 'Eb', 'G'],
    ['C#', 'E', 'G#'],
    ['D', 'F', 'A'],
    ['Eb', 'Gb', 'Bb'],
    ['E', 'G', 'B'],
    ['F', 'Ab', 'C'],
    ['F#', 'A', 'C#'],
    ['G', 'Bb', 'D'],
    ['G#', 'B', 'D#'],
    ['A', 'C', 'E'],
    ['Bb', 'Db', 'F'],
    ['B', 'D', 'F#'],
  ],
  diminished: [
    ['C', 'Eb', 'Gb'],
    ['C#', 'E', 'G'],
    ['D', 'F', 'Ab'],
    ['D#', 'F#', 'A'],
    ['E', 'G', 'Bb'],
    ['F', 'Ab', 'Cb'],
    ['F#', 'A', 'C'],
    ['G', 'Bb', 'Db'],
    ['G#', 'B', 'D'],
    ['A', 'C', 'Eb'],
    ['A#', 'C#', 'E'],
    ['B', 'D', 'F'],
  ],
  augmented: [
    ['C', 'E', 'G#'],
    ['Db', 'F', 'A'],
    ['D', 'F#', 'A#'],
    ['Eb', 'G', 'B'],
    ['E', 'G#', 'B#'],
    ['F', 'A', 'C#'],
    ['Gb', 'Bb', 'D'],
    ['G', 'B', 'D#'],
    ['Ab', 'C', 'E'],
    ['A', 'C#', 'E#'],
    ['Bb', 'D', 'F#'],
    ['B', 'D#', 'F##'],
  ],
};

const SEMITONES: Record<TriadQuality, [number, number, number]> = {
  major: [0, 4, 7],
  minor: [0, 3, 7],
  diminished: [0, 3, 6],
  augmented: [0, 4, 8],
};

const SUFFIX: Record<TriadQuality, string> = {
  major: '',
  minor: 'm',
  diminished: 'dim',
  augmented: 'aug',
};

const LATIN: Record<string, string> = {
  C: 'Do',
  D: 'Re',
  E: 'Mi',
  F: 'Fa',
  G: 'Sol',
  A: 'La',
  B: 'Si',
};

describe('triadas: las 48 combinaciones', () => {
  for (const quality of TRIAD_QUALITIES) {
    describe(quality, () => {
      it.each(EXPECTED[quality].map((notes, pitchClass) => ({ pitchClass, notes })))(
        'raíz $pitchClass',
        ({ pitchClass, notes }) => {
          const triad = buildTriad(pitchClass, quality);
          const names = triad.notes.map((note) => note.name);

          expect(names).toEqual(notes);
          expect(triad.rootPitchClass).toBe(pitchClass);
          expect(triad.notes.map((note) => note.semitones)).toEqual(SEMITONES[quality]);
          expect(triad.notes.map((note) => note.role)).toEqual(['root', 'third', 'fifth']);
          // Cada nota cae en la clase de nota que le toca por semitonos desde la raíz.
          for (const note of triad.notes) {
            expect(note.pitchClass).toBe((pitchClass + note.semitones) % 12);
          }
          // La ortografía es correcta: tres letras distintas consecutivas, sin triples alteraciones.
          const letters = names.map((name) => name[0]);
          expect(new Set(letters).size).toBe(3);
          for (const name of names) expect(name.slice(1)).toMatch(/^(#{0,2}|b{0,2})$/);
        },
      );

      it('nombra el símbolo en americana y latina', () => {
        for (const [pitchClass, notes] of EXPECTED[quality].entries()) {
          const triad = buildTriad(pitchClass, quality);
          const root = notes[0] as string;
          expect(chordSymbol(triad, 'americana')).toBe(`${root}${SUFFIX[quality]}`);
          const latinRoot = `${LATIN[root[0] as string]}${root.slice(1)}`;
          expect(chordSymbol(triad, 'latina')).toBe(`${latinRoot}${SUFFIX[quality]}`);
        }
      });
    });
  }
});

describe('ortografía y notación', () => {
  it('escribe Sib mayor como Sib-Re-Fa y no como La#-Re-Fa', () => {
    const triad = buildTriad(10, 'major');
    expect(triad.notes.map((note) => formatNote(note.name, 'latina'))).toEqual(['Sib', 'Re', 'Fa']);
    expect(chordSymbol(triad, 'latina')).toBe('Sib');
  });

  it('respeta una raíz con nombre fijo', () => {
    const triad = buildTriadFromName('A#', 'major');
    expect(triad.notes.map((note) => note.name)).toEqual(['A#', 'C##', 'E#']);
  });

  it('normaliza raíces fuera de 0 a 11', () => {
    expect(buildTriad(12, 'minor').notes[0].name).toBe('C');
    expect(buildTriad(-1, 'major').notes[0].name).toBe('B');
  });

  it('da la fórmula y el nombre largo', () => {
    expect([...TRIAD_QUALITIES].map(qualityFormula)).toEqual([
      '1-3-5',
      '1-b3-5',
      '1-b3-b5',
      '1-3-#5',
    ]);
    expect(chordLongName(buildTriad(3, 'major'), 'latina')).toBe('Mi bemol mayor');
    expect(chordLongName(buildTriad(2, 'minor'), 'americana')).toBe('D menor');
    expect(spokenNote('F##', 'latina')).toBe('Fa doble sostenido');
  });

  it('nombra la nota con octava aunque Cb cruce de octava', () => {
    expect(noteWithOctave('Eb', 63)).toBe('Eb4');
    expect(noteWithOctave('Cb', 59)).toBe('Cb4');
    expect(noteWithOctave('B#', 72)).toBe('B#4');
  });
});

describe('triadMidiNotes', () => {
  it('coloca la triada en estado fundamental sobre la raíz MIDI', () => {
    const notes = triadMidiNotes(buildTriad(4, 'minor'), 64);
    expect(notes.map((note) => note.midi)).toEqual([64, 67, 71]);
    expect(notes.map((note) => note.role)).toEqual(['root', 'third', 'fifth']);
  });
});

describe('intervalos y pasos', () => {
  it('nombra los intervalos de la triada', () => {
    expect(['1P', '3M', '3m', '5P', '5d', '5A'].map(intervalLabel)).toEqual([
      'unísono',
      'tercera mayor',
      'tercera menor',
      'quinta justa',
      'quinta disminuida',
      'quinta aumentada',
    ]);
  });

  it('mide los semitonos entre notas consecutivas', () => {
    const steps = (quality: TriadQuality) =>
      triadSteps(buildTriad(0, quality)).map((step) => [step.semitones, step.label]);
    expect(steps('major')).toEqual([
      [4, 'tercera mayor'],
      [3, 'tercera menor'],
    ]);
    expect(steps('minor')).toEqual([
      [3, 'tercera menor'],
      [4, 'tercera mayor'],
    ]);
    expect(steps('diminished')).toEqual([
      [3, 'tercera menor'],
      [3, 'tercera menor'],
    ]);
    expect(steps('augmented')).toEqual([
      [4, 'tercera mayor'],
      [4, 'tercera mayor'],
    ]);
  });

  it('dice la nota con octava para lectores de pantalla', () => {
    expect(spokenNoteWithOctave('Eb', 63, 'latina')).toBe('Mi bemol 4');
    expect(spokenNoteWithOctave('Cb', 59, 'americana')).toBe('C bemol 4');
  });
});
