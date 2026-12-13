import Dexie from 'dexie';
import { beforeEach, describe, expect, it } from 'vitest';
import { DAY_MS } from '../../src/core/practice';
import { PianoLabDB } from '../../src/data/db';
import { createMasteryRepo } from '../../src/data/mastery-repo';
import { createSettingsRepo } from '../../src/data/settings-repo';

let counter = 0;
let name: string;

beforeEach(() => {
  name = `pianolab-test-${counter++}`;
});

const T0 = 1_700_000_000_000;

describe('esquema de Dexie', () => {
  it('migrar de la versión 1 a la última conserva los ajustes y crea las tablas nuevas', async () => {
    const v1 = new Dexie(name);
    v1.version(1).stores({ settings: 'id' });
    await v1.table('settings').put({
      id: 'app',
      theme: 'dark',
      notation: 'latina',
      showAltNotation: true,
    });
    v1.close();

    const db = new PianoLabDB(name);
    const settings = await createSettingsRepo(db).load();
    expect(settings).toMatchObject({ theme: 'dark', notation: 'latina', showAltNotation: true });
    expect(db.verno).toBe(7);
    expect(db.tables.map((table) => table.name).sort()).toEqual([
      'calibrationProfiles',
      'chordMastery',
      'labelledTakes',
      'midiSessions',
      'practiceAttempts',
      'practiceDays',
      'practiceSessions',
      'settings',
      'songs',
    ]);
    expect(await createMasteryRepo(db).all()).toEqual([]);
    db.close();
  });
});

describe('createMasteryRepo', () => {
  it('guarda aciertos y fallos y los devuelve tras reabrir la base', async () => {
    const first = new PianoLabDB(name);
    const repo = createMasteryRepo(first);
    await repo.answer('quality:minor:all', 'quality', true, T0);
    await repo.answer('quality:minor:all', 'quality', true, T0 + 1000);
    await repo.answer('quality:major:all', 'quality', false, T0);
    first.close();

    const reopened = new PianoLabDB(name);
    const records = await createMasteryRepo(reopened).all();
    const byId = new Map(records.map((r) => [r.id, r]));
    expect(byId.get('quality:minor:all')).toMatchObject({ level: 2, hits: 2, misses: 0 });
    expect(byId.get('quality:minor:all')?.dueAt).toBe(T0 + 1000 + 3 * DAY_MS);
    expect(byId.get('quality:major:all')).toMatchObject({
      level: 0,
      hits: 0,
      misses: 1,
      dueAt: T0,
    });
    reopened.close();
  });

  it('consulta por vencimiento con el índice dueAt', async () => {
    const db = new PianoLabDB(name);
    const repo = createMasteryRepo(db);
    await repo.answer('a', 'quality', false, T0);
    await repo.answer('b', 'quality', true, T0);
    const due = await db.chordMastery.where('dueAt').belowOrEqual(T0).toArray();
    expect(due.map((r) => r.id)).toEqual(['a']);
    db.close();
  });

  it('clear borra todo', async () => {
    const db = new PianoLabDB(name);
    const repo = createMasteryRepo(db);
    await repo.answer('a', 'quality', true, T0);
    await repo.clear();
    expect(await repo.all()).toEqual([]);
    db.close();
  });
});
