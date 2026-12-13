import {
  BACKUP_TABLES,
  decodeTakeAudio,
  emptyTables,
  serializeBackup,
  type BackupFile,
  type BackupRecord,
  type BackupTable,
  type BackupTables,
} from '../core/backup/format';
import type { PianoLabDB } from './db';
import { DEFAULT_SETTINGS } from './settings-repo';

export type ImportMode = 'merge' | 'replace';

export interface TableReport {
  added: number;
  updated: number;
  skipped: number;
}

export interface ImportReport {
  mode: ImportMode;
  tables: Record<BackupTable, TableReport>;
}

function emptyReport(mode: ImportMode): ImportReport {
  return {
    mode,
    tables: Object.fromEntries(
      BACKUP_TABLES.map((table) => [table, { added: 0, updated: 0, skipped: 0 }]),
    ) as Record<BackupTable, TableReport>,
  };
}

/** Total de registros nuevos o cambiados, para el resumen. */
export function reportChanges(report: ImportReport): number {
  return Object.values(report.tables).reduce((sum, t) => sum + t.added + t.updated, 0);
}

/** Copia de seguridad de todas las tablas de Dexie (ADR 0031). */
export function createBackupRepo(database: PianoLabDB) {
  const stores = () => BACKUP_TABLES.map((name) => database.table(name));

  return {
    /** Texto JSON con todas las tablas. Las lecturas son una instantánea coherente. */
    async export(options: {
      appVersion: string;
      includeRecordings: boolean;
      now?: number;
    }): Promise<string> {
      const tables = emptyTables();
      await database.transaction('r', stores(), async () => {
        for (const name of BACKUP_TABLES) {
          if (!options.includeRecordings && (name === 'midiSessions' || name === 'labelledTakes')) {
            continue;
          }
          tables[name] = (await database.table(name).toArray()) as BackupRecord[];
        }
      });
      // El id autonumérico de los intentos no tiene sentido fuera de esta base.
      tables.practiceAttempts = tables.practiceAttempts.map(({ id: _id, ...rest }) => rest);
      return serializeBackup(tables, {
        appVersion: options.appVersion,
        schema: database.verno,
        now: options.now ?? Date.now(),
        includeRecordings: options.includeRecordings,
      });
    },

    /** Carga la copia en una sola transacción: si algo falla no cambia nada. */
    async import(backup: BackupFile, mode: ImportMode): Promise<ImportReport> {
      const report = emptyReport(mode);
      const incoming = backup.tables;
      await database.transaction('rw', stores(), async () => {
        if (mode === 'replace') await replaceAll(database, incoming, report);
        else await mergeAll(database, incoming, report);
      });
      return report;
    },
  };
}

export type BackupRepo = ReturnType<typeof createBackupRepo>;

function prepare(table: BackupTable, record: BackupRecord): BackupRecord {
  if (table === 'labelledTakes') return decodeTakeAudio(record);
  // Una copia ya tiene dueño: quien la importa no necesita la bienvenida de primer uso.
  if (table === 'settings') return { ...DEFAULT_SETTINGS, onboardingDone: true, ...record };
  return record;
}

async function replaceAll(database: PianoLabDB, incoming: BackupTables, report: ImportReport) {
  for (const name of BACKUP_TABLES) {
    const store = database.table(name);
    await store.clear();
    const records = incoming[name].map((record) => prepare(name, record));
    if (records.length > 0) await store.bulkAdd(records);
    report.tables[name].added = records.length;
  }
}

/** Qué registro se queda cuando el mismo id está en la base y en la copia. */
type Winner = 'incoming' | 'existing';

const NEWEST_WINS: readonly BackupTable[] = [
  'songs',
  'calibrationProfiles',
  'chordMastery',
] as const;

async function mergeAll(database: PianoLabDB, incoming: BackupTables, report: ImportReport) {
  const tally = report.tables;

  // Registros con id propio.
  const keyed: { table: BackupTable; key: string }[] = [
    { table: 'songs', key: 'id' },
    { table: 'calibrationProfiles', key: 'id' },
    { table: 'chordMastery', key: 'id' },
    { table: 'practiceSessions', key: 'id' },
    { table: 'midiSessions', key: 'id' },
    { table: 'labelledTakes', key: 'id' },
  ];
  const addedSessions = new Set<string>();
  for (const { table, key } of keyed) {
    const store = database.table(table);
    for (const raw of incoming[table]) {
      const record = prepare(table, raw);
      const existing = (await store.get(record[key] as string)) as BackupRecord | undefined;
      let winner: Winner = 'existing';
      if (!existing) winner = 'incoming';
      else if (
        NEWEST_WINS.includes(table) &&
        (record.updatedAt as number) > (existing.updatedAt as number)
      ) {
        winner = 'incoming';
      }
      if (winner === 'incoming') {
        await store.put(record);
        if (existing) tally[table].updated += 1;
        else {
          tally[table].added += 1;
          if (table === 'practiceSessions') addedSessions.add(record.id as string);
        }
      } else {
        tally[table].skipped += 1;
      }
    }
  }

  // Intentos: solo los de sesiones que esta fusión ha añadido.
  const attempts = incoming.practiceAttempts;
  const fresh = attempts.filter((a) => addedSessions.has(a.sessionId as string));
  if (fresh.length > 0) await database.table('practiceAttempts').bulkAdd(fresh);
  tally.practiceAttempts.added = fresh.length;
  tally.practiceAttempts.skipped = attempts.length - fresh.length;

  // Días: el mayor de cada valor, sin sumar.
  const days = database.table('practiceDays');
  for (const record of incoming.practiceDays) {
    const existing = (await days.get(record.day as string)) as BackupRecord | undefined;
    if (!existing) {
      await days.put(record);
      tally.practiceDays.added += 1;
      continue;
    }
    const ms = Math.max(existing.ms as number, record.ms as number);
    const sessions = Math.max(existing.sessions as number, record.sessions as number);
    if (ms !== existing.ms || sessions !== existing.sessions) {
      await days.put({ ...existing, ms, sessions });
      tally.practiceDays.updated += 1;
    } else tally.practiceDays.skipped += 1;
  }

  // Ajustes: se conservan los locales; solo los ejemplos ya vistos se unen.
  const settingsStore = database.table('settings');
  for (const record of incoming.settings) {
    const existing = (await settingsStore.get('app')) as BackupRecord | undefined;
    const fromFile = prepare('settings', record);
    if (!existing) {
      await settingsStore.put(fromFile);
      tally.settings.added += 1;
      continue;
    }
    const seen = existing.seenExamples as string[] | undefined;
    const union = [
      ...new Set([...(seen ?? []), ...((fromFile.seenExamples as string[] | undefined) ?? [])]),
    ];
    if (union.length !== (seen?.length ?? 0)) {
      await settingsStore.put({ ...existing, seenExamples: union });
      tally.settings.updated += 1;
    } else tally.settings.skipped += 1;
  }
}
