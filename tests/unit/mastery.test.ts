import { describe, expect, it } from 'vitest';
import {
  DAY_MS,
  MAX_LEVEL,
  buildDegreeQuestion,
  buildQualityQuestion,
  cadenceFor,
  degreeChords,
  effectiveLevel,
  numeralsFor,
  parseItemId,
  pickNext,
  qualityItemId,
  recordAnswer,
  reviewInterval,
  WHITE_ROOTS,
  type MasteryRecord,
} from '../../src/core/practice';
import { buildKey, chordSymbol } from '../../src/core/theory';

const T0 = 1_700_000_000_000;

function record(partial: Partial<MasteryRecord> & { id: string }): MasteryRecord {
  return {
    kind: 'quality',
    level: 0,
    dueAt: T0,
    hits: 0,
    misses: 0,
    updatedAt: T0,
    ...partial,
  };
}

/** Generador determinista de una secuencia fija, que cicla. */
function seq(...values: number[]) {
  let i = 0;
  return () => values[i++ % values.length] as number;
}

describe('Leitner', () => {
  it('un acierto sube una caja y aplaza el repaso según la caja', () => {
    let current: MasteryRecord | undefined;
    const expected = [1, 3, 7, 14, 30];
    for (let step = 0; step < 5; step++) {
      current = recordAnswer(current, 'quality:minor:all', 'quality', true, T0);
      expect(current.level).toBe(step + 1);
      expect(current.dueAt).toBe(T0 + (expected[step] as number) * DAY_MS);
    }
    expect(current?.hits).toBe(5);
  });

  it('no pasa de la caja 5', () => {
    const top = record({ id: 'a', level: MAX_LEVEL });
    const next = recordAnswer(top, 'a', 'quality', true, T0);
    expect(next.level).toBe(MAX_LEVEL);
    expect(next.dueAt).toBe(T0 + reviewInterval(MAX_LEVEL));
  });

  it('un fallo vuelve a la caja 0 y deja el elemento pendiente de inmediato', () => {
    const learned = record({ id: 'a', level: 4, dueAt: T0 + 14 * DAY_MS, hits: 4 });
    const failed = recordAnswer(learned, 'a', 'quality', false, T0 + DAY_MS);
    expect(failed).toMatchObject({ level: 0, dueAt: T0 + DAY_MS, misses: 1, hits: 4 });
  });

  it('el primer fallo de un elemento nuevo crea su registro', () => {
    expect(recordAnswer(undefined, 'degree:major:5', 'degree', false, T0)).toEqual({
      id: 'degree:major:5',
      kind: 'degree',
      level: 0,
      dueAt: T0,
      hits: 0,
      misses: 1,
      updatedAt: T0,
    });
  });

  it('lo que no se repasa se olvida: la caja efectiva baja con el retraso', () => {
    const r = record({ id: 'a', level: 3, dueAt: T0, hits: 3 });
    expect(effectiveLevel(r, T0 - 1)).toBe(3);
    expect(effectiveLevel(r, T0 + 6 * DAY_MS)).toBe(3);
    expect(effectiveLevel(r, T0 + 7 * DAY_MS)).toBe(2);
    expect(effectiveLevel(r, T0 + 21 * DAY_MS)).toBe(0);
    expect(effectiveLevel(undefined, T0)).toBe(0);
  });
});

describe('pickNext', () => {
  const ids = ['a', 'b', 'c', 'd'];

  it('sin historial elige entre los que no se han visto', () => {
    const picked = new Set<string>();
    for (const value of [0, 0.3, 0.6, 0.99]) picked.add(pickNext(ids, new Map(), T0, () => value));
    expect(picked).toEqual(new Set(ids));
  });

  it('lo fallado reaparece antes que lo que aún no se ha visto', () => {
    const records = new Map([
      ['b', record({ id: 'b', level: 0, misses: 1, dueAt: T0 })],
      ['a', record({ id: 'a', level: 1, hits: 1, dueAt: T0 + DAY_MS })],
    ]);
    expect(pickNext(ids, records, T0 + 1000, () => 0.5)).toBe('b');
  });

  it('entre lo pendiente las cajas bajas salen más a menudo', () => {
    const records = new Map([
      ['a', record({ id: 'a', level: 3, dueAt: T0 - 1000 })],
      ['b', record({ id: 'b', level: 1, dueAt: T0 - 500 })],
      ['c', record({ id: 'c', level: 2, dueAt: T0 - 2000 })],
    ]);
    const counts = { a: 0, b: 0, c: 0 };
    for (let i = 0; i < 300; i++) {
      counts[pickNext(['a', 'b', 'c'], records, T0, () => i / 300) as 'a' | 'b' | 'c']++;
    }
    expect(counts.b).toBeGreaterThan(counts.c);
    expect(counts.c).toBeGreaterThan(counts.a);
    expect(counts.a).toBeGreaterThan(0);
  });

  it('no repite el elemento recién preguntado si hay otros', () => {
    const records = new Map([['b', record({ id: 'b', misses: 2, dueAt: T0 })]]);
    expect(pickNext(ids, records, T0, () => 0, 'b')).not.toBe('b');
    expect(pickNext(['b'], records, T0, () => 0, 'b')).toBe('b');
  });

  it('si todo está al día decide el azar entre todo, sin orden fijo', () => {
    const records = new Map(
      ids.map((id, index) => [
        id,
        record({ id, level: 1, hits: 1, dueAt: T0 + (index + 1) * DAY_MS }),
      ]),
    );
    const picked = new Set<string>();
    for (const value of [0, 0.3, 0.6, 0.99]) picked.add(pickNext(ids, records, T0, () => value));
    expect(picked).toEqual(new Set(ids));
  });

  it('con dos elementos al día no fuerza la alternancia', () => {
    const records = new Map(
      ['a', 'b'].map((id) => [id, record({ id, level: 1, hits: 1, dueAt: T0 + DAY_MS })]),
    );
    const sequence = [0.1, 0.1, 0.9, 0.1, 0.9, 0.9].map((value) =>
      pickNext(['a', 'b'], records, T0, () => value),
    );
    expect(sequence).toEqual(['a', 'a', 'b', 'a', 'b', 'b']);
  });

  it('con un fallo recién registrado el fallado sale de nuevo tras otra pregunta', () => {
    const records = new Map<string, MasteryRecord>();
    let next = pickNext(ids, records, T0, seq(0.1));
    records.set(next, recordAnswer(undefined, next, 'quality', false, T0));
    const failed = next;
    const second = pickNext(ids, records, T0, seq(0.1), failed);
    expect(second).not.toBe(failed);
    records.set(second, recordAnswer(undefined, second, 'quality', true, T0));
    next = pickNext(ids, records, T0, seq(0.1), second);
    expect(next).toBe(failed);
  });

  it('lanza error sin elementos', () => {
    expect(() => pickNext([], new Map(), T0)).toThrow();
  });
});

