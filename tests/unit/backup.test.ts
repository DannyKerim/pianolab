import { beforeEach, describe, expect, it } from 'vitest';
import {
  BACKUP_FORMAT,
  BACKUP_TABLES,
  BACKUP_VERSION,
  parseBackup,
  type BackupFile,
} from '../../src/core/backup/format';
import { FLUID_MODE } from '../../src/core/practice';
import { createBackupRepo, reportChanges } from '../../src/data/backup-repo';
import { PianoLabDB } from '../../src/data/db';
import { DEFAULT_SETTINGS } from '../../src/data/settings-repo';

let counter = 0;
let source: PianoLabDB;
let target: PianoLabDB;

beforeEach(() => {
  source = new PianoLabDB(`pianolab-backup-a-${counter}`);
  target = new PianoLabDB(`pianolab-backup-b-${counter++}`);
});

const song = (id: string, updatedAt: number, title = id) => ({
  id,
  title,
  artist: '',
  key: 'C',
  source: `{title: ${title}}\n[C]la`,
  derivedFrom: null,
  semitones: 0,
  createdAt: 1,
  updatedAt,
});

const session = (id: string, startedAt = 1000) => ({
  id,
  songId: 's1',
  title: 'Canción',
  semitones: 0,
  mode: { ...FLUID_MODE },
  part: 'both' as const,
  twoHands: false,
  tempo: 100,
  startBpm: 100,
  startedAt,
  durationMs: 60_000,
  score: 80,
  metrics: null,
  attemptCount: 2,
  passes: [],
  completed: true,
});

const attempt = (sessionId: string, seq: number) => ({
  sessionId,
  seq,
  index: seq,
  loop: 0,
  bar: seq,
  symbol: 'C',
  status: 'ok' as const,
  deviationMs: 10,
  reactionMs: 200,
  tries: 1,
  missing: [],
  extra: [],
  played: [0, 4, 7],
  source: 'midi',
  forced: false,
});

async function seed(db: PianoLabDB) {
  await db.settings.put({
    ...DEFAULT_SETTINGS,
    theme: 'dark',
    notation: 'latina',
    seenExamples: ['a'],
  });
  await db.chordMastery.put({
    id: 'chord:C',
    kind: 'chord',
    level: 3,
    dueAt: 5000,
    hits: 4,
    misses: 1,
    updatedAt: 10,
  });
  await db.songs.bulkPut([song('s1', 100), song('s2', 200)]);
  await db.practiceSessions.put(session('p1'));
  await db.practiceAttempts.bulkAdd([attempt('p1', 0), attempt('p1', 1)]);
  await db.practiceDays.put({ day: '2026-11-08', ms: 600_000, sessions: 2 });
  await db.calibrationProfiles.put({
    id: 'prof',
    name: 'Piano de casa',
    gain: 2,
    a4Hz: 440,
    updatedAt: 7,
  } as never);
  await db.midiSessions.put({
    id: 'm1',
    startedAt: 5,
    device: 'x',
    durationMs: 10,
    events: [],
  });
  await db.labelledTakes.put({
    id: 't1',
    createdAt: 9,
    device: 'mic',
    sampleRate: 16000,
    audio: new Uint8Array([1, 2, 3, 4, 5]).buffer,
    events: [],
    durationMs: 10,
    profile: { a4Hz: 440, gain: 1, latencyMs: 0 },
  });
}

async function dump(db: PianoLabDB) {
  const out: Record<string, unknown[]> = {};
  for (const name of BACKUP_TABLES) {
    const rows = await db.table(name).toArray();
    out[name] = rows.map((row) => {
      const { id, ...rest } = row as Record<string, unknown>;
      const audio =
        Object.prototype.toString.call(rest.audio) === '[object ArrayBuffer]'
          ? [...new Uint8Array(rest.audio as ArrayBuffer)]
          : rest.audio;
      return name === 'practiceAttempts' ? { ...rest } : { id, ...rest, audio };
    });
  }
  return out;
}

async function exported(db: PianoLabDB, includeRecordings = true) {
  return createBackupRepo(db).export({ appVersion: '1.0.0', includeRecordings, now: 123 });
}

function parsed(text: string): BackupFile {
  const result = parseBackup(text);
  if (!result.ok) throw new Error(result.error);
  return result.backup;
}

