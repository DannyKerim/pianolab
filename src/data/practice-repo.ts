import type { PracticeMode, PracticePart, SessionMetrics, VerdictStatus } from '../core/practice';
import type { PianoLabDB } from './db';

/** Pasada completa dentro de una sesión. */
export interface StoredPass {
  loop: number;
  accuracy: number;
  percent: number;
  next: number;
}

/**
 * Una sesión de práctica del Escenario: una por cada vez que se pulsa Empezar (ADR 0028). Mientras
 * suena, `score` y `metrics` son null.
 */
export interface PracticeSessionRecord {
  id: string;
  songId: string | null;
  title: string;
  /** Semitonos de transposición con que se tocó. */
  semitones: number;
  mode: PracticeMode;
  part: PracticePart;
  twoHands: boolean;
  /** Tempo elegido y tempo al que empezó (con la rampa por pasadas puede ser menor). */
  tempo: number;
  startBpm: number;
  startedAt: number;
  durationMs: number;
  score: number | null;
  metrics: SessionMetrics | null;
  attemptCount: number;
  passes: StoredPass[];
  /** La canción llegó al final (sin parar a mitad). */
  completed: boolean;
}

/** Un intento: un acorde de la canción en una vuelta (ADR 0028). */
export interface AttemptRecord {
  id?: number;
  sessionId: string;
  /** Orden dentro de la sesión. */
  seq: number;
  /** Posición del acorde en la canción, vuelta y compás. */
  index: number;
  loop: number;
  bar: number;
  /** Símbolo americano del acorde que se pedía. */
  symbol: string;
  status: VerdictStatus;
  deviationMs: number | null;
  reactionMs: number | null;
  tries: number;
  /** Clases de nota que faltaron y notas que sobraron en el mejor intento. */
  missing: number[];
  extra: number[];
  played: number[];
  /** Entrada que tocó las notas (`midi`, `mic`...). */
  source: string | null;
  forced: boolean;
}

export function createPracticeRepo(database: PianoLabDB) {
  return {
    /** Crea la sesión al pulsar Empezar. */
    async begin(session: PracticeSessionRecord): Promise<void> {
      await database.practiceSessions.put(session);
    },

    /** Guarda el resultado y los intentos en una sola transacción. */
    async finish(
      session: PracticeSessionRecord,
      attempts: readonly AttemptRecord[],
    ): Promise<void> {
      await database.transaction(
        'rw',
        database.practiceSessions,
        database.practiceAttempts,
        async () => {
          await database.practiceSessions.put(session);
          await database.practiceAttempts.where('sessionId').equals(session.id).delete();
          if (attempts.length > 0) {
            await database.practiceAttempts.bulkAdd(
              attempts.map(({ id: _id, ...attempt }) => ({ ...attempt, sessionId: session.id })),
            );
          }
        },
      );
    },

    async get(id: string): Promise<PracticeSessionRecord | undefined> {
      return database.practiceSessions.get(id);
    },

    /** Intentos de una sesión en el orden en que se tocaron. */
    async attempts(sessionId: string): Promise<AttemptRecord[]> {
      const list = await database.practiceAttempts.where('sessionId').equals(sessionId).toArray();
      return list.sort((a, b) => a.seq - b.seq);
    },

    /** Sesiones terminadas de una canción, de la más reciente a la más antigua. */
    async bySong(songId: string): Promise<PracticeSessionRecord[]> {
      const list = await database.practiceSessions
        .where('[songId+startedAt]')
        .between([songId, -Infinity], [songId, Infinity])
        .reverse()
        .toArray();
      return list.filter((session) => session.score !== null);
    },

    /** La última sesión terminada de la canción antes de un instante, para comparar. */
    async previous(songId: string, before: number): Promise<PracticeSessionRecord | null> {
      const list = await database.practiceSessions
        .where('[songId+startedAt]')
        .between([songId, -Infinity], [songId, before], true, false)
        .reverse()
        .toArray();
      return list.find((session) => session.score !== null) ?? null;
    },

    /** Borra todas las sesiones de una canción y sus intentos. Devuelve cuántas sesiones borró. */
    async clearSong(songId: string): Promise<number> {
      return database.transaction(
        'rw',
        database.practiceSessions,
        database.practiceAttempts,
        async () => {
          const ids = (await database.practiceSessions
            .where('songId')
            .equals(songId)
            .primaryKeys()) as string[];
          await database.practiceAttempts.where('sessionId').anyOf(ids).delete();
          await database.practiceSessions.bulkDelete(ids);
          return ids.length;
        },
      );
    },

    async count(): Promise<number> {
      return database.practiceSessions.count();
    },

    async clear(): Promise<void> {
      await database.transaction(
        'rw',
        database.practiceSessions,
        database.practiceAttempts,
        async () => {
          await database.practiceSessions.clear();
          await database.practiceAttempts.clear();
        },
      );
    },
  };
}

export type PracticeRepo = ReturnType<typeof createPracticeRepo>;
