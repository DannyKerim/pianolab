import { describe, expect, it } from 'vitest';
import {
  chordTemplate,
  ChordDecider,
  matchChord,
  pitchClassesOf,
  rivalsOf,
  type AnalysisFrame,
} from '../../src/core/listen';
import { validate } from '../../src/core/practice/validator';
import { buildChord, buildChordFromName, chordSymbol } from '../../src/core/theory/chords';
import { CHORD_QUALITIES } from '../../src/core/theory/chords';
import type { Chord } from '../../src/core/theory/types';

const C = buildChord(0, 'major');
const symbols = (list: { chord: Chord }[]) =>
  list.map((item) => chordSymbol(item.chord, 'americana'));

/** Ventana sintética: el cromagrama ideal de unas notas y esas notas como candidatas. */
function frame(midis: readonly number[], extra: Partial<AnalysisFrame> = {}): AnalysisFrame {
  const pitches = new Float32Array(128);
  for (const midi of midis) pitches[midi] = 1;
  return {
    time: 1000,
    levelDb: -30,
    peak: 0.2,
    sounding: true,
    chroma: chordTemplate([...new Set(midis.map((midi) => midi % 12))]),
    notes: midis.map((midi) => ({ midi, salience: 1 })),
    dominant: midis[0] ?? null,
    dominantCents: 0,
    flux: 0,
    onset: false,
    onsetTime: null,
    reference: false,
    pitches,
    ...extra,
  };
}

describe('rivalsOf', () => {
  it('incluye la misma raíz con otra calidad, el relativo y los acordes con dos notas comunes', () => {
    const rivals = symbols(rivalsOf(C).filter((rival) => !rival.partial));
    expect(rivals).toEqual(
      expect.arrayContaining(['Cm', 'Cdim', 'Csus2', 'C7', 'Cmaj7', 'Am', 'Em']),
    );
    expect(rivals).not.toContain('C');
    expect(rivals).not.toContain('F#');
  });

  it('marca como incompletos los rivales contenidos en el acorde', () => {
    const rivals = rivalsOf(buildChord(0, 'dominant7'));
    const edim = rivals.find((rival) => chordSymbol(rival.chord, 'americana') === 'Edim');
    expect(edim?.partial).toBe(true);
    expect(rivals.find((rival) => chordSymbol(rival.chord, 'americana') === 'C')?.partial).toBe(
      true,
    );
    expect(rivals.find((rival) => chordSymbol(rival.chord, 'americana') === 'Cmaj7')?.partial).toBe(
      false,
    );
  });
});

describe('matchChord', () => {
  it('acepta el acorde esperado y rechaza sus rivales', () => {
    const chroma = chordTemplate([0, 4, 7]);
    expect(matchChord(chroma, C).accepted).toBe(true);
    for (const name of ['A', 'E'] as const) {
      const minor = buildChordFromName(name, 'minor');
      const result = matchChord(chroma, minor);
      expect(result.accepted).toBe(false);
      expect(chordSymbol(result.best.chord, 'americana')).toBe('C');
    }
  });

  it('no da por bueno un acorde incompleto ni uno con una nota de más', () => {
    const dyad = matchChord(chordTemplate([0, 4]), C);
    expect(dyad.accepted).toBe(false);
    expect(dyad.best.partial).toBe(true);
    const seventh = matchChord(chordTemplate([0, 4, 7, 10]), C);
    expect(seventh.accepted).toBe(false);
    expect(chordSymbol(seventh.best.chord, 'americana')).toBe('C7');
  });

  it('con plantillas ideales, cada calidad solo se acepta a sí misma', () => {
    for (const quality of CHORD_QUALITIES) {
      const chord = buildChord(2, quality);
      const chroma = chordTemplate(pitchClassesOf(chord));
      expect(matchChord(chroma, chord).accepted, quality).toBe(true);
      for (const rival of rivalsOf(chord)) {
        expect(
          matchChord(chroma, rival.chord).accepted && !rival.partial,
          `${quality} contra ${chordSymbol(rival.chord, 'americana')}`,
        ).toBe(false);
      }
    }
  });
});

