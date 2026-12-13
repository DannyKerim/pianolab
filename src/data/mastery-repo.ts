import { recordAnswer, type MasteryKind, type MasteryRecord } from '../core/practice';
import type { PianoLabDB } from './db';

export function createMasteryRepo(database: PianoLabDB) {
  return {
    async all(): Promise<MasteryRecord[]> {
      return database.chordMastery.toArray();
    },

    /** Guarda un acierto o un fallo. Devuelve el registro nuevo. */
    async answer(
      id: string,
      kind: MasteryKind,
      correct: boolean,
      now = Date.now(),
    ): Promise<MasteryRecord> {
      return database.transaction('rw', database.chordMastery, async () => {
        const next = recordAnswer(await database.chordMastery.get(id), id, kind, correct, now);
        await database.chordMastery.put(next);
        return next;
      });
    },

    async clear(): Promise<void> {
      await database.chordMastery.clear();
    },
  };
}

export type MasteryRepo = ReturnType<typeof createMasteryRepo>;
