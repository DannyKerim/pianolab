import { describe, expect, it } from 'vitest';
import { barHeat, compareSessions, troubleChords } from '../../src/core/practice';
import type { VerdictStatus } from '../../src/core/practice';

/** Sesión simulada: | C | Am | F | G | dos vueltas. */
const SESSION: { bar: number; symbol: string; status: VerdictStatus }[] = [
  { bar: 0, symbol: 'C', status: 'ok' },
  { bar: 1, symbol: 'Am', status: 'partial' },
  { bar: 2, symbol: 'F', status: 'error' },
  { bar: 3, symbol: 'G', status: 'ok' },
  { bar: 0, symbol: 'C', status: 'ok' },
  { bar: 1, symbol: 'Am', status: 'ok' },
  { bar: 2, symbol: 'F', status: 'empty' },
  { bar: 3, symbol: 'G', status: 'partial' },
];

describe('resumen de sesión', () => {
  it('mapa de calor por compás sumando las vueltas', () => {
    const heat = barHeat(SESSION, 5);
    expect(heat.map((bar) => bar.accuracy)).toEqual([1, 0.75, 0, 0.75, null]);
    expect(heat.map((bar) => bar.level)).toEqual(['good', 'fair', 'poor', 'fair', 'none']);
    expect(heat[1]?.attempts).toBe(2);
  });

  it('los tres acordes más fallados, de más a menos', () => {
    const trouble = troubleChords(SESSION);
    expect(trouble.map((entry) => [entry.symbol, entry.failures, entry.attempts])).toEqual([
      ['F', 2, 2],
      ['Am', 1, 2],
      ['G', 1, 2],
    ]);
    expect(troubleChords(SESSION, 1)).toHaveLength(1);
    expect(troubleChords(SESSION.filter((a) => a.status === 'ok'))).toEqual([]);
  });

  it('a igualdad de fallos va primero el de menor precisión', () => {
    const trouble = troubleChords([
      { symbol: 'D', status: 'partial' },
      { symbol: 'E', status: 'error' },
    ]);
    expect(trouble.map((entry) => entry.symbol)).toEqual(['E', 'D']);
  });

  it('compara con la sesión anterior', () => {
    expect(compareSessions({ score: 72, accuracy: 0.8 }, null)).toBeNull();
    const result = compareSessions({ score: 72, accuracy: 0.8 }, { score: 60, accuracy: 0.7 });
    expect(result?.scoreDelta).toBe(12);
    expect(result?.previousScore).toBe(60);
    expect(result?.accuracyDelta).toBeCloseTo(0.1, 12);
  });
});
