import { describe, expect, it } from 'vitest';
import { PROGRESSIONS, progressionById } from '../../src/content/progressions';
import {
  ALL_KEYS,
  buildKey,
  chordSymbol,
  keyId,
  pitchClassOf,
  progressionNumerals,
  realizeProgression,
  stepStartBeats,
  totalBeats,
  voiceChord,
} from '../../src/core/theory';

function symbols(id: string, tonic: number, mode: 'major' | 'minor') {
  const def = progressionById(id);
  if (!def) throw new Error(id);
  return realizeProgression(def, buildKey(tonic, mode)).map((c) =>
    chordSymbol(c.chord, 'americana'),
  );
}

describe('biblioteca de progresiones', () => {
  it('trae las seis del plan, con ids distintos', () => {
    expect(PROGRESSIONS.map((p) => p.id)).toEqual([
      'cincuenta',
      'pop',
      'andaluza',
      'ii-v-i',
      'canon',
      'blues-12',
    ]);
    expect(new Set(PROGRESSIONS.map((p) => p.id)).size).toBe(PROGRESSIONS.length);
  });

  it('cada una tiene descripción, tempo razonable y dos o tres referencias', () => {
    for (const def of PROGRESSIONS) {
      expect(def.description.length).toBeGreaterThan(60);
      expect(def.tempo).toBeGreaterThanOrEqual(60);
      expect(def.tempo).toBeLessThanOrEqual(140);
      expect(def.references.length).toBeGreaterThanOrEqual(2);
      expect(def.references.length).toBeLessThanOrEqual(3);
    }
  });

  it('respeta el estilo de redacción (sin raya ni muletillas)', () => {
    const text = JSON.stringify(PROGRESSIONS);
    expect(text).not.toMatch(/[—§]/);
    expect(text).not.toMatch(/es importante destacar|cabe destacar|en resumen/i);
  });

  it('los números romanos propios de cada una', () => {
    const numerals = Object.fromEntries(PROGRESSIONS.map((p) => [p.id, progressionNumerals(p)]));
    expect(numerals).toEqual({
      cincuenta: 'I - vi - IV - V',
      pop: 'I - V - vi - IV',
      andaluza: 'i - VII - VI - V',
      'ii-v-i': 'ii7 - V7 - Imaj7',
      canon: 'I - V - vi - iii - IV - I - IV - V',
      'blues-12': 'I7 - I7 - I7 - I7 - IV7 - IV7 - I7 - I7 - V7 - IV7 - I7 - V7',
    });
  });

  it('la duración total sale de los pulsos de cada paso', () => {
    const beats = Object.fromEntries(PROGRESSIONS.map((p) => [p.id, totalBeats(p.steps)]));
    expect(beats).toEqual({
      cincuenta: 16,
      pop: 16,
      andaluza: 16,
      'ii-v-i': 16,
      canon: 16,
      'blues-12': 48,
    });
    expect(stepStartBeats(progressionById('ii-v-i')?.steps ?? [])).toEqual([0, 4, 8]);
  });
});

describe('transposición', () => {
  it('los 50 en Mi mayor', () => {
    expect(symbols('cincuenta', 4, 'major')).toEqual(['E', 'C#m', 'A', 'B']);
  });

  it('pop en Sol mayor y en Sib mayor', () => {
    expect(symbols('pop', 7, 'major')).toEqual(['G', 'D', 'Em', 'C']);
    expect(symbols('pop', 10, 'major')).toEqual(['Bb', 'F', 'Gm', 'Eb']);
  });

  it('la andaluza en La menor y en Re menor', () => {
    expect(symbols('andaluza', 9, 'minor')).toEqual(['Am', 'G', 'F', 'E']);
    expect(symbols('andaluza', 2, 'minor')).toEqual(['Dm', 'C', 'Bb', 'A']);
  });

  it('ii-V-I en Fa y en Mib', () => {
    expect(symbols('ii-v-i', 5, 'major')).toEqual(['Gm7', 'C7', 'Fmaj7']);
    expect(symbols('ii-v-i', 3, 'major')).toEqual(['Fm7', 'Bb7', 'Ebmaj7']);
  });

  it('el canon en Re mayor', () => {
    expect(symbols('canon', 2, 'major')).toEqual(['D', 'A', 'Bm', 'F#m', 'G', 'D', 'G', 'A']);
  });

  it('el blues en Sib', () => {
    expect(symbols('blues-12', 10, 'major')).toEqual([
      'Bb7',
      'Bb7',
      'Bb7',
      'Bb7',
      'Eb7',
      'Eb7',
      'Bb7',
      'Bb7',
      'F7',
      'Eb7',
      'Bb7',
      'F7',
    ]);
  });

  it('una progresión mayor en una tonalidad menor usa las notas de su relativa', () => {
    const def = progressionById('pop');
    const chords = realizeProgression(def!, buildKey(9, 'minor'));
    expect(chords.map((c) => chordSymbol(c.chord, 'americana'))).toEqual(['C', 'G', 'Am', 'F']);
    expect(chords.map((c) => c.numeral)).toEqual(['III', 'VII', 'i', 'VI']);
    expect(chords.every((c) => c.diatonic)).toBe(true);
  });

  it('una progresión menor en una tonalidad mayor usa las notas de su relativa', () => {
    const chords = realizeProgression(progressionById('andaluza')!, buildKey(0, 'major'));
    expect(chords.map((c) => chordSymbol(c.chord, 'americana'))).toEqual(['Am', 'G', 'F', 'E']);
    expect(chords.map((c) => c.numeral)).toEqual(['vi', 'V', 'IV', 'III']);
    // El Mi mayor no está en Do mayor: se marca como prestado.
    expect(chords.at(-1)?.tone).toBe('borrowed');
  });

  it('cada acorde conserva su duración en pulsos', () => {
    const chords = realizeProgression(progressionById('ii-v-i')!, buildKey(0, 'major'));
    expect(chords.map((c) => c.beats)).toEqual([4, 4, 8]);
  });

  it('cada progresión se puede construir y colocar en las 24 tonalidades', () => {
    for (const def of PROGRESSIONS) {
      for (const key of ALL_KEYS) {
        const chords = realizeProgression(def, key);
        expect(chords, `${def.id} ${keyId(key)}`).toHaveLength(def.steps.length);
        for (const entry of chords) {
          const notes = voiceChord(entry.chord);
          expect(notes[0]?.midi).toBeGreaterThanOrEqual(48);
          expect(notes.at(-1)?.midi).toBeLessThanOrEqual(84);
          // La dominante mayor de Re# menor lleva un Do doble sostenido, correcto en teoría.
          if (def.id !== 'andaluza') {
            for (const note of entry.chord.notes) expect(note.name).not.toMatch(/##|bb/);
          }
        }
      }
    }
  });

  it('en las 24 tonalidades las progresiones diatónicas no salen de la escala', () => {
    for (const id of ['cincuenta', 'pop', 'ii-v-i', 'canon']) {
      for (const key of ALL_KEYS) {
        const scale = new Set(key.scale.map(pitchClassOf));
        for (const entry of realizeProgression(progressionById(id)!, key)) {
          for (const note of entry.chord.notes) {
            expect(scale.has(note.pitchClass), `${id} ${keyId(key)} ${note.name}`).toBe(true);
          }
        }
      }
    }
  });
});
