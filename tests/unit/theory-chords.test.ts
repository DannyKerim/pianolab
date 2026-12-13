import { describe, expect, it } from 'vitest';
import {
  ALL_KEYS,
  CHORD_QUALITIES,
  TRIAD_QUALITIES,
  analyzeChord,
  buildChord,
  buildChordFromName,
  buildKey,
  buildTriad,
  chordLongName,
  chordSymbol,
  describeDiff,
  diatonicChords,
  diffChords,
  qualityFormula,
  withBass,
  type ChordQuality,
} from '../../src/core/theory';

/** Notas esperadas por clase de nota de la raíz (0 = Do), escritas a mano. */
const EXPECTED: Record<string, string[]> = {
  sus2: [
    'C D G',
    'Db Eb Ab',
    'D E A',
    'Eb F Bb',
    'E F# B',
    'F G C',
    'F# G# C#',
    'G A D',
    'Ab Bb Eb',
    'A B E',
    'Bb C F',
    'B C# F#',
  ],
  sus4: [
    'C F G',
    'Db Gb Ab',
    'D G A',
    'Eb Ab Bb',
    'E A B',
    'F Bb C',
    'F# B C#',
    'G C D',
    'Ab Db Eb',
    'A D E',
    'Bb Eb F',
    'B E F#',
  ],
  dominant7: [
    'C E G Bb',
    'Db F Ab Cb',
    'D F# A C',
    'Eb G Bb Db',
    'E G# B D',
    'F A C Eb',
    'F# A# C# E',
    'G B D F',
    'Ab C Eb Gb',
    'A C# E G',
    'Bb D F Ab',
    'B D# F# A',
  ],
  major7: [
    'C E G B',
    'Db F Ab C',
    'D F# A C#',
    'Eb G Bb D',
    'E G# B D#',
    'F A C E',
    'Gb Bb Db F',
    'G B D F#',
    'Ab C Eb G',
    'A C# E G#',
    'Bb D F A',
    'B D# F# A#',
  ],
  minor7: [
    'C Eb G Bb',
    'C# E G# B',
    'D F A C',
    'Eb Gb Bb Db',
    'E G B D',
    'F Ab C Eb',
    'F# A C# E',
    'G Bb D F',
    'G# B D# F#',
    'A C E G',
    'Bb Db F Ab',
    'B D F# A',
  ],
  halfDiminished7: [
    'C Eb Gb Bb',
    'C# E G B',
    'D F Ab C',
    'D# F# A C#',
    'E G Bb D',
    'F Ab Cb Eb',
    'F# A C E',
    'G Bb Db F',
    'G# B D F#',
    'A C Eb G',
    'A# C# E G#',
    'B D F A',
  ],
  diminished7: [
    'C Eb Gb Bbb',
    'C# E G Bb',
    'D F Ab Cb',
    'D# F# A C',
    'E G Bb Db',
    'F Ab Cb Ebb',
    'F# A C Eb',
    'G Bb Db Fb',
    'G# B D F',
    'A C Eb Gb',
    'A# C# E G',
    'B D F Ab',
  ],
  add9: [
    'C E G D',
    'Db F Ab Eb',
    'D F# A E',
    'Eb G Bb F',
    'E G# B F#',
    'F A C G',
    'F# A# C# G#',
    'G B D A',
    'Ab C Eb Bb',
    'A C# E B',
    'Bb D F C',
    'B D# F# C#',
  ],
};

const FORMULAS: Record<string, string> = {
  sus2: '1-2-5',
  sus4: '1-4-5',
  dominant7: '1-3-5-b7',
  major7: '1-3-5-7',
  minor7: '1-b3-5-b7',
  halfDiminished7: '1-b3-b5-b7',
  diminished7: '1-b3-b5-bb7',
  add9: '1-3-5-9',
};

