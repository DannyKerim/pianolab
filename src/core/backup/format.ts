/**
 * Formato de la copia de seguridad (ADR 0031). Núcleo puro: valida y migra el JSON, no toca la base.
 */
import { fromBase64, toBase64 } from '../listen/takes';

export const BACKUP_FORMAT = 'pianolab-backup';
export const BACKUP_VERSION = 1;

/** Tablas que viajan en la copia, en el orden en que se cargan. */
export const BACKUP_TABLES = [
  'settings',
  'chordMastery',
  'songs',
  'practiceSessions',
  'practiceAttempts',
  'practiceDays',
  'calibrationProfiles',
  'midiSessions',
  'labelledTakes',
] as const;

export type BackupTable = (typeof BACKUP_TABLES)[number];

/** Tablas de grabaciones: pesan más y se pueden dejar fuera al exportar. */
const RECORDING_TABLES: readonly BackupTable[] = ['midiSessions', 'labelledTakes'];

export type BackupRecord = Record<string, unknown>;
export type BackupTables = Record<BackupTable, BackupRecord[]>;

export interface BackupFile {
  format: typeof BACKUP_FORMAT;
  version: number;
  appVersion: string;
  /** Versión del esquema de Dexie con que se exportó (informativa). */
  schema: number;
  exportedAt: number;
  counts: Partial<Record<BackupTable, number>>;
  tables: BackupTables;
}

export type BackupResult = { ok: true; backup: BackupFile } | { ok: false; error: string };

export function emptyTables(): BackupTables {
  return Object.fromEntries(BACKUP_TABLES.map((table) => [table, []])) as unknown as BackupTables;
}

/** Tipo de cada campo: s texto, n número, b booleano, o objeto, a lista; `?` admite null. */
type FieldType = 's' | 'n' | 'b' | 'o' | 'a' | 's?' | 'n?' | 'o?';

interface TableSpec {
  fields: Record<string, FieldType>;
  /** Comprobación extra que devuelve el motivo del rechazo, o null si el registro vale. */
  extra?: (record: BackupRecord) => string | null;
}

const MASTERY_KINDS = ['quality', 'degree', 'chord'];

const SPECS: Record<BackupTable, TableSpec> = {
  settings: {
    fields: { id: 's', theme: 's', notation: 's' },
    extra: (r) => (r.id === 'app' ? null : 'el registro de ajustes debe tener id "app"'),
  },
  chordMastery: {
    fields: { id: 's', kind: 's', level: 'n', dueAt: 'n', hits: 'n', misses: 'n', updatedAt: 'n' },
    extra: (r) =>
      MASTERY_KINDS.includes(r.kind as string) &&
      (r.level as number) >= 0 &&
      (r.level as number) <= 5
        ? null
        : 'tipo o nivel de dominio no válido',
  },
  songs: {
    fields: {
      id: 's',
      title: 's',
      artist: 's',
      key: 's',
      source: 's',
      derivedFrom: 's?',
      semitones: 'n',
      createdAt: 'n',
      updatedAt: 'n',
    },
  },
  practiceSessions: {
    fields: {
      id: 's',
      songId: 's?',
      title: 's',
      startedAt: 'n',
      durationMs: 'n',
      tempo: 'n',
      score: 'n?',
      mode: 'o',
      attemptCount: 'n',
    },
  },
  practiceAttempts: {
    fields: { sessionId: 's', seq: 'n', index: 'n', loop: 'n', symbol: 's', status: 's' },
  },
  practiceDays: {
    fields: { day: 's', ms: 'n', sessions: 'n' },
    extra: (r) =>
      /^\d{4}-\d{2}-\d{2}$/.test(r.day as string) && (r.ms as number) >= 0
        ? null
        : 'día o tiempo no válidos',
  },
  calibrationProfiles: {
    fields: { id: 's', name: 's', gain: 'n', a4Hz: 'n', updatedAt: 'n' },
  },
  midiSessions: {
    fields: { id: 's', startedAt: 'n', durationMs: 'n', events: 'a' },
  },
  labelledTakes: {
    fields: { id: 's', createdAt: 'n', sampleRate: 'n', audio: 's', events: 'a' },
  },
};

function fieldOk(value: unknown, type: FieldType): boolean {
  const nullable = type.endsWith('?');
  if (value === null) return nullable;
  switch (type[0]) {
    case 's':
      return typeof value === 'string';
    case 'n':
      return typeof value === 'number' && Number.isFinite(value);
    case 'b':
      return typeof value === 'boolean';
    case 'a':
      return Array.isArray(value);
    default:
      return typeof value === 'object' && !Array.isArray(value);
  }
}

/** Motivo por el que un registro no vale, o null. */
function recordProblem(table: BackupTable, record: unknown): string | null {
  if (typeof record !== 'object' || record === null || Array.isArray(record)) {
    return 'no es un objeto';
  }
  const spec = SPECS[table];
  const data = record as BackupRecord;
  for (const [name, type] of Object.entries(spec.fields)) {
    if (!fieldOk(data[name], type)) return `falta o es inválido el campo «${name}»`;
  }
  return spec.extra?.(data) ?? null;
}

