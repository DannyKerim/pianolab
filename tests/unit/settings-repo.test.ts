import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { PianoLabDB } from '../../src/data/db';
import { createSettingsRepo, DEFAULT_SETTINGS } from '../../src/data/settings-repo';

let database: PianoLabDB;

beforeEach(() => {
  database = new PianoLabDB(`pianolab-test-${crypto.randomUUID()}`);
});

afterEach(async () => {
  await database.delete();
});

describe('settings repo', () => {
  it('devuelve los valores por defecto si no hay nada guardado', async () => {
    const repo = createSettingsRepo(database);
    expect(await repo.load()).toEqual(DEFAULT_SETTINGS);
  });

  it('guarda cambios parciales sin perder el resto', async () => {
    const repo = createSettingsRepo(database);
    await repo.save({ theme: 'dark' });
    await repo.save({ notation: 'latina' });
    expect(await repo.load()).toEqual({
      ...DEFAULT_SETTINGS,
      theme: 'dark',
      notation: 'latina',
    });
  });

  it('guarda el ajuste de la otra notación y lo completa en registros antiguos', async () => {
    await database.settings.put({ id: 'app', theme: 'dark', notation: 'latina' } as never);
    const repo = createSettingsRepo(database);
    expect((await repo.load()).showAltNotation).toBe(false);
    await repo.save({ showAltNotation: true });
    expect((await repo.load()).showAltNotation).toBe(true);
  });

  it('persiste entre instancias de la base de datos', async () => {
    await createSettingsRepo(database).save({ theme: 'light' });
    const reopened = new PianoLabDB(database.name);
    expect((await createSettingsRepo(reopened).load()).theme).toBe('light');
    reopened.close();
  });

  it('guarda el dispositivo MIDI y el sonido de las notas MIDI, y completa registros antiguos', async () => {
    await database.settings.put({ id: 'app', theme: 'dark', notation: 'latina' } as never);
    const repo = createSettingsRepo(database);
    expect(await repo.load()).toMatchObject({ midiDeviceId: 'all', midiSound: false });
    await repo.save({ midiDeviceId: 'abc', midiSound: true });
    expect(await repo.load()).toMatchObject({ midiDeviceId: 'abc', midiSound: true });
  });

  it('guarda las tolerancias de validación y por defecto son permisivas', async () => {
    const repo = createSettingsRepo(database);
    expect(await repo.load()).toMatchObject({
      strictOctave: false,
      strictDuplicates: false,
      strictInversion: false,
      recordMidi: false,
    });
    await repo.save({ strictOctave: true, strictInversion: true });
    expect(await repo.load()).toMatchObject({
      strictOctave: true,
      strictDuplicates: false,
      strictInversion: true,
    });
  });
});
