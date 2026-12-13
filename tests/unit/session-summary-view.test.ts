import { fireEvent, render, screen, within } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import { FLUID_MODE, scoreSession, type VerdictStatus } from '../../src/core/practice';
import { parseSong } from '../../src/core/song';
import type { PracticeSessionRecord } from '../../src/data/practice-repo';
import SessionSummary from '../../src/ui/components/SessionSummary.svelte';

const { song } = parseSong('{tempo: 120}\n| C | Am | F | G |');

const ATTEMPTS: {
  bar: number;
  symbol: string;
  status: VerdictStatus;
  deviationMs: number | null;
}[] = [
  { bar: 0, symbol: 'C', status: 'ok', deviationMs: 20 },
  { bar: 1, symbol: 'Am', status: 'error', deviationMs: null },
  { bar: 2, symbol: 'F', status: 'partial', deviationMs: null },
  { bar: 3, symbol: 'G', status: 'ok', deviationMs: -40 },
];

function record(fields: Partial<PracticeSessionRecord> = {}): PracticeSessionRecord {
  const metrics = scoreSession(
    ATTEMPTS.map((a) => ({ ...a, reactionMs: null, durationMs: 2000, extra: [] })),
    FLUID_MODE,
  );
  return {
    id: 's2',
    songId: 'song',
    title: 'Cuatro',
    semitones: 0,
    mode: { ...FLUID_MODE },
    part: 'both',
    twoHands: false,
    tempo: 120,
    startBpm: 120,
    startedAt: 2000,
    durationMs: 8000,
    score: metrics.score,
    metrics,
    attemptCount: 4,
    passes: [],
    completed: true,
    ...fields,
  };
}

describe('SessionSummary', () => {
  it('es coherente con la sesión simulada: puntos, mapa por compás y acordes a repasar', async () => {
    const onpractice = vi.fn();
    const current = record();
    render(SessionSummary, {
      session: current,
      attempts: ATTEMPTS,
      song,
      notation: 'latina',
      onpractice,
      onclose: () => {},
    });
    // Precisión (1 + 0 + 0,5 + 1) / 4.
    expect(screen.getByTestId('summary-accuracy')).toHaveTextContent('63 %');
    expect(screen.getByTestId('summary-score')).toHaveTextContent(String(current.score));
    expect(screen.getByTestId('summary-comparison')).toHaveTextContent('primera sesión');
    const cells = within(screen.getByTestId('summary-heat')).getAllByRole('listitem');
    expect(cells.map((cell) => cell.dataset.level)).toEqual(['good', 'poor', 'fair', 'good']);
    expect(cells[1]).toHaveAttribute('aria-label', 'Compás 2: 0 %, a repasar');
    const review = screen.getByTestId('summary-review');
    expect(review).toHaveTextContent('Lam');
    expect(review).toHaveTextContent('Fa');
    await fireEvent.click(
      within(review).getByRole('button', { name: 'Practicar Lam en el Laboratorio' }),
    );
    expect(onpractice).toHaveBeenCalledWith('Am');
  });

  it('compara con la sesión anterior', () => {
    const current = record();
    const previous = record({ id: 's1', score: (current.score ?? 0) - 7 });
    render(SessionSummary, {
      session: current,
      attempts: ATTEMPTS,
      previous,
      song,
      notation: 'americana',
      onpractice: () => {},
      onclose: () => {},
    });
    expect(screen.getByTestId('summary-comparison')).toHaveTextContent(
      `▲ 7 puntos más que la sesión anterior (${previous.score})`,
    );
  });

  it('se cierra con su botón', async () => {
    const onclose = vi.fn();
    render(SessionSummary, {
      session: record(),
      attempts: ATTEMPTS,
      song,
      notation: 'americana',
      onpractice: () => {},
      onclose,
    });
    await fireEvent.click(screen.getByRole('button', { name: 'Cerrar resumen' }));
    expect(onclose).toHaveBeenCalledOnce();
  });
});
