import type { MidiSession } from '../engines/input';
import type { PianoLabDB } from './db';

export interface MidiSessionSummary {
  id: string;
  startedAt: number;
  device: string;
  durationMs: number;
  /** Notas pulsadas en la sesión. */
  notes: number;
}

export function summarize(session: MidiSession): MidiSessionSummary {
  return {
    id: session.id,
    startedAt: session.startedAt,
    device: session.device,
    durationMs: session.durationMs,
    notes: session.events.filter((event) => event.kind === 'on').length,
  };
}

export function createMidiSessionsRepo(database: PianoLabDB) {
  return {
    async save(session: MidiSession): Promise<void> {
      await database.midiSessions.put(session);
    },

    async get(id: string): Promise<MidiSession | undefined> {
      return database.midiSessions.get(id);
    },

    /** Resúmenes, de la más reciente a la más antigua. */
    async list(): Promise<MidiSessionSummary[]> {
      const sessions = await database.midiSessions.orderBy('startedAt').reverse().toArray();
      return sessions.map(summarize);
    },

    async count(): Promise<number> {
      return database.midiSessions.count();
    },

    async remove(id: string): Promise<void> {
      await database.midiSessions.delete(id);
    },

    async clear(): Promise<void> {
      await database.midiSessions.clear();
    },

    /** Todas las sesiones en JSON, para guardarlas como datos de prueba. */
    async exportJson(): Promise<string> {
      const sessions = await database.midiSessions.orderBy('startedAt').toArray();
      return JSON.stringify({ version: 1, sessions }, null, 2);
    },
  };
}

export type MidiSessionsRepo = ReturnType<typeof createMidiSessionsRepo>;

/** Lee el JSON de `exportJson`. Devuelve solo las sesiones con la forma esperada. */
export function parseSessionsJson(text: string): MidiSession[] {
  const data: unknown = JSON.parse(text);
  const list = (data as { sessions?: unknown } | null)?.sessions;
  if (!Array.isArray(list)) return [];
  return list.filter(
    (item): item is MidiSession =>
      typeof item?.id === 'string' &&
      typeof item.startedAt === 'number' &&
      Array.isArray(item.events),
  );
}
