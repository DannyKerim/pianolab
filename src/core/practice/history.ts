/** Historial de puntuaciones de una canción (Fase 7, #83). Núcleo puro. */
import type { Advance } from './modes';

/** Lo mínimo de una sesión para dibujar su historial. */
export interface HistorySession {
  id: string;
  startedAt: number;
  durationMs: number;
  tempo: number;
  score: number | null;
  mode: { preset: string; advance: Advance };
  metrics: {
    accuracy: number;
    meanDeviationMs: number | null;
    meanReactionMs: number | null;
  } | null;
}

export interface HistoryPoint {
  id: string;
  startedAt: number;
  score: number;
}

export interface HistoryGroup {
  advance: Advance;
  label: string;
  /** Sesiones puntuadas en orden cronológico. */
  points: HistoryPoint[];
  best: number;
  last: number;
  /** Última menos la anterior, o null con una sola sesión. */
  delta: number | null;
  average: number;
}

/** El estricto espera al acorde; el fluido sigue al tempo (ADR 0026). */
const ADVANCE_LABEL: Record<Advance, string> = { wait: 'Estricto', follow: 'Fluido' };

/**
 * Agrupa las sesiones puntuadas por el eje de avance, para no comparar un estricto con un fluido.
 * Un modo a medida entra en el grupo de su avance.
 */
export function groupHistory(sessions: readonly HistorySession[]): HistoryGroup[] {
  const groups: HistoryGroup[] = [];
  for (const advance of ['wait', 'follow'] as const) {
    const points = sessions
      .filter((s) => s.score !== null && s.mode.advance === advance)
      .map((s) => ({ id: s.id, startedAt: s.startedAt, score: s.score as number }))
      .sort((a, b) => a.startedAt - b.startedAt);
    if (points.length === 0) continue;
    const scores = points.map((p) => p.score);
    const last = scores[scores.length - 1] as number;
    groups.push({
      advance,
      label: ADVANCE_LABEL[advance],
      points,
      best: Math.max(...scores),
      last,
      delta: scores.length > 1 ? last - (scores[scores.length - 2] as number) : null,
      average: Math.round(scores.reduce((sum, v) => sum + v, 0) / scores.length),
    });
  }
  return groups;
}