describe('copia de seguridad: exportar', () => {
  it('lleva todas las tablas de Dexie', () => {
    const tables = source.tables.map((table) => table.name).sort();
    expect(tables).toEqual([...BACKUP_TABLES].sort());
  });

  it('escribe la cabecera, los recuentos y el audio en base64', async () => {
    await seed(source);
    const file = JSON.parse(await exported(source));
    expect(file).toMatchObject({
      format: BACKUP_FORMAT,
      version: BACKUP_VERSION,
      appVersion: '1.0.0',
      schema: 7,
      exportedAt: 123,
    });
    expect(file.counts).toMatchObject({ songs: 2, practiceSessions: 1, practiceAttempts: 2 });
    expect(typeof file.tables.labelledTakes[0].audio).toBe('string');
    expect(file.tables.practiceAttempts[0]).not.toHaveProperty('id');
  });

  it('puede dejar fuera las grabaciones', async () => {
    await seed(source);
    const file = JSON.parse(await exported(source, false));
    expect(file.tables.labelledTakes).toEqual([]);
    expect(file.tables.midiSessions).toEqual([]);
    expect(file.tables.songs).toHaveLength(2);
  });
});

describe('copia de seguridad: reemplazar', () => {
  it('restaura en otro dispositivo todo el estado', async () => {
    await seed(source);
    const backup = parsed(await exported(source));
    // El destino tiene datos propios que deben desaparecer.
    await target.songs.put(song('otra', 1));
    await target.practiceDays.put({ day: '2020-01-01', ms: 1, sessions: 1 });

    const report = await createBackupRepo(target).import(backup, 'replace');

    expect(await dump(target)).toEqual(await dump(source));
    expect(report.tables.songs.added).toBe(2);
    expect(reportChanges(report)).toBeGreaterThan(0);
  });

  it('no cambia nada si la carga falla a mitad', async () => {
    await seed(source);
    await target.songs.put(song('local', 1));
    const backup = parsed(await exported(source));
    // Dos canciones con el mismo id hacen fallar la inserción en bloque.
    backup.tables.songs = [song('dup', 1), song('dup', 2)];
    await expect(createBackupRepo(target).import(backup, 'replace')).rejects.toThrow();
    expect((await target.songs.toArray()).map((s) => s.id)).toEqual(['local']);
    expect(await target.practiceSessions.count()).toBe(0);
  });
});

describe('copia de seguridad: fusionar', () => {
  it('no duplica registros al importar dos veces', async () => {
    await seed(source);
    const backup = parsed(await exported(source));
    const repo = createBackupRepo(target);
    await repo.import(backup, 'merge');
    const first = await dump(target);
    const second = await repo.import(backup, 'merge');
    expect(await dump(target)).toEqual(first);
    expect(await target.practiceAttempts.count()).toBe(2);
    expect(reportChanges(second)).toBe(0);
  });

  it('gana la canción más reciente y se conserva la local si empatan', async () => {
    await seed(source);
    await target.songs.bulkPut([song('s1', 500, 'Local nueva'), song('s2', 200, 'Local empate')]);
    const backup = parsed(await exported(source));
    const report = await createBackupRepo(target).import(backup, 'merge');
    const songs = Object.fromEntries((await target.songs.toArray()).map((s) => [s.id, s.title]));
    expect(songs).toEqual({ s1: 'Local nueva', s2: 'Local empate' });
    expect(report.tables.songs).toEqual({ added: 0, updated: 0, skipped: 2 });
  });

  it('actualiza el dominio si la copia es más reciente', async () => {
    await seed(source);
    await target.chordMastery.put({
      id: 'chord:C',
      kind: 'chord',
      level: 1,
      dueAt: 1,
      hits: 1,
      misses: 0,
      updatedAt: 2,
    });
    await createBackupRepo(target).import(parsed(await exported(source)), 'merge');
    expect((await target.chordMastery.get('chord:C'))?.level).toBe(3);
  });

  it('conserva los ajustes locales y une los ejemplos vistos', async () => {
    await seed(source);
    await target.settings.put({ ...DEFAULT_SETTINGS, theme: 'light', seenExamples: ['b'] });
    await createBackupRepo(target).import(parsed(await exported(source)), 'merge');
    const stored = await target.settings.get('app');
    expect(stored?.theme).toBe('light');
    expect(stored?.seenExamples.sort()).toEqual(['a', 'b']);
  });

  it('en los días toma el mayor valor y no suma', async () => {
    await seed(source);
    await target.practiceDays.bulkPut([
      { day: '2026-11-08', ms: 900_000, sessions: 1 },
      { day: '2026-11-07', ms: 5, sessions: 1 },
    ]);
    await createBackupRepo(target).import(parsed(await exported(source)), 'merge');
    expect(await target.practiceDays.get('2026-11-08')).toEqual({
      day: '2026-11-08',
      ms: 900_000,
      sessions: 2,
    });
    expect(await target.practiceDays.count()).toBe(2);
  });

  it('no añade intentos de una sesión que ya existía', async () => {
    await seed(source);
    await target.practiceSessions.put(session('p1'));
    const report = await createBackupRepo(target).import(parsed(await exported(source)), 'merge');
    expect(await target.practiceAttempts.count()).toBe(0);
    expect(report.tables.practiceAttempts).toEqual({ added: 0, updated: 0, skipped: 2 });
  });
});

