import { describe, expect, it } from 'vitest';
import { ON_TIME_MS, summarizeRun, type RunOutcome } from '../../src/core/practice';

const ok = (index: number, repetition = 0, deviationMs: number | null = 0): RunOutcome => ({
  index,
  repetition,
  status: 'ok',
  deviationMs,
});
const miss = (
  index: number,
  status: RunOutcome['status'] = 'error',
  repetition = 0,
): RunOutcome => ({ index, repetition, status, deviationMs: null });

describe('summarizeRun', () => {
  it('sin resultados devuelve ceros y nulos', () => {
    expect(summarizeRun([])).toMatchObject({
      total: 0,
      accuracy: 0,
      meanDeviationMs: null,
      meanAbsDeviationMs: null,
      longestStreak: 0,
      perRepetition: [],
      toReview: [],
    });
  });

  it('cuenta cada estado y calcula la precisión', () => {
    const summary = summarizeRun([ok(0), miss(1, 'partial'), miss(2, 'error'), miss(3, 'empty')]);
    expect(summary).toMatchObject({ total: 4, ok: 1, partial: 1, error: 1, empty: 1 });
    expect(summary.accuracy).toBe(0.25);
  });

  it('mide la puntualidad con signo, en valor absoluto y dentro del margen', () => {
    const summary = summarizeRun([ok(0, 0, -80), ok(1, 0, 40), ok(2, 0, ON_TIME_MS + 200)]);
    expect(summary.meanDeviationMs).toBeCloseTo((-80 + 40 + 300) / 3);
    expect(summary.meanAbsDeviationMs).toBeCloseTo((80 + 40 + 300) / 3);
    expect(summary.onTime).toBe(2);
    expect(summary.timed).toBe(3);
  });

  it('un acierto sin medida de tiempo no entra en la puntualidad', () => {
    const summary = summarizeRun([ok(0, 0, null), ok(1, 0, 50)]);
    expect(summary.timed).toBe(1);
    expect(summary.meanDeviationMs).toBe(50);
  });

  it('la racha sigue el orden de la pasada aunque los resultados lleguen desordenados', () => {
    const summary = summarizeRun([
      ok(1, 1),
      ok(0, 1),
      miss(1, 'error', 0),
      ok(0, 0),
      ok(2, 0),
      ok(3, 0),
    ]);
    // Orden de la pasada: ok, fallo, ok, ok y después la segunda vuelta, ok y ok: cuatro seguidos.
    expect(summary.longestStreak).toBe(4);
  });

  it('desglosa la precisión por vuelta', () => {
    const summary = summarizeRun([ok(0, 0), miss(1, 'error', 0), ok(0, 1), ok(1, 1)]);
    expect(summary.perRepetition).toEqual([
      { repetition: 0, ok: 1, total: 2, accuracy: 0.5 },
      { repetition: 1, ok: 2, total: 2, accuracy: 1 },
    ]);
  });

  it('lista los acordes a repasar de más a menos fallados', () => {
    const summary = summarizeRun([
      ok(0, 0),
      miss(1, 'error', 0),
      miss(2, 'partial', 0),
      ok(0, 1),
      miss(1, 'empty', 1),
      ok(2, 1),
    ]);
    expect(summary.toReview).toEqual([
      { index: 1, failures: 2, attempts: 2 },
      { index: 2, failures: 1, attempts: 2 },
    ]);
  });

  it('sin manos no hay desglose por mano', () => {
    expect(summarizeRun([ok(0), ok(1)]).perHand).toEqual([]);
  });

  it('desglosa por mano cuando los golpes la indican', () => {
    const hit = (hand: 'left' | 'right', status: RunOutcome['status'], index = 0): RunOutcome => ({
      index,
      repetition: 0,
      status,
      deviationMs: status === 'ok' ? 10 : null,
      hand,
    });
    const summary = summarizeRun([
      hit('right', 'ok'),
      hit('right', 'ok'),
      hit('right', 'error'),
      hit('left', 'ok'),
      hit('left', 'empty', 1),
    ]);
    expect(summary.perHand).toEqual([
      { hand: 'right', ok: 2, total: 3, accuracy: 2 / 3 },
      { hand: 'left', ok: 1, total: 2, accuracy: 0.5 },
    ]);
    expect(summary.total).toBe(5);
  });
});
