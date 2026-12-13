import { beforeEach, describe, expect, it } from 'vitest';
import { FLUID_MODE, chordItemId, masteryAnswers } from '../../src/core/practice';
import { PianoLabDB } from '../../src/data/db';
import {
  createPracticeRepo,
  type AttemptRecord,
  type PracticeSessionRecord,
} from '../../src/data/practice-repo';

let counter = 0;
let db: PianoLabDB;

beforeEach(() => {
  db = new PianoLabDB(`pianolab-practice-${counter++}`);
});

function session(fields: Partial<PracticeSessionRecord> = {}): PracticeSessionRecord {
  return {
    id: 's1',
    songId: 'song',
    title: 'Cuatro',
    semitones: 0,
    mode: { ...FLUID_MODE },
    part: 'both',
    twoHands: false,
    tempo: 120,
    startBpm: 120,
    startedAt: 1000,
    durationMs: 0,
    score: null,
    metrics: null,
    attemptCount: 0,
    passes: [],
    completed: false,
    ...fields,
  };
}

function attempt(seq: number, fields: Partial<AttemptRecord> = {}): AttemptRecord {
  return {
    sessionId: 's1',
    seq,
    index: seq,
    loop: 0,
    bar: seq,
    symbol: 'C',
    status: 'ok',
    deviationMs: 0,
    reactionMs: null,
    tries: 0,
    missing: [],
    extra: [],
    played: [60, 64, 67],
    source: 'midi',
    forced: false,
    ...fields,
  };
}

describe('createPracticeRepo (Dexie v6)', () => {
  it('crea la sesión al empezar y guarda el resultado con sus intentos', async () => {
    const repo = createPracticeRepo(db);
    await repo.begin(session());
    expect(await repo.get('s1')).toMatchObject({ score: null });
    await repo.finish(session({ score: 80, attemptCount: 2, completed: true }), [
      attempt(1, { symbol: 'Am' }),
      attempt(0),
    ]);
    expect(await repo.get('s1')).toMatchObject({ score: 80, completed: true });
    const list = await repo.attempts('s1');
    expect(list.map((a) => [a.seq, a.symbol])).toEqual([
      [0, 'C'],
      [1, 'Am'],
    ]);
    expect(list[0]?.id).toBeTypeOf('number');
    // Guardar de nuevo la misma sesión no duplica los intentos.
    await repo.finish(session({ score: 81 }), [attempt(0)]);
    expect(await repo.attempts('s1')).toHaveLength(1);
  });

  it('la sesión anterior es la última terminada de la misma canción', async () => {
    const repo = createPracticeRepo(db);
    await repo.finish(session({ id: 'a', startedAt: 100, score: 50 }), []);
    await repo.finish(session({ id: 'b', startedAt: 200, score: 60 }), []);
    await repo.begin(session({ id: 'c', startedAt: 300 }));
    await repo.finish(session({ id: 'x', songId: 'otra', startedAt: 250, score: 99 }), []);
    expect((await repo.previous('song', 400))?.id).toBe('b');
    expect((await repo.previous('song', 200))?.id).toBe('a');
    expect(await repo.previous('song', 100)).toBeNull();
    expect((await repo.bySong('song')).map((s) => s.id)).toEqual(['b', 'a']);
    await repo.clear();
    expect(await repo.count()).toBe(0);
  });
});

describe('respuestas para ChordMastery', () => {
  it('una por acorde distinto, acierto si su precisión llega al 80 %', () => {
    const answers = masteryAnswers([
      { symbol: 'C', status: 'ok' },
      { symbol: 'Am', status: 'error' },
      { symbol: 'C', status: 'ok' },
      { symbol: 'C', status: 'partial' },
      { symbol: 'C', status: 'ok' },
      { symbol: 'F', status: 'partial' },
    ]);
    expect(answers).toEqual([
      { id: chordItemId('C'), symbol: 'C', correct: true },
      { id: 'chord:Am', symbol: 'Am', correct: false },
      { id: 'chord:F', symbol: 'F', correct: false },
    ]);
  });

  it('sin nada tocado no hay respuestas', () => {
    expect(masteryAnswers([{ symbol: 'C', status: 'empty' }])).toEqual([]);
  });
});
