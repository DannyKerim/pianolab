import { takesToJson, type LabelledTake } from '../core/listen';
import type { PianoLabDB } from './db';

export interface TakeSummary {
  id: string;
  createdAt: number;
  durationMs: number;
  /** Notas pulsadas en la toma. */
  notes: number;
}

export function createTakesRepo(database: PianoLabDB) {
  return {
    async save(take: LabelledTake): Promise<void> {
      await database.labelledTakes.put(take);
    },

    async list(): Promise<TakeSummary[]> {
      const takes = await database.labelledTakes.orderBy('createdAt').reverse().toArray();
      return takes.map((take) => ({
        id: take.id,
        createdAt: take.createdAt,
        durationMs: take.durationMs,
        notes: take.events.filter((event) => event.kind === 'on').length,
      }));
    },

    async clear(): Promise<void> {
      await database.labelledTakes.clear();
    },

    /** Todas las tomas en el JSON del ADR 0011, para copiarlas a `tests/fixtures/audio/takes/`. */
    async exportJson(): Promise<string> {
      return takesToJson(await database.labelledTakes.orderBy('createdAt').toArray());
    },
  };
}

export type TakesRepo = ReturnType<typeof createTakesRepo>;
