import { describe, expect, it } from 'vitest';
import {
  CHORD_QUALITIES,
  VOICING_HIGH,
  VOICING_LOW,
  buildChord,
  inversionLabel,
  maxInversion,
  raisedNote,
  suggestVoicing,
  voiceChord,
  voiceLead,
  voiceMovement,
} from '../../src/core/theory';

const midis = (notes: { midi: number }[]) => notes.map((note) => note.midi);

describe('inversiones', () => {
  it('Do mayor sube la nota más grave una octava por inversión', () => {
    const c = buildChord(0, 'major');
    expect(midis(voiceChord(c, 0))).toEqual([60, 64, 67]);
    expect(midis(voiceChord(c, 1))).toEqual([64, 67, 72]);
    expect(midis(voiceChord(c, 2))).toEqual([67, 72, 76]);
  });

  it('las cuatriadas tienen tercera inversión', () => {
    const g7 = buildChord(7, 'dominant7');
    expect(maxInversion(g7)).toBe(3);
    expect(midis(voiceChord(g7, 0))).toEqual([67, 71, 74, 77]);
    expect(midis(voiceChord(g7, 3))).toEqual([77, 79, 83, 86]);
    expect(voiceChord(g7, 3)[0]?.name).toBe('F');
  });

  it('triadas, suspendidos y add9 llegan a la segunda', () => {
    for (const quality of [
      'major',
      'minor',
      'diminished',
      'augmented',
      'sus2',
      'sus4',
      'add9',
    ] as const) {
      expect(maxInversion(buildChord(0, quality))).toBe(2);
    }
  });

  it('la inversión se limita al máximo del acorde', () => {
    const c = buildChord(0, 'major');
    expect(midis(voiceChord(c, 7))).toEqual(midis(voiceChord(c, 2)));
    expect(midis(voiceChord(c, -3))).toEqual(midis(voiceChord(c, 0)));
  });

  it('cada inversión conserva las mismas clases de nota', () => {
    for (const quality of CHORD_QUALITIES) {
      for (let pc = 0; pc < 12; pc++) {
        const chord = buildChord(pc, quality);
        const base = new Set(chord.notes.map((n) => n.pitchClass));
        for (let k = 0; k <= maxInversion(chord); k++) {
          const notes = voiceChord(chord, k);
          expect(new Set(notes.map((n) => n.midi % 12))).toEqual(base);
          expect(notes[0]?.midi).toBeLessThan(notes.at(-1)?.midi ?? 0);
          expect(notes.at(-1)?.midi).toBeLessThanOrEqual(110);
        }
      }
    }
  });

  it('el bajo de cada inversión es la nota esperada', () => {
    const c = buildChord(0, 'major');
    expect(voiceChord(c, 1)[0]?.role).toBe('third');
    expect(voiceChord(c, 2)[0]?.role).toBe('fifth');
  });

  it('identifica la nota que pasa arriba', () => {
    const c = buildChord(0, 'major');
    expect(raisedNote(c, 0)).toBeNull();
    expect(raisedNote(c, 1)?.role).toBe('root');
    expect(raisedNote(c, 2)?.role).toBe('third');
    expect(raisedNote(buildChord(7, 'dominant7'), 3)?.role).toBe('fifth');
  });

  it('etiqueta las inversiones', () => {
    expect(inversionLabel(0)).toBe('Fundamental');
    expect(inversionLabel(3)).toBe('3.ª inversión');
  });
});

describe('movimiento entre voces', () => {
  it('suma la distancia de cada voz', () => {
    expect(voiceMovement([60, 64, 67], [60, 65, 69])).toBe(3);
    expect(voiceMovement([60, 64, 67], [60, 64, 67])).toBe(0);
  });

  it('con distinto número de notas las sobrantes no cuestan', () => {
    expect(voiceMovement([60, 64, 67], [60, 64, 67, 70])).toBe(0);
    expect(voiceMovement([60, 64, 67, 70], [60, 64, 67])).toBe(0);
    expect(voiceMovement([60, 64, 67], [62, 65, 69, 72])).toBe(5);
  });

  it('no depende del orden en que llegan las notas', () => {
    expect(voiceMovement([67, 60, 64], [69, 65, 60])).toBe(3);
  });
});

