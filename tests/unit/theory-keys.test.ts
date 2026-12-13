import { describe, expect, it } from 'vitest';
import {
  ALL_KEYS,
  analyzeChord,
  buildChord,
  buildKey,
  buildKeyFromName,
  chordOnDegree,
  chordSymbol,
  diatonicChords,
  keyFromId,
  keyId,
  keyName,
  keySignature,
  pitchClassOf,
  relativeKey,
  spellInKey,
  spokenKeyName,
} from '../../src/core/theory';

const MAJOR_CHORDS: Record<string, string[]> = {
  C: ['C', 'Dm', 'Em', 'F', 'G', 'Am', 'Bdim'],
  Db: ['Db', 'Ebm', 'Fm', 'Gb', 'Ab', 'Bbm', 'Cdim'],
  D: ['D', 'Em', 'F#m', 'G', 'A', 'Bm', 'C#dim'],
  Eb: ['Eb', 'Fm', 'Gm', 'Ab', 'Bb', 'Cm', 'Ddim'],
  E: ['E', 'F#m', 'G#m', 'A', 'B', 'C#m', 'D#dim'],
  F: ['F', 'Gm', 'Am', 'Bb', 'C', 'Dm', 'Edim'],
  'F#': ['F#', 'G#m', 'A#m', 'B', 'C#', 'D#m', 'E#dim'],
  G: ['G', 'Am', 'Bm', 'C', 'D', 'Em', 'F#dim'],
  Ab: ['Ab', 'Bbm', 'Cm', 'Db', 'Eb', 'Fm', 'Gdim'],
  A: ['A', 'Bm', 'C#m', 'D', 'E', 'F#m', 'G#dim'],
  Bb: ['Bb', 'Cm', 'Dm', 'Eb', 'F', 'Gm', 'Adim'],
  B: ['B', 'C#m', 'D#m', 'E', 'F#', 'G#m', 'A#dim'],
};

const MINOR_CHORDS: Record<string, string[]> = {
  C: ['Cm', 'Ddim', 'Eb', 'Fm', 'Gm', 'Ab', 'Bb'],
  'C#': ['C#m', 'D#dim', 'E', 'F#m', 'G#m', 'A', 'B'],
  D: ['Dm', 'Edim', 'F', 'Gm', 'Am', 'Bb', 'C'],
  'D#': ['D#m', 'E#dim', 'F#', 'G#m', 'A#m', 'B', 'C#'],
  E: ['Em', 'F#dim', 'G', 'Am', 'Bm', 'C', 'D'],
  F: ['Fm', 'Gdim', 'Ab', 'Bbm', 'Cm', 'Db', 'Eb'],
  'F#': ['F#m', 'G#dim', 'A', 'Bm', 'C#m', 'D', 'E'],
  G: ['Gm', 'Adim', 'Bb', 'Cm', 'Dm', 'Eb', 'F'],
  'G#': ['G#m', 'A#dim', 'B', 'C#m', 'D#m', 'E', 'F#'],
  A: ['Am', 'Bdim', 'C', 'Dm', 'Em', 'F', 'G'],
  Bb: ['Bbm', 'Cdim', 'Db', 'Ebm', 'Fm', 'Gb', 'Ab'],
  B: ['Bm', 'C#dim', 'D', 'Em', 'F#m', 'G', 'A'],
};

const MAJOR_NUMERALS = ['I', 'ii', 'iii', 'IV', 'V', 'vi', 'vii°'];
const MINOR_NUMERALS = ['i', 'ii°', 'III', 'iv', 'v', 'VI', 'VII'];
const MAJOR_FUNCTIONS = [
  'tonic',
  'subdominant',
  'tonic',
  'subdominant',
  'dominant',
  'tonic',
  'dominant',
];
const MINOR_FUNCTIONS = [
  'tonic',
  'subdominant',
  'tonic',
  'subdominant',
  'dominant',
  'subdominant',
  'dominant',
];
const MAJOR_TONES = [
  'tonic',
  'subdominant',
  'relative',
  'subdominant',
  'dominant',
  'relative',
  'dominant',
];
const MINOR_TONES = [
  'tonic',
  'subdominant',
  'relative',
  'subdominant',
  'dominant',
  'subdominant',
  'dominant',
];

