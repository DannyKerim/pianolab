import type { PianoLabDB } from './db';

/** Práctica acumulada de un día natural del dispositivo (ADR 0032). */
export interface PracticeDay {
  /** Día local en formato `AAAA-MM-DD`. */
  day: string;
  /** Milisegundos de práctica. */
  ms: number;
  /** Sesiones o ráfagas de práctica del día. */
  sessions: number;
}

export function createDaysRepo(database: PianoLabDB) {
  return {
    async get(day: string): Promise<PracticeDay | undefined> {
      return database.practiceDays.get(day);
    },

    /** Todos los días con práctica, del más antiguo al más reciente. */
    async all(): Promise<PracticeDay[]> {
      return database.practiceDays.orderBy('day').toArray();
    },

    /** Suma tiempo y sesiones a un día en una transacción (varias pestañas no se pisan). */
    async add(day: string, ms: number, sessions: number): Promise<PracticeDay> {
      return database.transaction('rw', database.practiceDays, async () => {
        const current = (await database.practiceDays.get(day)) ?? { day, ms: 0, sessions: 0 };
        const next = {
          day,
          ms: current.ms + Math.max(0, ms),
          sessions: current.sessions + sessions,
        };
        await database.practiceDays.put(next);
        return next;
      });
    },

    async clear(): Promise<void> {
      await database.practiceDays.clear();
    },
  };
}

export type DaysRepo = ReturnType<typeof createDaysRepo>;
