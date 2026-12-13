import { describe, expect, it } from 'vitest';
import {
  DEFAULT_VALIDATION,
  targetMidis,
  validate,
  validateWindow,
  type ChordTarget,
  type ValidationOptions,
} from '../../src/core/practice';
import { buildChord, withBass } from '../../src/core/theory';

const C = { chord: buildChord(0, 'major') } satisfies ChordTarget;
const opts = (patch: Partial<ValidationOptions>): ValidationOptions => ({
  ...DEFAULT_VALIDATION,
  ...patch,
});

describe('validate: configuración por defecto', () => {
  it('acepta el acorde completo en cualquier octava e inversión', () => {
    expect(validate(C, [60, 64, 67]).status).toBe('ok');
    expect(validate(C, [64, 67, 72]).status).toBe('ok');
    expect(validate(C, [48, 76, 91]).status).toBe('ok');
  });

  it('sin notas devuelve empty', () => {
    expect(validate(C, [])).toMatchObject({ status: 'empty', correct: [], extra: [] });
    expect(validate(C, []).missing).toHaveLength(3);
  });

  it('un acorde incompleto es parcial y dice qué falta', () => {
    const verdict = validate(C, [60, 64]);
    expect(verdict.status).toBe('partial');
    expect(verdict.correct).toEqual([60, 64]);
    expect(verdict.missing.map((note) => [note.name, note.role])).toEqual([['G', 'fifth']]);
    expect(verdict.extra).toEqual([]);
  });

  it('una nota extra con el acorde completo es parcial', () => {
    const verdict = validate(C, [60, 64, 67, 70]);
    expect(verdict.status).toBe('partial');
    expect(verdict.extra).toEqual([{ midi: 70, reason: 'foreign' }]);
    expect(verdict.missing).toEqual([]);
  });

  it('el acorde equivocado es error', () => {
    expect(validate(C, [62, 65, 69]).status).toBe('error');
    expect(validate(C, [60, 62, 66]).status).toBe('error');
  });

  it('una sola nota correcta cuenta como progreso', () => {
    expect(validate(C, [64]).status).toBe('partial');
  });

  it('la raíz duplicada en dos octavas no es un error', () => {
    expect(validate(C, [48, 60, 64, 67]).status).toBe('ok');
  });

  it('indica en qué tecla se espera cada nota que falta', () => {
    const missing = validate(C, [60]).missing;
    expect(missing.map((note) => note.midi)).toEqual([64, 67]);
  });
});

describe('validate: duplicaciones estrictas', () => {
  it('la repetición cuenta como sobrante con motivo duplicate', () => {
    const verdict = validate(C, [48, 60, 64, 67], opts({ duplicates: 'strict' }));
    expect(verdict.status).toBe('partial');
    expect(verdict.extra).toEqual([{ midi: 60, reason: 'duplicate' }]);
    expect(verdict.correct).toEqual([48, 64, 67]);
  });
});

describe('validate: octava exacta', () => {
  const exact = opts({ octave: 'exact' });

  it('acepta la disposición esperada', () => {
    expect(validate(C, [60, 64, 67], exact).status).toBe('ok');
  });

  it('una nota en otra octava falta y sobra a la vez', () => {
    const verdict = validate(C, [60, 64, 79], exact);
    expect(verdict.status).toBe('partial');
    expect(verdict.missing.map((note) => note.midi)).toEqual([67]);
    expect(verdict.extra).toEqual([{ midi: 79, reason: 'foreign' }]);
  });

  it('usa la disposición indicada en el objetivo', () => {
    const target = { chord: C.chord, midi: [64, 67, 72] };
    expect(validate(target, [64, 67, 72], exact).status).toBe('ok');
    expect(validate(target, [60, 64, 67], exact).status).toBe('partial');
  });
});

