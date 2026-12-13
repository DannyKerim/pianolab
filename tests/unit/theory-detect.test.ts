import { describe, expect, it } from 'vitest';
import { chordSymbol, detectChord } from '../../src/core/theory';

const symbol = (midis: number[]) => {
  const chord = detectChord(midis);
  return chord ? chordSymbol(chord, 'americana') : null;
};

describe('detectChord', () => {
  it('reconoce las triadas en estado fundamental', () => {
    expect(symbol([60, 64, 67])).toBe('C');
    expect(symbol([62, 65, 69])).toBe('Dm');
    expect(symbol([59, 62, 65])).toBe('Bdim');
    expect(symbol([60, 64, 68])).toBe('Caug');
  });

  it('no depende del orden ni de las octavas', () => {
    expect(symbol([67, 48, 76])).toBe('C');
    expect(symbol([79, 52, 60])).toBe('C/E');
  });

  it('con otra nota en el bajo devuelve el acorde con bajo', () => {
    expect(symbol([52, 55, 60])).toBe('C/E');
    expect(symbol([55, 60, 64])).toBe('C/G');
  });

  it('reconoce séptimas, sus y add9', () => {
    expect(symbol([60, 64, 67, 70])).toBe('C7');
    expect(symbol([60, 64, 67, 71])).toBe('Cmaj7');
    expect(symbol([57, 60, 64, 67])).toBe('Am7');
    expect(symbol([60, 62, 67])).toBe('Csus2');
    expect(symbol([60, 65, 67])).toBe('Csus4');
    expect(symbol([60, 64, 67, 74])).toBe('Cadd9');
  });

  it('las lecturas ambiguas se resuelven con la raíz en el bajo', () => {
    // Do, Mi bemol, Sol bemol, La: simétrico; gana la raíz más grave.
    expect(symbol([60, 63, 66, 69])).toBe('Cdim7');
    expect(symbol([63, 66, 69, 72])).toBe('D#dim7');
  });

  it('devuelve null con una sola nota, sin notas o sin acorde conocido', () => {
    expect(detectChord([])).toBeNull();
    expect(detectChord([60])).toBeNull();
    expect(detectChord([60, 72])).toBeNull();
    expect(detectChord([60, 61, 62])).toBeNull();
  });
});