describe('copia de seguridad: validación', () => {
  const valid = async () => {
    await seed(source);
    return JSON.parse(await exported(source)) as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
  };

  it('acepta la copia propia', async () => {
    expect(parseBackup(await exported(await seed(source).then(() => source))).ok).toBe(true);
  });

  it('rechaza un JSON cortado', async () => {
    const text = await exported(source);
    const result = parseBackup(text.slice(0, text.length - 20));
    expect(result).toMatchObject({ ok: false });
    expect(!result.ok && result.error).toMatch(/dañado/);
  });

  it('rechaza un archivo que no es una copia', () => {
    for (const text of ['[]', '{"hola":1}', '"x"', 'null']) {
      const result = parseBackup(text);
      expect(!result.ok && result.error).toMatch(/no es una copia/);
    }
  });

  it('rechaza una versión más nueva con un mensaje claro', async () => {
    const file = await valid();
    file.version = BACKUP_VERSION + 1;
    const result = parseBackup(JSON.stringify(file));
    expect(!result.ok && result.error).toMatch(/versión más nueva/);
  });

  it('rechaza recuentos que no cuadran', async () => {
    const file = await valid();
    file.tables.songs.pop();
    const result = parseBackup(JSON.stringify(file));
    expect(!result.ok && result.error).toMatch(/«songs»/);
  });

  it('rechaza un registro con tipos erróneos y dice cuál', async () => {
    const file = await valid();
    file.tables.practiceDays[0].ms = 'mucho';
    file.counts.practiceDays = 1;
    const result = parseBackup(JSON.stringify(file));
    expect(!result.ok && result.error).toMatch(/Registro 1 de «practiceDays»/);
  });

  it('un archivo rechazado no toca la base', async () => {
    await target.songs.put(song('local', 1));
    const result = parseBackup('{"format":"pianolab-backup","version":99}');
    expect(result.ok).toBe(false);
    expect(await target.songs.count()).toBe(1);
  });

  it('trata una tabla ausente como vacía', async () => {
    const file = await valid();
    delete file.tables.songs;
    delete file.counts.songs;
    const result = parseBackup(JSON.stringify(file));
    expect(result.ok && result.backup.tables.songs).toEqual([]);
  });
});

describe('Dexie 7: migración', () => {
  it('quien ya tenía ajustes no ve la bienvenida y la tabla de días existe', async () => {
    const name = `pianolab-v6-${counter}`;
    const old = new PianoLabDB(name);
    old.close();
    const { default: Dexie } = await import('dexie');
    const v6 = new Dexie(name);
    v6.version(6).stores({
      settings: 'id',
      chordMastery: 'id, kind, dueAt',
      midiSessions: 'id, startedAt',
      calibrationProfiles: 'id, updatedAt',
      labelledTakes: 'id, createdAt',
      songs: 'id, title, artist, updatedAt',
      practiceSessions: 'id, songId, startedAt, [songId+startedAt]',
      practiceAttempts: '++id, sessionId',
    });
    await v6.table('settings').put({ id: 'app', theme: 'dark', notation: 'latina' });
    v6.close();

    const migrated = new PianoLabDB(name);
    expect(await migrated.settings.get('app')).toMatchObject({
      theme: 'dark',
      onboardingDone: true,
    });
    expect(await migrated.practiceDays.count()).toBe(0);
  });

  it('importar una copia deja la bienvenida como vista', async () => {
    await seed(source);
    const text = await exported(source);
    // La copia de un dispositivo antiguo no trae el campo.
    const file = JSON.parse(text);
    delete file.tables.settings[0].onboardingDone;
    await createBackupRepo(target).import(parsed(JSON.stringify(file)), 'replace');
    expect((await target.settings.get('app'))?.onboardingDone).toBe(true);
  });
});
