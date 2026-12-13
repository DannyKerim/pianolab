import type { Advance } from './modes';
import type { VerdictStatus } from './validator';

/**
 * Métricas y puntuación de una sesión del Escenario (ADR 0027). Núcleo puro: recibe los intentos
 * del alineador y devuelve números que se pueden comprobar a mano.
 */

/** Pesos de la puntuación: suman 1. */
export const SCORE_WEIGHTS = {
  accuracy: 0.5,
  timing: 0.25,
  cleanliness: 0.15,
  streak: 0.1,
} as const;

/** Lo que la puntuación necesita de cada intento. `AlignedAttempt` lo cumple. */
export interface ScoredAttempt {
  status: VerdictStatus;
  deviationMs: number | null;
  reactionMs: number | null;
  durationMs: number;
  extra: readonly number[];
  forced?: boolean;
}

export interface ScoreContext {
  advance: Advance;
  windowMs: number;
}

export interface ScoreFactors {
  accuracy: number;
  timing: number;
  cleanliness: number;
  streak: number;
}

export interface SessionMetrics {
  total: number;
  ok: number;
  partial: number;
  error: number;
  empty: number;
  /** Acordes correctos entre los pedidos, con los parciales a mitad (0 a 1). */
  accuracy: number;
  /** Media con signo de la desviación (positiva es tarde), en ms. */
  meanDeviationMs: number | null;
  /** Desviación típica de la desviación, en ms. */
  deviationSpreadMs: number | null;
  /** Aciertos con medida de tiempo dentro de la ventana. */
  onTime: number;
  /** Aciertos con medida de tiempo. */
  timed: number;
  /** Tiempo medio hasta el acierto, en ms (modo estricto). */
  meanReactionMs: number | null;
  /** Notas sobrantes por acorde tocado. */
  extraPerChord: number | null;
  longestStreak: number;
  /** Aciertos seguidos al final, para el marcador en vivo. */
  currentStreak: number;
  factors: ScoreFactors;
  /** De 0 a 100. */
  score: number;
}

const mean = (values: readonly number[]): number | null =>
  values.length === 0 ? null : values.reduce((sum, value) => sum + value, 0) / values.length;

/** Puntualidad de un acierto del modo fluido: 1 dentro de la ventana, 0,5 hasta el doble, 0 después. */
export function timingCredit(deviationMs: number, windowMs: number): number {
  const off = Math.abs(deviationMs);
  if (off <= windowMs) return 1;
  return off <= 2 * windowMs ? 0.5 : 0;
}

/** Reacción en el modo estricto: 1 si llega antes de que el acorde se repita, 0,5 en la primera repetición. */
export function reactionCredit(reactionMs: number, durationMs: number): number {
  const span = Math.max(1, durationMs);
  if (reactionMs <= span) return 1;
  return reactionMs <= 2 * span ? 0.5 : 0;
}

/** Limpieza de un acorde: 1 sin notas de más, 0,5 con una, 0 con dos o más. */
export function cleanlinessCredit(extra: number): number {
  return Math.max(0, 1 - extra / 2);
}

/** Métricas y puntuación de una lista de intentos, en el orden en que se tocaron. */
export function scoreSession(
  attempts: readonly ScoredAttempt[],
  context: ScoreContext,
): SessionMetrics {
  const total = attempts.length;
  const count = (status: VerdictStatus) => attempts.filter((a) => a.status === status).length;
  const ok = count('ok');
  const partial = count('partial');

  let longestStreak = 0;
  let streak = 0;
  for (const attempt of attempts) {
    streak = attempt.status === 'ok' ? streak + 1 : 0;
    longestStreak = Math.max(longestStreak, streak);
  }

  const deviations = attempts.flatMap((a) => (a.deviationMs === null ? [] : [a.deviationMs]));
  const meanDeviationMs = mean(deviations);
  const variance = mean(deviations.map((value) => (value - (meanDeviationMs ?? 0)) ** 2));
  const reactions = attempts.filter((a) => a.reactionMs !== null && !a.forced);

  const timingCredits =
    context.advance === 'follow'
      ? deviations.map((value) => timingCredit(value, context.windowMs))
      : reactions.map((a) => reactionCredit(a.reactionMs as number, a.durationMs));
  const played = attempts.filter((a) => a.status !== 'empty');

  const factors: ScoreFactors = {
    accuracy: total === 0 ? 0 : (ok + partial / 2) / total,
    timing: mean(timingCredits) ?? 0,
    cleanliness: mean(played.map((a) => cleanlinessCredit(a.extra.length))) ?? 0,
    streak: total === 0 ? 0 : longestStreak / total,
  };
  const weighted =
    SCORE_WEIGHTS.accuracy * factors.accuracy +
    SCORE_WEIGHTS.timing * factors.timing +
    SCORE_WEIGHTS.cleanliness * factors.cleanliness +
    SCORE_WEIGHTS.streak * factors.streak;

  return {
    total,
    ok,
    partial,
    error: count('error'),
    empty: count('empty'),
    accuracy: factors.accuracy,
    meanDeviationMs,
    deviationSpreadMs: variance === null ? null : Math.sqrt(variance),
    onTime: deviations.filter((value) => Math.abs(value) <= context.windowMs).length,
    timed: deviations.length,
    meanReactionMs: mean(reactions.map((a) => a.reactionMs as number)),
    extraPerChord: mean(played.map((a) => a.extra.length)),
    longestStreak,
    currentStreak: streak,
    factors,
    score: Math.round(100 * weighted),
  };
}