/**
 * Pasos que llevan una copia de la versión `n` a la `n + 1`. Con la versión 1 como única existente
 * la lista está vacía; al cambiar el formato se añade aquí el paso.
 */
const MIGRATIONS: Record<number, (raw: Record<string, unknown>) => Record<string, unknown>> = {};

function migrate(raw: Record<string, unknown>): Record<string, unknown> {
  let current = raw;
  let version = current.version as number;
  while (version < BACKUP_VERSION) {
    const step = MIGRATIONS[version];
    if (!step) throw new Error(`No hay migración desde la versión ${version}`);
    current = { ...step(current), version: version + 1 };
    version += 1;
  }
  return current;
}

function fail(error: string): BackupResult {
  return { ok: false, error };
}

/** Lee y valida el texto de una copia sin tocar la base. */
export function parseBackup(text: string): BackupResult {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return fail('El archivo está dañado o incompleto: no se puede leer como JSON.');
  }
  if (typeof data !== 'object' || data === null || Array.isArray(data)) {
    return fail('El archivo no es una copia de seguridad de PianoLab.');
  }
  let raw = data as Record<string, unknown>;
  if (raw.format !== BACKUP_FORMAT) {
    return fail('El archivo no es una copia de seguridad de PianoLab.');
  }
  if (typeof raw.version !== 'number' || !Number.isInteger(raw.version) || raw.version < 1) {
    return fail('La copia no indica su versión: el archivo está dañado.');
  }
  if (raw.version > BACKUP_VERSION) {
    return fail(
      `La copia es de una versión más nueva de PianoLab (formato ${raw.version}). Actualiza la app e inténtalo de nuevo.`,
    );
  }
  try {
    raw = migrate(raw);
  } catch (error) {
    return fail(error instanceof Error ? error.message : 'No se pudo actualizar la copia.');
  }

  const rawTables = raw.tables;
  if (typeof rawTables !== 'object' || rawTables === null || Array.isArray(rawTables)) {
    return fail('La copia no contiene tablas: el archivo está dañado.');
  }
  const tables = emptyTables();
  for (const table of BACKUP_TABLES) {
    const list = (rawTables as Record<string, unknown>)[table];
    if (list === undefined) continue;
    if (!Array.isArray(list))
      return fail(`La tabla «${table}» no es una lista: el archivo está dañado.`);
    for (const [index, record] of list.entries()) {
      const problem = recordProblem(table, record);
      if (problem) return fail(`Registro ${index + 1} de «${table}» no válido: ${problem}.`);
    }
    tables[table] = list as BackupRecord[];
  }

  const counts = (raw.counts ?? {}) as Record<string, unknown>;
  for (const table of BACKUP_TABLES) {
    const expected = counts[table];
    if (expected !== undefined && expected !== tables[table].length) {
      return fail(
        `La tabla «${table}» debería tener ${String(expected)} registros y tiene ${tables[table].length}: el archivo está incompleto.`,
      );
    }
  }

  // Las tablas que este formato no conoce se ignoran.

  return {
    ok: true,
    backup: {
      format: BACKUP_FORMAT,
      version: BACKUP_VERSION,
      appVersion: typeof raw.appVersion === 'string' ? raw.appVersion : '',
      schema: typeof raw.schema === 'number' ? raw.schema : 0,
      exportedAt: typeof raw.exportedAt === 'number' ? raw.exportedAt : 0,
      counts: Object.fromEntries(BACKUP_TABLES.map((table) => [table, tables[table].length])),
      tables,
    },
  };
}

export interface BuildOptions {
  appVersion: string;
  schema: number;
  now: number;
  /** Deja fuera las sesiones MIDI y las tomas de audio. */
  includeRecordings: boolean;
}

// `instanceof` falla entre contextos (iframes, jsdom); la etiqueta interna no.
function isArrayBuffer(value: unknown): value is ArrayBuffer {
  return Object.prototype.toString.call(value) === '[object ArrayBuffer]';
}

/** Prepara el texto de una copia a partir del contenido de las tablas (audio en base64). */
export function serializeBackup(source: BackupTables, options: BuildOptions): string {
  const tables = emptyTables();
  for (const table of BACKUP_TABLES) {
    if (!options.includeRecordings && RECORDING_TABLES.includes(table)) continue;
    tables[table] = source[table].map((record) =>
      table === 'labelledTakes' && isArrayBuffer(record.audio)
        ? { ...record, audio: toBase64(record.audio) }
        : record,
    );
  }
  const counts = Object.fromEntries(BACKUP_TABLES.map((table) => [table, tables[table].length]));
  const file: BackupFile = {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    appVersion: options.appVersion,
    schema: options.schema,
    exportedAt: options.now,
    counts,
    tables,
  };
  return JSON.stringify(file);
}

/** Devuelve a ArrayBuffer el audio de las tomas leídas de una copia. */
export function decodeTakeAudio(record: BackupRecord): BackupRecord {
  return typeof record.audio === 'string' ? { ...record, audio: fromBase64(record.audio) } : record;
}