describe('sugerencia de inversión', () => {
  const c = [60, 64, 67];

  it('de Do a Fa la mejor es Do-Fa-La (segunda inversión, 3 semitonos)', () => {
    const result = suggestVoicing(buildChord(5, 'major'), c);
    expect(midis(result.notes)).toEqual([60, 65, 69]);
    expect(result.inversion).toBe(2);
    expect(result.movement).toBe(3);
  });

  it('de Do a Sol la mejor es Si-Re-Sol (primera inversión una octava abajo, 3 semitonos)', () => {
    const result = suggestVoicing(buildChord(7, 'major'), c);
    expect(midis(result.notes)).toEqual([59, 62, 67]);
    expect(result.inversion).toBe(1);
    expect(result.octaveShift).toBe(-12);
    expect(result.movement).toBe(3);
  });

  it('de Do a La menor la mejor es Do-Mi-La (primera inversión, 2 semitonos)', () => {
    const result = suggestVoicing(buildChord(9, 'minor'), c);
    expect(midis(result.notes)).toEqual([60, 64, 69]);
    expect(result.inversion).toBe(1);
    expect(result.movement).toBe(2);
  });

  it('con el mismo acorde gana el estado fundamental', () => {
    const result = suggestVoicing(buildChord(0, 'major'), c);
    expect(result).toMatchObject({ inversion: 0, octaveShift: 0, movement: 0 });
  });

  it('sin disposición anterior devuelve la fundamental', () => {
    expect(suggestVoicing(buildChord(2, 'minor'), null)).toMatchObject({
      inversion: 0,
      octaveShift: 0,
      movement: 0,
    });
    expect(suggestVoicing(buildChord(2, 'minor'), [])).toMatchObject({ inversion: 0 });
  });

  it('de G7 a Cmaj7 la voz sensible sube y la séptima baja', () => {
    const g7 = midis(voiceChord(buildChord(7, 'dominant7'), 1, -12)); // B-D-F-G
    const result = suggestVoicing(buildChord(0, 'major7'), g7);
    expect(result.movement).toBeLessThanOrEqual(4);
  });

  it('no es peor que la fundamental en ninguna pareja de acordes mayores y menores', () => {
    for (let a = 0; a < 12; a++) {
      for (let b = 0; b < 12; b++) {
        for (const q of ['major', 'minor'] as const) {
          const from = midis(voiceChord(buildChord(a, 'major')));
          const target = buildChord(b, q);
          const best = suggestVoicing(target, from);
          const root = voiceMovement(from, midis(voiceChord(target)));
          expect(best.movement).toBeLessThanOrEqual(root);
          expect(best.notes[0]?.midi).toBeGreaterThanOrEqual(VOICING_LOW);
          expect(best.notes.at(-1)?.midi).toBeLessThanOrEqual(VOICING_HIGH);
        }
      }
    }
  });
});

describe('conducción de una progresión', () => {
  it('la de los 50 en Do mayor se mueve poco', () => {
    const chords = [
      buildChord(0, 'major'),
      buildChord(9, 'minor'),
      buildChord(5, 'major'),
      buildChord(7, 'major'),
    ];
    const voicings = voiceLead(chords);
    expect(voicings).toHaveLength(4);
    expect(voicings[0]).toMatchObject({ inversion: 0, movement: 0 });
    const total = voicings.reduce((sum, v) => sum + v.movement, 0);
    expect(total).toBeLessThanOrEqual(10);
    voicings.forEach((v) => {
      expect(v.notes[0]?.midi).toBeGreaterThanOrEqual(VOICING_LOW);
      expect(v.notes.at(-1)?.midi).toBeLessThanOrEqual(VOICING_HIGH);
    });
  });

  it('no deriva hacia los extremos en una progresión larga', () => {
    const chords = Array.from({ length: 48 }, (_, i) =>
      buildChord([0, 7, 9, 5][i % 4] as number, i % 4 === 2 ? 'minor' : 'major'),
    );
    for (const voicing of voiceLead(chords)) {
      expect(voicing.notes[0]?.midi).toBeGreaterThanOrEqual(VOICING_LOW);
      expect(voicing.notes.at(-1)?.midi).toBeLessThanOrEqual(VOICING_HIGH);
    }
  });
});
