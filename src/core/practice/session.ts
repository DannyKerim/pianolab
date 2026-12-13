import type { VerdictStatus } from './validator';

/**
 * Lo que una sesión del Escenario deja para el resto de la app (ADR 0028): las respuestas para la
 * repetición espaciada. Núcleo puro.
 */

/** Lo mínimo de un intento: qué acorde (símbolo americano) y cómo salió. */
export interface SymbolAttempt {
  symbol: string;
  status: VerdictStatus;
}

/** Precisión mínima de un acorde en la sesión para que cuente como acierto en `ChordMastery`. */
const MASTERY_THRESHOLD = 0.8;

/** Identificador de un acorde en `ChordMastery`. */
export function chordItemId(symbol: string): string {
  return `chord:${symbol}`;
}

/**
 * Una respuesta por acorde distinto de la sesión: acierto si su precisión (parciales a mitad)
 * llega a `MASTERY_THRESHOLD`. Una sesión en la que no se tocó nada no responde nada, y un acorde
 * repetido cuenta una sola vez para no subir de caja varias veces en una tarde.
 */
export function masteryAnswers(
  attempts: readonly SymbolAttempt[],
): { id: string; symbol: string; correct: boolean }[] {
  if (!attempts.some((attempt) => attempt.status !== 'empty')) return [];
  const bySymbol = new Map<string, { credit: number; count: number }>();
  for (const attempt of attempts) {
    if (!attempt.symbol) continue;
    const entry = bySymbol.get(attempt.symbol) ?? { credit: 0, count: 0 };
    entry.count++;
    entry.credit += attempt.status === 'ok' ? 1 : attempt.status === 'partial' ? 0.5 : 0;
    bySymbol.set(attempt.symbol, entry);
  }
  return [...bySymbol].map(([symbol, { credit, count }]) => ({
    id: chordItemId(symbol),
    symbol,
    correct: credit / count + 1e-9 >= MASTERY_THRESHOLD,
  }));
}

/** Crédito de un estado: acierto 1, parcial 0,5, lo demás 0. */
function credit(status: VerdictStatus): number {
  return status === 'ok' ? 1 : status === 'partial' ? 0.5 : 0;
}

export type HeatLevel = 'good' | 'fair' | 'poor' | 'none';

export interface BarHeat {
  bar: number;
  attempts: number;
  /** Precisión del compás en la sesión (todas las vueltas), o null si no se tocó. */
  accuracy: number | null;
  /** Bien desde el 80 %, regular desde el 50 %, mal por debajo. */
  level: HeatLevel;
}

/** Mapa de calor por compás: la precisión de cada compás sumando todas sus vueltas. */
export function barHeat(
  attempts: readonly { bar: number; status: VerdictStatus }[],
  barCount: number,
): BarHeat[] {
  const totals = Array.from({ length: Math.max(0, barCount) }, () => ({ credit: 0, count: 0 }));
  for (const attempt of attempts) {
    const entry = totals[attempt.bar];
    if (!entry) continue;
    entry.count++;
    entry.credit += credit(attempt.status);
  }
  return totals.map(({ credit: sum, count }, bar) => {
    if (count === 0) return { bar, attempts: 0, accuracy: null, level: 'none' };
    const accuracy = sum / count;
    const level: HeatLevel = accuracy >= 0.8 - 1e-9 ? 'good' : accuracy >= 0.5 ? 'fair' : 'poor';
    return { bar, attempts: count, accuracy, level };
  });
}

export interface ChordTrouble {
  /** Símbolo americano. */
  symbol: string;
  /** Intentos que no fueron acierto. */
  failures: number;
  attempts: number;
  accuracy: number;
}

/**
 * Los acordes más fallados de la sesión (por defecto, tres): más fallos primero; a igualdad, menor
 * precisión y, después, el que apareció antes.
 */
export function troubleChords(attempts: readonly SymbolAttempt[], limit = 3): ChordTrouble[] {
  const order: string[] = [];
  const bySymbol = new Map<string, { failures: number; count: number; credit: number }>();
  for (const attempt of attempts) {
    if (!attempt.symbol) continue;
    let entry = bySymbol.get(attempt.symbol);
    if (!entry) {
      entry = { failures: 0, count: 0, credit: 0 };
      bySymbol.set(attempt.symbol, entry);
      order.push(attempt.symbol);
    }
    entry.count++;
    entry.credit += credit(attempt.status);
    if (attempt.status !== 'ok') entry.failures++;
  }
  return order
    .map((symbol) => {
      const entry = bySymbol.get(symbol) as { failures: number; count: number; credit: number };
      return {
        symbol,
        failures: entry.failures,
        attempts: entry.count,
        accuracy: entry.credit / entry.count,
      };
    })
    .filter((entry) => entry.failures > 0)
    .sort(
      (a, b) =>
        b.failures - a.failures ||
        a.accuracy - b.accuracy ||
        order.indexOf(a.symbol) - order.indexOf(b.symbol),
    )
    .slice(0, limit);
}

export interface SessionComparison {
  previousScore: number;
  /** Puntos de diferencia (positivo es mejor). */
  scoreDelta: number;
  /** Diferencia de precisión, de -1 a 1. */
  accuracyDelta: number;
}

/** Comparación con la sesión anterior, o null si no hay una. */
export function compareSessions(
  current: { score: number; accuracy: number },
  previous: { score: number; accuracy: number } | null,
): SessionComparison | null {
  if (!previous) return null;
  return {
    previousScore: previous.score,
    scoreDelta: current.score - previous.score,
    accuracyDelta: current.accuracy - previous.accuracy,
  };
}
