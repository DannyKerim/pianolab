import type { VerdictStatus } from './validator';

/** Margen en el que un acierto cuenta como "a tiempo", en ms. */
export const ON_TIME_MS = 100;

export type Hand = 'left' | 'right';

/**
 * Resultado de un acorde de una pasada (o, en el ejercicio a dos manos, de un golpe de una mano):
 * qué acorde de la progresión, en qué vuelta y cómo salió.
 */
export interface RunOutcome {
  /** Posición del acorde dentro de la progresión (0 es el primero). */
  index: number;
  /** Vuelta de la progresión (0 es la primera). */
  repetition: number;
  status: VerdictStatus;
  /** Diferencia con el inicio del compás en ms (negativa si se adelantó). Solo con acierto. */
  deviationMs: number | null;
  /** Mano que tocó el golpe, solo en el ejercicio a dos manos. */
  hand?: Hand;
}

export interface HandSummary {
  hand: Hand;
  ok: number;
  total: number;
  accuracy: number;
}

export interface RepetitionSummary {
  repetition: number;
  ok: number;
  total: number;
  /** De 0 a 1. */
  accuracy: number;
}

export interface ChordToReview {
  /** Posición del acorde dentro de la progresión. */
  index: number;
  failures: number;
  attempts: number;
}

export interface RunSummary {
  total: number;
  ok: number;
  partial: number;
  error: number;
  empty: number;
  /** Aciertos entre acordes pedidos, de 0 a 1. */
  accuracy: number;
  /** Media con signo de la desviación de los aciertos (positiva es tarde); null sin aciertos. */
  meanDeviationMs: number | null;
  /** Media del valor absoluto de la desviación; null sin aciertos. */
  meanAbsDeviationMs: number | null;
  /** Aciertos dentro de `ON_TIME_MS`. */
  onTime: number;
  /** Aciertos con medida de tiempo. */
  timed: number;
  /** Más aciertos seguidos, en el orden en que se tocaron. */
  longestStreak: number;
  perRepetition: RepetitionSummary[];
  /** Resultado por mano; vacío si el ejercicio no es a dos manos. */
  perHand: HandSummary[];
  /** Acordes con algún fallo, de más a menos fallados. */
  toReview: ChordToReview[];
}

/** KPI de una pasada de progresión a partir de los resultados de cada acorde. */
export function summarizeRun(outcomes: readonly RunOutcome[]): RunSummary {
  const ordered = [...outcomes].sort((a, b) => a.repetition - b.repetition || a.index - b.index);
  const count = (status: VerdictStatus) => ordered.filter((o) => o.status === status).length;
  const ok = count('ok');
  const timedOutcomes = ordered.filter((o) => o.status === 'ok' && o.deviationMs !== null);
  const deviations = timedOutcomes.map((o) => o.deviationMs as number);
  const mean = (values: number[]) =>
    values.length === 0 ? null : values.reduce((sum, value) => sum + value, 0) / values.length;

  let longestStreak = 0;
  let streak = 0;
  for (const outcome of ordered) {
    streak = outcome.status === 'ok' ? streak + 1 : 0;
    longestStreak = Math.max(longestStreak, streak);
  }

  const repetitions = [...new Set(ordered.map((o) => o.repetition))];
  const perRepetition = repetitions.map((repetition) => {
    const own = ordered.filter((o) => o.repetition === repetition);
    const hits = own.filter((o) => o.status === 'ok').length;
    return { repetition, ok: hits, total: own.length, accuracy: hits / own.length };
  });

  const perHand = (['right', 'left'] as const).flatMap((hand) => {
    const own = ordered.filter((o) => o.hand === hand);
    if (own.length === 0) return [];
    const hits = own.filter((o) => o.status === 'ok').length;
    return [{ hand, ok: hits, total: own.length, accuracy: hits / own.length }];
  });

  const byChord = new Map<number, ChordToReview>();
  for (const outcome of ordered) {
    const entry = byChord.get(outcome.index) ?? { index: outcome.index, failures: 0, attempts: 0 };
    entry.attempts++;
    if (outcome.status !== 'ok') entry.failures++;
    byChord.set(outcome.index, entry);
  }
  const toReview = [...byChord.values()]
    .filter((entry) => entry.failures > 0)
    .sort((a, b) => b.failures - a.failures || a.index - b.index);

  return {
    total: ordered.length,
    ok,
    partial: count('partial'),
    error: count('error'),
    empty: count('empty'),
    accuracy: ordered.length === 0 ? 0 : ok / ordered.length,
    meanDeviationMs: mean(deviations),
    meanAbsDeviationMs: mean(deviations.map(Math.abs)),
    onTime: deviations.filter((value) => Math.abs(value) <= ON_TIME_MS).length,
    timed: deviations.length,
    longestStreak,
    perRepetition,
    perHand,
    toReview,
  };
}