describe('ChordDecider', () => {
  // Sin la espera tras el ataque, para ver la decisión de cada ventana suelta.
  const immediate = { attackHold: 0 };

  it('entrega notas que validan como acierto solo si acepta el acorde', () => {
    const decider = new ChordDecider(immediate);
    decider.expect([C]);
    const ok = decider.push(frame([48, 64, 67], { onset: true, onsetTime: 990 }));
    expect(ok.accepted).toBe(true);
    expect(ok.onset).toBe(true);
    expect(ok.time).toBe(990);
    expect(validate({ chord: C }, ok.notes).status).toBe('ok');
  });

  it('si suena otro acorde, entrega la hipótesis rival para decir qué falta o sobra', () => {
    const decider = new ChordDecider(immediate);
    decider.expect([C]);
    const decision = decider.push(frame([48, 52, 55, 58], { onset: true, onsetTime: 990 }));
    expect(decision.accepted).toBe(false);
    expect(decision.reason).toBe('rival');
    const verdict = validate({ chord: C }, decision.notes);
    expect(verdict.status).not.toBe('ok');
    expect(verdict.extra.map((note) => note.midi % 12)).toContain(10);
  });

  it('un acorde incompleto deja ver la nota que falta', () => {
    const decider = new ChordDecider(immediate);
    const c7 = buildChord(0, 'dominant7');
    decider.expect([c7]);
    const decision = decider.push(frame([48, 52, 55], { onset: true, onsetTime: 990 }));
    expect(decision.accepted).toBe(false);
    const verdict = validate({ chord: c7 }, decision.notes);
    expect(verdict.missing.map((note) => note.pitchClass)).toEqual([10]);
  });

  it('nunca entrega el acorde esperado completo si no lo acepta', () => {
    const decider = new ChordDecider({ ...immediate, threshold: 0.99 });
    decider.expect([C]);
    const decision = decider.push(frame([48, 52, 55, 62]));
    expect(decision.accepted).toBe(false);
    expect(validate({ chord: C }, decision.notes).status).not.toBe('ok');
  });

  it('pone el bajo del símbolo como nota más grave', () => {
    const decider = new ChordDecider(immediate);
    const slash = buildChord(0, 'major', { bass: 'E' });
    decider.expect([slash]);
    const decision = decider.push(frame([52, 60, 67]));
    expect(decision.accepted).toBe(true);
    expect((decision.notes[0] as number) % 12).toBe(4);
  });

  it('mantiene el acierto mientras suena y suelta las notas tras dos ventanas de silencio', () => {
    const decider = new ChordDecider(immediate);
    decider.expect([C]);
    decider.push(frame([60, 64, 67]));
    const decaying = decider.push(frame([60, 64], { chroma: chordTemplate([0, 4]) }));
    expect(decaying.accepted).toBe(true);
    const silent = frame([], { sounding: false });
    expect(decider.push(silent).notes).toHaveLength(3);
    expect(decider.push(silent).notes).toEqual([]);
  });

  it('un acorde nuevo esperado vuelve a exigir el acierto', () => {
    const decider = new ChordDecider(immediate);
    decider.expect([C]);
    decider.push(frame([60, 64, 67]));
    decider.expect([buildChordFromName('A', 'minor')]);
    expect(decider.push(frame([60, 64, 67])).accepted).toBe(false);
  });

  it('tras un ataque espera unas ventanas antes de entregar notas que no acepta', () => {
    const decider = new ChordDecider({ attackHold: 3 });
    decider.expect([C]);
    const wrong = [57, 60, 64];
    const first = decider.push(frame(wrong, { onset: true, onsetTime: 990 }));
    expect(first.notes).toEqual([]);
    decider.push(frame(wrong));
    decider.push(frame(wrong));
    const after = decider.push(frame(wrong));
    expect(after.notes.length).toBeGreaterThan(0);
    expect(after.onset).toBe(true);
    expect(after.time).toBe(990);
  });

  it('sin acorde esperado reconoce el que suena', () => {
    const decider = new ChordDecider(immediate);
    const decision = decider.push(frame([57, 60, 64]));
    expect(decision.accepted).toBeNull();
    expect(decision.heard && chordSymbol(decision.heard, 'americana')).toBe('Am');
    expect(decision.notes).toEqual([57, 60, 64]);
  });
});
