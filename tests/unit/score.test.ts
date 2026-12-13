import { describe, expect, it } from 'vitest';
import {
  SCORE_WEIGHTS,
  cleanlinessCredit,
  reactionCredit,
  scoreSession,
  timingCredit,
  type ScoredAttempt,
} from '../../src/core/practice';

function attempt(
  status: ScoredAttempt['status'],
  fields: Partial<ScoredAttempt> = {},
): ScoredAttempt {
  return { status, deviationMs: null, reactionMs: null, durationMs: 2000, extra: [], ...fields };
}

describe('puntuación (ADR 0027)', () => {
  it('los pesos suman 1', () => {
    const sum = Object.values(SCORE_WEIGHTS).reduce((a, b) => a + b, 0);
    expect(sum).toBeCloseTo(1, 12);
  });

  it('créditos de puntualidad, reacción y limpieza', () => {
    expect([0, 150, 151, 300, 301, -200].map((d) => timingCredit(d, 150))).toEqual([
      1, 1, 0.5, 0.5, 0, 0.5,
    ]);
    expect([0, 2000, 2001, 4000, 4001].map((r) => reactionCredit(r, 2000))).toEqual([
      1, 1, 0.5, 0.5, 0,
    ]);
    expect([0, 1, 2, 5].map(cleanlinessCredit)).toEqual([1, 0.5, 0, 0]);
  });

  it('sesión simulada en fluido: coincide con el cálculo manual', () => {
    const attempts = [
      attempt('ok', { deviationMs: 40 }),
      attempt('ok', { deviationMs: -120 }),
      attempt('partial', { deviationMs: 260 }),
      attempt('partial', { extra: [70] }),
      attempt('error', { extra: [61, 66, 70] }),
      attempt('empty'),
      attempt('ok', { deviationMs: 0 }),
      attempt('ok', { deviationMs: 90 }),
    ];
    const metrics = scoreSession(attempts, { advance: 'follow', windowMs: 150 });
    // Precisión: (4 aciertos + 2 parciales / 2) / 8 = 0,625.
    expect(metrics.accuracy).toBe(0.625);
    // Puntualidad: 40, -120, 0 y 90 valen 1; 260 está entre 150 y 300 y vale 0,5: 4,5 / 5.
    expect(metrics.factors.timing).toBeCloseTo(0.9, 12);
    // Limpieza de los 7 tocados: 1, 1, 1, 0,5, 0, 1, 1 = 5,5 / 7.
    expect(metrics.factors.cleanliness).toBeCloseTo(5.5 / 7, 12);
    // Racha: dos aciertos seguidos como mucho entre 8.
    expect(metrics.longestStreak).toBe(2);
    expect(metrics.factors.streak).toBe(0.25);
    // 100 × (0,5 × 0,625 + 0,25 × 0,9 + 0,15 × 0,7857 + 0,1 × 0,25) = 68,04.
    expect(metrics.score).toBe(68);
    expect(metrics).toMatchObject({ total: 8, ok: 4, partial: 2, error: 1, empty: 1 });
    expect(metrics.onTime).toBe(4);
    expect(metrics.timed).toBe(5);
    expect(metrics.meanDeviationMs).toBeCloseTo((40 - 120 + 260 + 0 + 90) / 5, 9);
    const m = 54;
    const spread = Math.sqrt([40, -120, 260, 0, 90].reduce((sum, d) => sum + (d - m) ** 2, 0) / 5);
    expect(metrics.deviationSpreadMs).toBeCloseTo(spread, 9);
    expect(metrics.extraPerChord).toBeCloseTo(4 / 7, 12);
    expect(metrics.currentStreak).toBe(2);
    expect(metrics.meanReactionMs).toBeNull();
  });

  it('sesión simulada en estricto: la reacción sustituye a la puntualidad', () => {
    const attempts = [
      attempt('ok', { reactionMs: 500 }),
      attempt('partial', { reactionMs: 2500, extra: [63] }),
      attempt('ok', { reactionMs: 300 }),
      attempt('partial', { reactionMs: 6000, forced: true }),
    ];
    const metrics = scoreSession(attempts, { advance: 'wait', windowMs: 150 });
    expect(metrics.accuracy).toBe(0.75);
    // El dado por bueno no entra en la reacción: (1 + 0,5 + 1) / 3.
    expect(metrics.factors.timing).toBeCloseTo(2.5 / 3, 12);
    expect(metrics.meanReactionMs).toBeCloseTo((500 + 2500 + 300) / 3, 9);
    expect(metrics.factors.cleanliness).toBe(0.875);
    expect(metrics.factors.streak).toBe(0.25);
    // 100 × (0,375 + 0,2083 + 0,13125 + 0,025) = 73,96.
    expect(metrics.score).toBe(74);
    expect(metrics.timed).toBe(0);
  });

  it('sin intentos todo es cero y sin aciertos no hay medidas de tiempo', () => {
    expect(scoreSession([], { advance: 'follow', windowMs: 150 })).toMatchObject({
      total: 0,
      accuracy: 0,
      score: 0,
      meanDeviationMs: null,
      extraPerChord: null,
    });
    const silent = scoreSession([attempt('empty'), attempt('empty')], {
      advance: 'follow',
      windowMs: 150,
    });
    expect(silent.score).toBe(0);
  });

  it('una sesión perfecta vale 100', () => {
    const perfect = [0, 10, -20, 30].map((d) => attempt('ok', { deviationMs: d }));
    expect(scoreSession(perfect, { advance: 'follow', windowMs: 150 }).score).toBe(100);
  });
});
