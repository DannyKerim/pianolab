import { fireEvent, render, screen } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import { scoreSession } from '../../src/core/practice';
import { analyzeSong, parseSong, resolveKey } from '../../src/core/song';
import type { StageAttempt } from '../../src/state/stage.svelte';
import ChordRail from '../../src/ui/components/ChordRail.svelte';
import StageScore from '../../src/ui/components/StageScore.svelte';

function attempt(fields: Partial<StageAttempt> = {}): StageAttempt {
  return {
    seq: 0,
    index: 0,
    loop: 0,
    status: 'ok',
    harmonic: 'ok',
    deviationMs: 0,
    timing: 'onTime',
    reactionMs: null,
    tries: 0,
    durationMs: 2000,
    missing: [],
    extra: [],
    played: [60, 64, 67],
    source: 'midi',
    forced: false,
    bar: 0,
    symbol: 'C',
    ...fields,
  };
}

const follow = { advance: 'follow' as const, windowMs: 150 };

describe('StageScore', () => {
  it('muestra precisión, racha y puntos de los intentos', () => {
    const attempts = [
      attempt(),
      attempt({ status: 'error', deviationMs: null, timing: null }),
      attempt(),
    ];
    render(StageScore, {
      metrics: scoreSession(attempts, follow),
      ...follow,
      last: attempts[2] ?? null,
    });
    expect(screen.getByTestId('score-accuracy')).toHaveTextContent('67 %');
    expect(screen.getByTestId('score-accuracy')).toHaveTextContent('2 de 3');
    expect(screen.getByTestId('score-streak')).toHaveTextContent('1');
    expect(screen.getByTestId('score-streak')).toHaveTextContent('mejor 1');
  });

  it('la puntualidad se dice con flecha y texto, no solo con color', () => {
    const early = attempt({ status: 'partial', deviationMs: -240, timing: 'early' });
    const { rerender } = render(StageScore, {
      metrics: scoreSession([early], follow),
      ...follow,
      last: early,
      lastLabel: 'Do',
    });
    expect(screen.getByTestId('score-timing')).toHaveTextContent('◀ adelantado 240 ms');
    expect(screen.getByTestId('score-timing')).toHaveTextContent('Do');
    const late = attempt({ status: 'partial', deviationMs: 400, timing: 'late' });
    void rerender({ metrics: scoreSession([late], follow), ...follow, last: late });
    expect(screen.getByTestId('score-timing')).not.toHaveTextContent('adelantado');
  });

  it('a tiempo indica la desviación con su signo', async () => {
    const onTime = attempt({ deviationMs: 40 });
    render(StageScore, { metrics: scoreSession([onTime], follow), ...follow, last: onTime });
    expect(screen.getByTestId('score-timing')).toHaveTextContent('● a tiempo (+40 ms)');
  });

  it('en estricto muestra la reacción y, si espera, el acorde y dar por bueno', async () => {
    const onforce = vi.fn();
    const hit = attempt({ deviationMs: null, timing: null, reactionMs: 1200, tries: 1 });
    render(StageScore, {
      metrics: scoreSession([hit], { advance: 'wait', windowMs: 150 }),
      advance: 'wait',
      windowMs: 150,
      last: hit,
      waiting: true,
      waitingLabel: 'Am',
      canForce: true,
      onforce,
    });
    expect(screen.getByTestId('score-timing')).toHaveTextContent('en 1,2 s, tras 1 fallo');
    expect(screen.getByTestId('stage-waiting')).toHaveTextContent('La canción espera: toca Am');
    await fireEvent.click(screen.getByTestId('stage-force'));
    expect(onforce).toHaveBeenCalledOnce();
  });

  it('sin micrófono no ofrece dar por bueno', () => {
    render(StageScore, {
      metrics: scoreSession([], follow),
      advance: 'wait',
      windowMs: 150,
      last: null,
      waiting: true,
    });
    expect(screen.queryByTestId('stage-force')).toBeNull();
  });
});

describe('ChordRail: marcas de la sesión', () => {
  it('cada acorde con intento lleva su símbolo y su texto', () => {
    const { song } = parseSong('| C | Am | F | G |');
    const key = resolveKey(song);
    render(ChordRail, {
      song,
      analysis: analyzeSong(song, key!.key),
      notation: 'americana',
      marks: { 0: 'ok', 1: 'partial', 2: 'error' },
    });
    const marks = screen.getAllByTestId('rail-mark');
    expect(marks.map((mark) => mark.textContent)).toEqual(['✓correcto', '≈casi', '✕fallado']);
    expect(document.querySelector('[data-event="3"]')).not.toHaveAttribute('data-mark');
    expect(document.querySelector('[data-event="2"]')).toHaveAttribute('data-mark', 'error');
  });
});