describe('tonalidades', () => {
  it('hay 24 tonalidades distintas', () => {
    expect(ALL_KEYS).toHaveLength(24);
    expect(new Set(ALL_KEYS.map(keyId)).size).toBe(24);
  });

  it.each(Object.entries(MAJOR_CHORDS))('acordes diatónicos de %s mayor', (tonic, symbols) => {
    const key = buildKeyFromName(tonic, 'major');
    const chords = diatonicChords(key);
    expect(chords.map((c) => chordSymbol(c.chord, 'americana'))).toEqual(symbols);
    expect(chords.map((c) => c.numeral)).toEqual(MAJOR_NUMERALS);
    expect(chords.map((c) => c.function)).toEqual(MAJOR_FUNCTIONS);
    expect(chords.map((c) => c.tone)).toEqual(MAJOR_TONES);
    expect(chords.every((c) => c.diatonic)).toBe(true);
  });

  it.each(Object.entries(MINOR_CHORDS))('acordes diatónicos de %s menor', (tonic, symbols) => {
    const key = buildKeyFromName(tonic, 'minor');
    const chords = diatonicChords(key);
    expect(chords.map((c) => chordSymbol(c.chord, 'americana'))).toEqual(symbols);
    expect(chords.map((c) => c.numeral)).toEqual(MINOR_NUMERALS);
    expect(chords.map((c) => c.function)).toEqual(MINOR_FUNCTIONS);
    expect(chords.map((c) => c.tone)).toEqual(MINOR_TONES);
  });

  it('las tablas escritas a mano cubren las 24 tonalidades con la ortografía de buildKey', () => {
    for (let pc = 0; pc < 12; pc++) {
      expect(MAJOR_CHORDS[buildKey(pc, 'major').tonic]).toBeDefined();
      expect(MINOR_CHORDS[buildKey(pc, 'minor').tonic]).toBeDefined();
    }
  });

  it('todas las notas de los acordes diatónicos pertenecen a la escala, sin dobles alteraciones', () => {
    for (const key of ALL_KEYS) {
      const scale = new Set(key.scale);
      for (const { chord } of diatonicChords(key)) {
        for (const note of chord.notes) {
          expect(scale.has(note.name), `${keyId(key)} ${note.name}`).toBe(true);
          expect(note.name).not.toMatch(/##|bb/);
        }
      }
    }
  });

  it('cada acorde descansa sobre su grado de la escala', () => {
    for (const key of ALL_KEYS) {
      diatonicChords(key).forEach((entry, index) => {
        expect(entry.chord.notes[0]?.name).toBe(key.scale[index]);
        expect(entry.degree).toBe(index + 1);
      });
    }
  });

  it('nombra la tonalidad en ambas notaciones', () => {
    const key = buildKey(10, 'major');
    expect(keyName(key, 'americana')).toBe('Bb mayor');
    expect(keyName(key, 'latina')).toBe('Sib mayor');
    expect(spokenKeyName(key, 'latina')).toBe('Si bemol mayor');
    expect(keyName(buildKey(9, 'minor'), 'latina')).toBe('La menor');
  });

  it('la armadura cuenta las alteraciones', () => {
    expect(keySignature(buildKey(0, 'major'))).toEqual({ kind: 'none', count: 0 });
    expect(keySignature(buildKey(2, 'major'))).toEqual({ kind: 'sharps', count: 2 });
    expect(keySignature(buildKey(3, 'major'))).toEqual({ kind: 'flats', count: 3 });
    expect(keySignature(buildKey(6, 'major'))).toEqual({ kind: 'sharps', count: 6 });
    expect(keySignature(buildKey(0, 'minor'))).toEqual({ kind: 'flats', count: 3 });
    expect(keySignature(buildKey(9, 'minor'))).toEqual({ kind: 'none', count: 0 });
  });

  it('la relativa comparte armadura', () => {
    for (const key of ALL_KEYS) {
      const relative = relativeKey(key);
      expect(relative.mode).not.toBe(key.mode);
      expect([...relative.scale].map(pitchClassOf).sort((a, b) => a - b)).toEqual(
        [...key.scale].map(pitchClassOf).sort((a, b) => a - b),
      );
      expect(relativeKey(relative).tonicPitchClass).toBe(key.tonicPitchClass);
    }
  });

  it('los identificadores van y vienen', () => {
    for (const key of ALL_KEYS) expect(keyFromId(keyId(key))).toEqual(key);
    expect(keyFromId('nada')).toBeNull();
    expect(keyFromId('major-12')).toBeNull();
  });

  it('spellInKey devuelve la ortografía de la escala', () => {
    expect(spellInKey(buildKey(6, 'major'), 5)).toBe('E#');
    expect(spellInKey(buildKey(0, 'major'), 1)).toBeNull();
  });
});

describe('análisis de un acorde en una tonalidad', () => {
  const cMajor = buildKey(0, 'major');
  const aMinor = buildKey(9, 'minor');

  it('Am es vi en Do mayor, con función de tónica y color de relativo', () => {
    const result = analyzeChord(cMajor, buildChord(9, 'minor'));
    expect(result).toMatchObject({
      degree: 6,
      numeral: 'vi',
      function: 'tonic',
      tone: 'relative',
      diatonic: true,
    });
  });

  it('el mismo Am es i en La menor', () => {
    expect(analyzeChord(aMinor, buildChord(9, 'minor'))).toMatchObject({
      degree: 1,
      numeral: 'i',
      tone: 'tonic',
    });
  });

  it('el V mayor de la menor armónica es dominante aunque no sea diatónico', () => {
    expect(analyzeChord(aMinor, buildChord(4, 'major'))).toMatchObject({
      degree: 5,
      numeral: 'V',
      function: 'dominant',
      tone: 'dominant',
      diatonic: false,
    });
  });

  it('la sensible disminuida de la menor armónica es vii°', () => {
    expect(analyzeChord(aMinor, buildChord(8, 'diminished'))).toMatchObject({
      degree: 7,
      numeral: 'vii°',
      function: 'dominant',
      diatonic: false,
    });
  });

  it('un acorde con la raíz en la escala pero otra calidad es prestado', () => {
    expect(analyzeChord(cMajor, buildChord(9, 'major'))).toMatchObject({
      degree: 6,
      numeral: 'VI',
      tone: 'borrowed',
      diatonic: false,
    });
  });

  it('un acorde con la raíz fuera de la escala se nombra con alteración', () => {
    expect(analyzeChord(cMajor, buildChord(10, 'major'))).toMatchObject({
      degree: 7,
      shift: -1,
      numeral: 'bVII',
      tone: 'borrowed',
      diatonic: false,
    });
    expect(analyzeChord(cMajor, buildChord(6, 'diminished'))).toMatchObject({
      numeral: '#iv°',
      shift: 1,
    });
    expect(analyzeChord(cMajor, buildChord(3, 'major')).numeral).toBe('bIII');
  });

  it('chordOnDegree con alteración escribe la raíz correctamente', () => {
    const entry = chordOnDegree(cMajor, { degree: 7, quality: 'major', shift: -1 });
    expect(chordSymbol(entry.chord, 'americana')).toBe('Bb');
    expect(entry.numeral).toBe('bVII');
    expect(
      chordSymbol(
        chordOnDegree(buildKey(2, 'major'), { degree: 3, quality: 'major', shift: -1 }).chord,
        'americana',
      ),
    ).toBe('F');
  });
});