const SUFFIXES: Record<string, string> = {
  sus2: 'sus2',
  sus4: 'sus4',
  dominant7: '7',
  major7: 'maj7',
  minor7: 'm7',
  halfDiminished7: 'm7b5',
  diminished7: 'dim7',
  add9: 'add9',
};

describe('calidades ampliadas', () => {
  it('hay doce calidades, sin repetir', () => {
    expect(CHORD_QUALITIES).toHaveLength(12);
    expect(new Set(CHORD_QUALITIES).size).toBe(12);
  });

  describe.each(Object.entries(EXPECTED))('%s', (quality, rows) => {
    it.each(rows.map((row, pitchClass) => [pitchClass, row] as const))(
      'raíz %i: %s',
      (pitchClass, row) => {
        const chord = buildChord(pitchClass, quality as ChordQuality);
        expect(chord.notes.map((note) => note.name).join(' ')).toBe(row);
        expect(chord.rootPitchClass).toBe(pitchClass);
      },
    );

    it('la fórmula y el símbolo son los esperados', () => {
      expect(qualityFormula(quality as ChordQuality)).toBe(FORMULAS[quality]);
      const c = buildChord(0, quality as ChordQuality);
      expect(chordSymbol(c, 'americana')).toBe(`C${SUFFIXES[quality]}`);
      expect(chordSymbol(c, 'latina')).toBe(`Do${SUFFIXES[quality]}`);
    });
  });

  it('nombra en lenguaje natural', () => {
    expect(chordLongName(buildChord(7, 'dominant7'), 'latina')).toBe('Sol séptima de dominante');
    expect(chordLongName(buildChord(10, 'major7'), 'latina')).toBe(
      'Si bemol mayor con séptima mayor',
    );
    expect(chordLongName(buildChord(11, 'halfDiminished7'), 'americana')).toBe('B semidisminuida');
    expect(chordLongName(buildChord(2, 'sus4'), 'latina')).toBe('Re suspendida de cuarta');
    expect(chordLongName(buildChord(0, 'add9'), 'latina')).toBe('Do mayor con novena añadida');
  });

  it('las triadas coinciden con buildTriad', () => {
    for (const quality of TRIAD_QUALITIES) {
      for (let pc = 0; pc < 12; pc++) {
        expect(buildChord(pc, quality)).toMatchObject({
          rootPitchClass: buildTriad(pc, quality).rootPitchClass,
          quality,
          notes: buildTriad(pc, quality).notes,
        });
      }
    }
  });

  it('asigna roles: séptima para las cuatriadas y ext para sus y add9', () => {
    expect(buildChord(0, 'dominant7').notes.map((n) => n.role)).toEqual([
      'root',
      'third',
      'fifth',
      'seventh',
    ]);
    expect(buildChord(0, 'sus4').notes.map((n) => n.role)).toEqual(['root', 'ext', 'fifth']);
    expect(buildChord(0, 'add9').notes.at(-1)).toMatchObject({ role: 'ext', semitones: 14 });
  });
});

describe('acordes con bajo', () => {
  it('añade el bajo al símbolo y al nombre', () => {
    const chord = buildChord(0, 'major', { bass: 'E' });
    expect(chordSymbol(chord, 'americana')).toBe('C/E');
    expect(chordSymbol(chord, 'latina')).toBe('Do/Mi');
    expect(chordLongName(chord, 'latina')).toBe('Do mayor con bajo en Mi');
    expect(chord.bass).toEqual({ name: 'E', pitchClass: 4 });
  });

  it('acepta un bajo que no es del acorde y respeta su ortografía', () => {
    const chord = buildChordFromName('D', 'major', { bass: 'F#' });
    expect(chordSymbol(chord, 'americana')).toBe('D/F#');
    expect(chordSymbol(withBass(chord, 'Gb'), 'americana')).toBe('D/Gb');
    expect(chordSymbol(withBass(chord, null), 'americana')).toBe('D');
  });

  it('rechaza un bajo inválido', () => {
    expect(() => buildChord(0, 'major', { bass: 'H' })).toThrow();
  });
});