describe('validate: inversión exigida', () => {
  const strict = opts({ inversion: 'exact' });

  it('con la inversión pedida el bajo debe ser el de esa inversión', () => {
    const first = { chord: C.chord, inversion: 1 };
    expect(validate(first, [64, 67, 72], strict).status).toBe('ok');
    const wrong = validate(first, [60, 64, 67], strict);
    expect(wrong.status).toBe('partial');
    expect(wrong.bass).toBe('wrong');
  });

  it('sin exigirla cualquier inversión vale', () => {
    const verdict = validate({ chord: C.chord, inversion: 1 }, [60, 64, 67]);
    expect(verdict.status).toBe('ok');
    expect(verdict.bass).toBe('none');
  });

  it('segunda inversión: el bajo es la quinta', () => {
    const second = { chord: C.chord, inversion: 2 };
    expect(validate(second, [67, 72, 76], strict).status).toBe('ok');
    expect(validate(second, [64, 67, 72], strict).bass).toBe('wrong');
  });
});

describe('validate: acorde con bajo', () => {
  const slash = { chord: withBass(buildChord(0, 'major'), 'E') };

  it('exige que la nota más grave sea el bajo aunque no se pida inversión', () => {
    expect(validate(slash, [52, 60, 67], DEFAULT_VALIDATION).status).toBe('ok');
    expect(validate(slash, [60, 64, 67]).bass).toBe('wrong');
    expect(validate(slash, [60, 64, 67]).status).toBe('partial');
  });

  it('un bajo que no es del acorde (C/D) también hay que tocarlo', () => {
    const odd = { chord: withBass(buildChord(0, 'major'), 'D') };
    const verdict = validate(odd, [60, 64, 67]);
    expect(verdict.missing.map((note) => note.role)).toEqual(['bass']);
    expect(validate(odd, [50, 60, 64, 67]).status).toBe('ok');
  });
});

describe('targetMidis', () => {
  it('coloca el acorde en su inversión y añade el bajo', () => {
    expect(targetMidis({ chord: C.chord, inversion: 1 })).toEqual([64, 67, 72]);
    expect(targetMidis({ chord: withBass(C.chord, 'E') })).toEqual([52, 60, 64, 67]);
  });
});

describe('validateWindow', () => {
  const frames = [
    { t: 1000, notes: [60] },
    { t: 1100, notes: [60, 64] },
    { t: 1180, notes: [60, 64, 67] },
    { t: 1500, notes: [] },
  ];

  it('se queda con el mejor veredicto y mide la desviación', () => {
    const result = validateWindow(C, frames, { from: 1000, to: 2000 });
    expect(result.verdict.status).toBe('ok');
    expect(result.achievedAt).toBe(1180);
    expect(result.deviationMs).toBe(180);
  });

  it('acepta una nota adelantada con desviación negativa', () => {
    const early = [{ t: 940, notes: [60, 64, 67] }];
    expect(validateWindow(C, early, { from: 1000, to: 2000 }).deviationMs).toBe(-60);
  });

  it('ignora lo que pasa fuera de la ventana', () => {
    const late = [{ t: 2500, notes: [60, 64, 67] }];
    const result = validateWindow(C, late, { from: 1000, to: 2000 });
    expect(result.verdict.status).toBe('empty');
    expect(result.deviationMs).toBeNull();
  });

  it('sin acierto no hay desviación', () => {
    const result = validateWindow(C, [{ t: 1100, notes: [60, 64] }], { from: 1000, to: 2000 });
    expect(result.verdict.status).toBe('partial');
    expect(result.deviationMs).toBeNull();
  });

  it('un fotograma que solo suelta notas no cuenta como intento, salvo que dé acierto', () => {
    const releasing = [
      { t: 1100, notes: [64, 67], onset: false },
      { t: 1200, notes: [67], onset: false },
    ];
    expect(validateWindow(C, releasing, { from: 1000, to: 2000 }).verdict.status).toBe('empty');
    const lifting = [
      { t: 1100, notes: [60, 64, 67, 70], onset: true },
      { t: 1200, notes: [60, 64, 67], onset: false },
    ];
    const result = validateWindow(C, lifting, { from: 1000, to: 2000 });
    expect(result.verdict.status).toBe('ok');
    expect(result.deviationMs).toBe(200);
  });

  it('la desviación sale en milisegundos enteros', () => {
    const result = validateWindow(C, [{ t: 1676.1999999880791, notes: [60, 64, 67] }], {
      from: 1000,
      to: 3000,
    });
    expect(result.deviationMs).toBe(676);
    expect(Number.isInteger(result.deviationMs)).toBe(true);
  });
});