describe('preguntas', () => {
  const options = [
    { value: 'major', label: 'Mayor' },
    { value: 'minor', label: 'Menor' },
  ];

  it('analiza los identificadores', () => {
    expect(parseItemId('quality:minor:white')).toEqual({
      kind: 'quality',
      quality: 'minor',
      scope: 'white',
    });
    expect(parseItemId('degree:minor:5')).toEqual({ kind: 'degree', mode: 'minor', degree: 5 });
    expect(parseItemId('skill:inversion-1')).toBeNull();
    expect(parseItemId('degree:major:9')).toBeNull();
  });

  it('en teclas blancas la raíz es siempre blanca', () => {
    for (let i = 0; i < 40; i++) {
      const q = buildQualityQuestion('major', 'white', options, () => i / 40);
      expect(WHITE_ROOTS).toContain(q.chords[0]?.rootPitchClass);
      expect(q.itemId).toBe(qualityItemId('major', 'white'));
      expect(q.correct).toBe('major');
      expect(q.chords).toHaveLength(1);
    }
  });

  it('con las 12 raíces aparecen las 12', () => {
    const roots = new Set<number>();
    for (let i = 0; i < 12; i++) {
      roots.add(
        buildQualityQuestion('minor', 'all', options, () => i / 12).chords[0]
          ?.rootPitchClass as number,
      );
    }
    expect(roots.size).toBe(12);
  });

  it('la pregunta de grado suena la cadencia y después el acorde', () => {
    const q = buildDegreeQuestion('major', 5, [{ value: '5', label: 'V' }], () => 0);
    expect(q.key).toMatchObject({ tonic: 'C', mode: 'major' });
    expect(q.chords.map((c) => chordSymbol(c, 'americana'))).toEqual(['C', 'F', 'G', 'C', 'G']);
    expect(q.correct).toBe('5');
    expect(q.itemId).toBe('degree:major:5');
  });

  it('en menor el quinto grado suena mayor', () => {
    const key = buildKey(9, 'minor');
    expect(degreeChords(key).map((c) => chordSymbol(c, 'americana'))).toEqual([
      'Am',
      'Bdim',
      'C',
      'Dm',
      'E',
      'F',
      'G',
    ]);
    expect(cadenceFor(key).map((c) => chordSymbol(c, 'americana'))).toEqual([
      'Am',
      'Dm',
      'E',
      'Am',
    ]);
  });

  it('en las 24 tonalidades el último acorde es el del grado preguntado', () => {
    for (const mode of ['major', 'minor'] as const) {
      for (let degree = 1; degree <= 7; degree++) {
        for (let tonic = 0; tonic < 12; tonic++) {
          const q = buildDegreeQuestion(mode, degree as 1, [], () => tonic / 12 + 0.001);
          expect(q.key?.mode).toBe(mode);
          const expected = degreeChords(q.key!)[degree - 1];
          expect(q.chords.at(-1)).toEqual(expected);
          expect(q.chords).toHaveLength(5);
        }
      }
    }
  });

  it('los números romanos de cada modo', () => {
    expect(numeralsFor('major')).toEqual(['I', 'ii', 'iii', 'IV', 'V', 'vi', 'vii°']);
    expect(numeralsFor('minor')).toEqual(['i', 'ii°', 'III', 'iv', 'V', 'VI', 'VII']);
  });
});