describe('cambios entre acordes ampliados', () => {
  it('añadir la séptima hace entrar una nota', () => {
    const diff = diffChords(buildChord(7, 'major'), buildChord(7, 'dominant7'));
    expect(describeDiff(diff, 'latina')).toEqual([
      'entra la séptima: Fa (10 semitonos desde la raíz)',
    ]);
  });

  it('sus4 sustituye la tercera por la cuarta', () => {
    const diff = diffChords(buildChord(0, 'major'), buildChord(0, 'sus4'));
    expect(diff.changes).toHaveLength(1);
    expect(describeDiff(diff, 'americana')).toEqual([
      'la tercera sube de E a F: de 4 a 5 semitonos',
    ]);
    const back = diffChords(buildChord(0, 'sus4'), buildChord(0, 'major'));
    expect(describeDiff(back, 'americana')).toEqual([
      'la cuarta baja de F a E: de 5 a 4 semitonos',
    ]);
  });

  it('quitar la séptima hace salir una nota', () => {
    const diff = diffChords(buildChord(0, 'major7'), buildChord(0, 'major'));
    expect(describeDiff(diff, 'americana')).toEqual(['sale la séptima (B)']);
  });

  it('de m7 a m7b5 baja la quinta', () => {
    const diff = diffChords(buildChord(0, 'minor7'), buildChord(0, 'halfDiminished7'));
    expect(describeDiff(diff, 'americana')).toEqual([
      'la quinta baja de G a Gb: de 7 a 6 semitonos',
    ]);
  });
});

describe('séptimas diatónicas', () => {
  it('Do mayor', () => {
    const chords = diatonicChords(buildKey(0, 'major'), { sevenths: true });
    expect(chords.map((c) => chordSymbol(c.chord, 'americana'))).toEqual([
      'Cmaj7',
      'Dm7',
      'Em7',
      'Fmaj7',
      'G7',
      'Am7',
      'Bm7b5',
    ]);
    expect(chords.map((c) => c.numeral)).toEqual([
      'Imaj7',
      'ii7',
      'iii7',
      'IVmaj7',
      'V7',
      'vi7',
      'viiø7',
    ]);
    expect(chords.every((c) => c.diatonic)).toBe(true);
  });

  it('La menor', () => {
    const chords = diatonicChords(buildKey(9, 'minor'), { sevenths: true });
    expect(chords.map((c) => chordSymbol(c.chord, 'americana'))).toEqual([
      'Am7',
      'Bm7b5',
      'Cmaj7',
      'Dm7',
      'Em7',
      'Fmaj7',
      'G7',
    ]);
  });

  it('en las 24 tonalidades las notas pertenecen a la escala', () => {
    for (const key of ALL_KEYS) {
      const scale = new Set(key.scale);
      for (const entry of diatonicChords(key, { sevenths: true })) {
        for (const note of entry.chord.notes) {
          expect(scale.has(note.name), `${key.tonic} ${key.mode} ${note.name}`).toBe(true);
        }
      }
    }
  });

  it('G7 sobre Do mayor es V7; un C7 es I con séptima no diatónica pero sigue siendo tónica', () => {
    const key = buildKey(0, 'major');
    expect(analyzeChord(key, buildChord(7, 'dominant7'))).toMatchObject({
      numeral: 'V7',
      diatonic: true,
      tone: 'dominant',
    });
    expect(analyzeChord(key, buildChord(0, 'dominant7'))).toMatchObject({
      numeral: 'I7',
      diatonic: false,
      tone: 'tonic',
    });
  });

  it('el V7 de la menor armónica es dominante', () => {
    expect(analyzeChord(buildKey(9, 'minor'), buildChord(4, 'dominant7'))).toMatchObject({
      numeral: 'V7',
      tone: 'dominant',
      diatonic: false,
    });
  });
});
