import { describe, expect, it } from 'vitest';
import {
  DEFAULT_VALIDATION,
  validate,
  validateWindow,
  type ChordTarget,
  type ValidationOptions,
} from '../../src/core/practice';
import { buildChord } from '../../src/core/theory';
import { SimulatedInput } from '../../src/engines/input';
import { CHORD_SPECS, PASSES, SCENARIOS } from './validator-cases';

const exact: ValidationOptions = { ...DEFAULT_VALIDATION, octave: 'exact', inversion: 'exact' };

function target(quality: (typeof CHORD_SPECS)[number]['quality'], root = 0, inversion = 0) {
  return { chord: buildChord(root, quality), inversion } satisfies ChordTarget;
}

describe('la tabla cubre las 12 calidades', () => {
  it('tiene las 12 calidades y todas sus inversiones', () => {
    expect(new Set(CHORD_SPECS.map((spec) => spec.quality)).size).toBe(12);
    for (const spec of CHORD_SPECS) {
      const expected = spec.pitchClasses.length === 4 && spec.quality !== 'add9' ? 4 : 3;
      expect(spec.inversions, spec.quality).toHaveLength(expected);
    }
  });
});

describe.each(CHORD_SPECS)('$quality', (spec) => {
  const { quality, inversions, pitchClasses, foreign } = spec;

  it.each(inversions.map((notes, inversion) => ({ inversion, notes })))(
    'la inversión $inversion es un acierto en cualquier configuración',
    ({ inversion, notes }) => {
      expect(validate(target(quality), notes).status).toBe('ok');
      expect(validate(target(quality, 0, inversion), notes, exact)).toMatchObject({
        status: 'ok',
        bass: 'ok',
        missing: [],
        extra: [],
      });
    },
  );

  it.each(inversions.map((notes, inversion) => ({ inversion, notes })))(
    'la inversión $inversion no vale como otra cuando se exige',
    ({ inversion, notes }) => {
      const other = (inversion + 1) % inversions.length;
      const verdict = validate(target(quality, 0, other), notes, exact);
      expect(verdict.status).not.toBe('ok');
    },
  );

  it('quitar cada nota deja un parcial que nombra la que falta', () => {
    const notes = inversions[0] as number[];
    for (const [index, pitchClass] of pitchClasses.entries()) {
      const played = notes.filter((midi) => midi % 12 !== pitchClass);
      const verdict = validate(target(quality), played);
      expect(verdict.status, `sin ${index}`).toBe('partial');
      expect(verdict.missing.map((note) => note.pitchClass)).toEqual([pitchClass]);
    }
  });

  it('una nota ajena al acorde sobra y deja un parcial', () => {
    const verdict = validate(target(quality), [...(inversions[0] as number[]), foreign]);
    expect(verdict.status).toBe('partial');
    expect(verdict.extra).toEqual([{ midi: foreign, reason: 'foreign' }]);
  });

  it('duplicar la raíz una octava abajo es correcto y, en estricto, sobra', () => {
    const played = [48, ...(inversions[0] as number[])];
    expect(validate(target(quality), played).status).toBe('ok');
    const strict = validate(target(quality), played, {
      ...DEFAULT_VALIDATION,
      duplicates: 'strict',
    });
    expect(strict.extra.map((note) => note.reason)).toEqual(['duplicate']);
  });

  it('funciona con las 12 raíces', () => {
    for (let root = 0; root < 12; root++) {
      const played = (inversions[0] as number[]).map((midi) => midi + root);
      const verdict = validate(target(quality, root), played);
      expect(verdict.status, `raíz ${root}`).toBe('ok');
      const withoutRoot = played.filter((midi) => midi % 12 !== root);
      expect(validate(target(quality, root), withoutRoot).missing[0]?.role).toBe('root');
    }
  });

  it('el acorde de otra raíz no se confunde con este', () => {
    const verdict = validate(
      target(quality),
      (inversions[0] as number[]).map((midi) => midi + 1),
    );
    expect(['error', 'partial']).toContain(verdict.status);
    expect(verdict.status).not.toBe('ok');
  });
});

describe('escenarios de configuración (Do mayor)', () => {
  it.each(SCENARIOS)('$id', (scenario) => {
    const verdict = validate(
      { chord: buildChord(0, 'major'), inversion: scenario.inversion },
      scenario.played,
      { ...DEFAULT_VALIDATION, ...scenario.options },
    );
    expect(verdict.status).toBe(scenario.expect.status);
    if (scenario.expect.missing)
      expect(verdict.missing.map((note) => note.pitchClass)).toEqual(scenario.expect.missing);
    if (scenario.expect.extra)
      expect(verdict.extra.map((note) => note.midi)).toEqual(scenario.expect.extra);
    if (scenario.expect.bass) expect(verdict.bass).toBe(scenario.expect.bass);
  });
});

describe('secuencias MIDI simuladas dentro de una ventana', () => {
  const span = { from: 1000, to: 3000 };

  it.each(PASSES)('$id', (pass) => {
    const source = new SimulatedInput('midi');
    pass.notes.forEach((midi, index) => {
      source.feed({
        t: span.from + pass.offset + index * pass.gap,
        kind: 'on',
        midi,
        velocity: 0.8,
      });
    });
    const frames = source.frames.map((frame) => ({ t: frame.t, notes: frame.notes }));
    const result = validateWindow(target('major'), frames, span);
    expect(result.verdict.status).toBe(pass.expect.status);
    if (pass.expect.deviationMs !== undefined)
      expect(result.deviationMs).toBe(pass.expect.deviationMs);
  });

  it('el pedal mantiene el acorde aunque se suelten las teclas', () => {
    const source = new SimulatedInput('midi');
    source.feed({ t: 1000, kind: 'sustain', down: true });
    for (const midi of [60, 64, 67]) source.feed({ t: 1010, kind: 'on', midi, velocity: 0.7 });
    for (const midi of [60, 64, 67]) source.feed({ t: 1200, kind: 'off', midi });
    expect(source.frames.at(-1)?.notes).toEqual([60, 64, 67]);
    const frames = source.frames.map((frame) => ({ t: frame.t, notes: frame.notes }));
    expect(validate(target('major'), frames.at(-1)?.notes ?? []).status).toBe('ok');
    source.feed({ t: 1500, kind: 'sustain', down: false });
    expect(source.frames.at(-1)?.notes).toEqual([]);
  });

  it('una progresión completa: cuatro acordes en cuatro ventanas', () => {
    const progression = [
      { chord: buildChord(0, 'major'), notes: [60, 64, 67] },
      { chord: buildChord(7, 'major'), notes: [59, 62, 67] },
      { chord: buildChord(9, 'minor'), notes: [60, 64, 69] },
      { chord: buildChord(5, 'major'), notes: [60, 65, 69] },
    ];
    const source = new SimulatedInput('midi');
    progression.forEach((step, index) => {
      const at = index * 2000 + 40;
      for (const midi of step.notes) source.feed({ t: at, kind: 'on', midi, velocity: 0.8 });
      for (const midi of step.notes) source.feed({ t: at + 1500, kind: 'off', midi });
    });
    const frames = source.frames.map((frame) => ({ t: frame.t, notes: frame.notes }));
    const results = progression.map((step, index) =>
      validateWindow({ chord: step.chord }, frames, {
        from: index * 2000,
        to: index * 2000 + 2000,
      }),
    );
    expect(results.map((result) => result.verdict.status)).toEqual(['ok', 'ok', 'ok', 'ok']);
    expect(results.map((result) => result.deviationMs)).toEqual([40, 40, 40, 40]);
  });
});
