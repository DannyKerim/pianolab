import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { FLUID_MODE, STRICT_MODE, groupHistory } from '../../src/core/practice';
import { PianoLabDB } from '../../src/data/db';
import {
  createPracticeRepo,
  type AttemptRecord,
  type PracticeSessionRecord,
} from '../../src/data/practice-repo';
import SongHistory from '../../src/ui/components/SongHistory.svelte';

let counter = 0;
let db: PianoLabDB;

beforeEach(() => {
  db = new PianoLabDB(`pianolab-history-${counter++}`);
});

function session(id: string, fields: Partial<PracticeSessionRecord> = {}): PracticeSessionRecord {
  return {
    id,
    songId: 'song',
    title: 'Cuatro',
    semitones: 0,
    mode: { ...FLUID_MODE },
    part: 'both',
    twoHands: false,
    tempo: 120,
    startBpm: 120,
    startedAt: 1000,
    durationMs: 65_000,
    score: 70,
    metrics: {
      accuracy: 0.8,
      meanDeviationMs: -12,
      meanReactionMs: 1500,
    } as PracticeSessionRecord['metrics'],
    attemptCount: 4,
    passes: [],
    completed: true,
    ...fields,
  };
}

const attempt = (sessionId: string): AttemptRecord => ({
  sessionId,
  seq: 0,
  index: 0,
  loop: 0,
  bar: 0,
  symbol: 'C',
  status: 'ok',
  deviationMs: 0,
  reactionMs: 0,
  tries: 1,
  missing: [],
  extra: [],
  played: [],
  source: null,
  forced: false,
});

describe('groupHistory', () => {
  it('separa el modo estricto del fluido y ordena por fecha', () => {
    const groups = groupHistory([
      session('a', { startedAt: 3, score: 90 }),
      session('b', { startedAt: 1, score: 60 }),
      session('c', { startedAt: 2, score: 50, mode: { ...STRICT_MODE } }),
      session('d', { startedAt: 4, score: null }),
    ]);
    expect(groups.map((g) => g.label)).toEqual(['Estricto', 'Fluido']);
    const fluid = groups[1]!;
    expect(fluid.points.map((p) => p.score)).toEqual([60, 90]);
    expect(fluid).toMatchObject({ best: 90, last: 90, delta: 30, average: 75 });
    expect(groups[0]).toMatchObject({ delta: null, last: 50 });
  });

  it('un modo a medida entra en el grupo de su avance', () => {
    const groups = groupHistory([
      session('a', {
        mode: { preset: 'custom', advance: 'wait', harmony: 'loose', windowMs: 150 },
      }),
    ]);
    expect(groups.map((g) => g.advance)).toEqual(['wait']);
  });

  it('sin sesiones puntuadas no hay grupos', () => {
    expect(groupHistory([session('a', { score: null })])).toEqual([]);
  });
});

describe('clearSong', () => {
  it('borra sesiones e intentos de esa canción y deja las demás', async () => {
    const repo = createPracticeRepo(db);
    await repo.finish(session('a'), [attempt('a')]);
    await repo.finish(session('b', { songId: 'otra' }), [attempt('b')]);
    expect(await repo.clearSong('song')).toBe(1);
    expect(await db.practiceSessions.count()).toBe(1);
    expect(await db.practiceAttempts.count()).toBe(1);
  });
});

describe('SongHistory', () => {
  it('lee las sesiones sin cargar los intentos', async () => {
    const repo = createPracticeRepo(db);
    await repo.finish(session('a'), [attempt('a')]);
    const attempts = vi.spyOn(repo, 'attempts');
    const spy = vi.spyOn(db.practiceAttempts, 'where');
    render(SongHistory, { songId: 'song', title: 'Cuatro', repo });
    await screen.findByTestId('history-follow');
    expect(attempts).not.toHaveBeenCalled();
    expect(spy).not.toHaveBeenCalled();
  });

  it('distingue la sesión estricta de la fluida con texto y tabla', async () => {
    const repo = createPracticeRepo(db);
    await repo.finish(session('a', { startedAt: 1, score: 55, mode: { ...STRICT_MODE } }), []);
    await repo.finish(session('b', { startedAt: 2, score: 80 }), []);
    await repo.finish(session('c', { startedAt: 3, score: 90 }), []);
    render(SongHistory, { songId: 'song', title: 'Cuatro', repo });

    expect(await screen.findByTestId('history-wait')).toHaveTextContent('Estricto');
    expect(screen.getByTestId('history-follow')).toHaveTextContent('Fluido');
    expect(screen.getByTestId('history-follow')).toHaveTextContent('▲ 10 más que la anterior');
    const rows = screen.getAllByRole('row').slice(1);
    expect(rows).toHaveLength(3);
    expect(rows[0]).toHaveTextContent('Fluido');
    expect(rows[2]).toHaveTextContent('Estricto');
  });

  it('avisa si la canción no tiene sesiones', async () => {
    render(SongHistory, { songId: 'song', title: 'Cuatro', repo: createPracticeRepo(db) });
    expect(await screen.findByTestId('song-history-empty')).toBeInTheDocument();
  });

  it('borra el historial de la canción tras confirmar', async () => {
    const repo = createPracticeRepo(db);
    await repo.finish(session('a'), [attempt('a')]);
    const onclear = vi.fn();
    render(SongHistory, { songId: 'song', title: 'Cuatro', repo, onclear });
    const button = await screen.findByTestId('history-clear');

    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(false);
    await fireEvent.click(button);
    expect(await db.practiceSessions.count()).toBe(1);

    confirmSpy.mockReturnValue(true);
    await fireEvent.click(button);
    await waitFor(async () => expect(await db.practiceSessions.count()).toBe(0));
    expect(await screen.findByTestId('song-history-empty')).toBeInTheDocument();
    expect(onclear).toHaveBeenCalled();
  });
});
