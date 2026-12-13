import Dexie from 'dexie';
import { beforeEach, describe, expect, it } from 'vitest';
import { isBandStyle } from '../../src/content/band-styles';
import { EXAMPLE_REVISION, EXAMPLE_SONGS } from '../../src/content/example-songs';
import {
  barAtBeat,
  eventAtBeat,
  loopOfBars,
  loopOfSection,
  normalizeText,
  parseSong,
  percentToDb,
  searchSongs,
} from '../../src/core/song';
import { PianoLabDB } from '../../src/data/db';
import { DEFAULT_SETTINGS } from '../../src/data/settings-repo';
import { createSongsRepo, describeSource } from '../../src/data/songs-repo';
import { LibraryState } from '../../src/state/library.svelte';

let counter = 0;
let name: string;

beforeEach(() => {
  name = `pianolab-songs-${counter++}`;
});

const GRACE = '{title: Amazing Grace}\n{artist: Tradicional}\n{key: G}\n| G | C | G |';

describe('descripción de una canción', () => {
  it('saca título, artista y tonalidad del texto', () => {
    expect(describeSource(GRACE)).toEqual({
      title: 'Amazing Grace',
      artist: 'Tradicional',
      key: 'G',
    });
    expect(describeSource('{title: Triste}\n| Am | Dm | E7 | Am |').key).toBe('Am');
    expect(describeSource('')).toEqual({ title: 'Sin título', artist: '', key: '' });
  });
});

describe('repositorio de canciones', () => {
  it('guarda, lee y lista de la más reciente a la más antigua', async () => {
    const repo = createSongsRepo(new PianoLabDB(name));
    const a = await repo.save({ source: '{title: A}\n| C |' }, 1000);
    const b = await repo.save({ source: '{title: B}\n| G |' }, 2000);
    expect(a.id).not.toBe(b.id);
    expect((await repo.all()).map((song) => song.title)).toEqual(['B', 'A']);
    expect(await repo.get(a.id)).toMatchObject({
      title: 'A',
      source: '{title: A}\n| C |',
      semitones: 0,
    });
  });

  it('guarda el texto tal cual, también con errores', async () => {
    const repo = createSongsRepo(new PianoLabDB(name));
    const text = '{title: Roto\n[C]uno [Xyz]dos\r\n| % |';
    const saved = await repo.save({ source: text });
    expect((await repo.get(saved.id))?.source).toBe(text);
  });

  it('actualiza sin cambiar la fecha de creación ni el origen', async () => {
    const repo = createSongsRepo(new PianoLabDB(name));
    const original = await repo.save({ source: '{title: Uno}\n| C |' }, 1000);
    const copy = await repo.save(
      { source: '{title: Uno}\n| D |', derivedFrom: original.id, semitones: 2 },
      2000,
    );
    const edited = await repo.save({ id: copy.id, source: '{title: Uno (Re)}\n| D |' }, 3000);
    expect(edited).toMatchObject({
      id: copy.id,
      title: 'Uno (Re)',
      createdAt: 2000,
      updatedAt: 3000,
      derivedFrom: original.id,
      semitones: 2,
    });
    expect(await createSongsRepo(new PianoLabDB(name)).all()).toHaveLength(2);
  });

  it('borra y vacía', async () => {
    const repo = createSongsRepo(new PianoLabDB(name));
    const a = await repo.save({ source: '| C |' });
    await repo.save({ source: '| G |' });
    await repo.remove(a.id);
    expect(await repo.all()).toHaveLength(1);
    await repo.clear();
    expect(await repo.all()).toEqual([]);
  });

  it('migrar de la versión 4 a la última conserva los datos y crea la tabla de canciones', async () => {
    const v4 = new Dexie(name);
    v4.version(1).stores({ settings: 'id' });
    v4.version(2).stores({ chordMastery: 'id, kind, dueAt' });
    v4.version(3).stores({ midiSessions: 'id, startedAt' });
    v4.version(4).stores({ calibrationProfiles: 'id, updatedAt', labelledTakes: 'id, createdAt' });
    await v4.table('settings').put({ id: 'app', theme: 'dark', notation: 'latina' });
    v4.close();

    const db = new PianoLabDB(name);
    expect(db.verno).toBe(7);
    expect(await db.settings.get('app')).toMatchObject({ theme: 'dark' });
    expect(await db.songs.count()).toBe(0);
    expect(await db.practiceSessions.count()).toBe(0);
    const repo = createSongsRepo(db);
    await repo.save({ source: GRACE });
    expect(await db.songs.where('title').equals('Amazing Grace').count()).toBe(1);
  });
});

describe('búsqueda', () => {
  const songs = [
    { title: 'Cielo abierto', artist: 'PianoLab', source: '[D]Amanece sobre el [A]mar' },
    { title: 'Corazón de piano', artist: 'Ana', source: '| C | G |' },
    { title: 'Vals', artist: 'Corazones', source: '[F]gira la tarde' },
    { title: 'Blues', artist: 'PianoLab', source: 'el corazón late' },
  ];

  it('normaliza acentos y mayúsculas', () => {
    expect(normalizeText('CORAZÓN Ñandú')).toBe('corazon nandu');
  });

  it('encuentra por título, artista y texto, con el título primero', () => {
    expect(searchSongs(songs, 'corazon').map((song) => song.title)).toEqual([
      'Corazón de piano',
      'Vals',
      'Blues',
    ]);
    expect(searchSongs(songs, 'pianolab').map((song) => song.title)).toEqual([
      'Cielo abierto',
      'Blues',
    ]);
    expect(searchSongs(songs, 'amanece').map((song) => song.title)).toEqual(['Cielo abierto']);
  });

  it('pide todas las palabras, en cualquier orden', () => {
    expect(searchSongs(songs, 'pianolab corazon').map((song) => song.title)).toEqual(['Blues']);
    expect(searchSongs(songs, 'pianolab vals').map((song) => song.title)).toEqual([]);
    expect(searchSongs(songs, 'blues pianolab').map((song) => song.title)).toEqual(['Blues']);
    expect(searchSongs(songs, 'late corazon').map((song) => song.title)).toEqual(['Blues']);
  });

  it('una búsqueda vacía lo devuelve todo y una sin resultados, nada', () => {
    expect(searchSongs(songs, '  ')).toHaveLength(4);
    expect(searchSongs(songs, 'zzz')).toEqual([]);
    expect(searchSongs([], 'a')).toEqual([]);
  });

  it('encuentra en una biblioteca guardada sin conexión', async () => {
    const library = new LibraryState(createSongsRepo(new PianoLabDB(name)));
    await library.addExamples();
    library.query = 'alegria';
    expect(library.filtered.map((song) => song.title)).toEqual(['Oda a la alegría']);
    library.query = 'elisa';
    expect(library.filtered.map((song) => song.title)).toEqual(['Para Elisa (esquema armónico)']);
    library.query = 'pachelbel';
    expect(library.filtered.map((song) => song.title)).toEqual(['Canon en Re']);
    library.query = 'beethoven';
    expect(library.filtered.map((song) => song.title).sort()).toEqual([
      'Oda a la alegría',
      'Para Elisa (esquema armónico)',
    ]);
  });
});

describe('biblioteca', () => {
  it('guarda, ordena y borra, y recarga lo guardado', async () => {
    const database = new PianoLabDB(name);
    const library = new LibraryState(createSongsRepo(database));
    expect(library.loaded).toBe(false);
    await library.load();
    expect(library.loaded).toBe(true);
    const a = await library.save({ source: '{title: A}\n| C |' });
    const b = await library.save({ source: '{title: B}\n| G |' });
    expect(library.songs.map((song) => song.title)).toEqual(['B', 'A']);
    await library.save({ id: a.id, source: '{title: A2}\n| C |' });
    expect(library.songs.map((song) => song.title)).toEqual(['A2', 'B']);
    expect(library.byId(b.id)?.title).toBe('B');
    expect(library.byId(null)).toBeUndefined();
    await library.remove(b.id);
    expect(library.songs).toHaveLength(1);

    const again = new LibraryState(createSongsRepo(database));
    await again.load();
    expect(again.songs.map((song) => song.title)).toEqual(['A2']);
  });

  it('las canciones de ejemplo se leen sin errores y no se duplican', async () => {
    const ids = new Set<string>();
    for (const example of EXAMPLE_SONGS) {
      const { errors, song } = parseSong(example.source);
      expect(errors, example.id).toEqual([]);
      expect(song.events.length, example.id).toBeGreaterThan(5);
      expect(isBandStyle(song.style), example.id).toBe(true);
      expect(song.key, example.id).not.toBeNull();
      expect(song.artist, example.id).not.toBe('');
      expect(ids.has(example.id), example.id).toBe(false);
      ids.add(example.id);
      // Ninguna canción con derechos de autor: solo piezas de autores muertos hace más de 70 años.
      expect(example.source, example.id).not.toMatch(/copyright|©/i);
    }
    expect(EXAMPLE_SONGS).toHaveLength(3);
    const library = new LibraryState(createSongsRepo(new PianoLabDB(name)));
    expect(await library.addExamples()).toHaveLength(EXAMPLE_SONGS.length);
    expect(await library.addExamples()).toEqual([]);
    expect(library.songs).toHaveLength(EXAMPLE_SONGS.length);
  });
});

describe('ejemplos nuevos de cada versión', () => {
  const MINE = '{title: Mía}\n{artist: Yo}\n{key: C}\n| C | G |';

  it('llegan solos al final de la lista, sin adelantarse a las canciones del usuario', async () => {
    const library = new LibraryState(createSongsRepo(new PianoLabDB(name)));
    await library.save({ source: MINE });
    const { seen, revision } = await library.syncExamples([]);
    expect(seen).toEqual(EXAMPLE_SONGS.map((example) => example.id));
    expect(revision).toBe(EXAMPLE_REVISION);
    expect(library.songs).toHaveLength(EXAMPLE_SONGS.length + 1);
    expect(library.songs[0]?.title).toBe('Mía');
    expect(library.songs[1]?.id).toBe(EXAMPLE_SONGS[0]?.id);
    expect(library.missingExamples).toBe(0);
  });

  it('un ejemplo ya visto que se borró no vuelve solo, pero el botón lo recupera', async () => {
    const library = new LibraryState(createSongsRepo(new PianoLabDB(name)));
    await library.syncExamples([]);
    const gone = EXAMPLE_SONGS[2]!;
    await library.remove(gone.id);
    expect(library.missingExamples).toBe(1);
    await library.syncExamples(EXAMPLE_SONGS.map((example) => example.id));
    expect(library.byId(gone.id)).toBeUndefined();
    expect(await library.addExamples()).toHaveLength(1);
    expect(library.byId(gone.id)).toBeDefined();
  });

  it('solo añade los que no se habían visto', async () => {
    const library = new LibraryState(createSongsRepo(new PianoLabDB(name)));
    const old = EXAMPLE_SONGS.slice(0, 2).map((example) => example.id);
    await library.syncExamples([]);
    for (const example of EXAMPLE_SONGS) await library.remove(example.id);
    await library.syncExamples(old);
    expect(library.songs).toHaveLength(EXAMPLE_SONGS.length - old.length);
    expect(old.some((id) => library.byId(id))).toBe(false);
  });

  it('la configuración parte sin ejemplos vistos y en la primera revisión', () => {
    expect(DEFAULT_SETTINGS.seenExamples).toEqual([]);
    expect(DEFAULT_SETTINGS.examplesRevision).toBe(1);
  });

  describe('ejemplos revisados', () => {
    const revised = EXAMPLE_SONGS.filter((example) => (example.revision ?? 1) > 1);
    const ALL = EXAMPLE_SONGS.map((example) => example.id);

    it('los de las partes por mano llevan dos manos distintas', () => {
      expect(revised.length).toBeGreaterThanOrEqual(1);
      for (const example of revised) {
        const { song, errors } = parseSong(example.source);
        expect(errors, example.id).toEqual([]);
        expect(song.hands, example.id).not.toBeNull();
        const right = song.hands!.right.map((event) => `${event.symbol}@${event.startBeat}`);
        const left = song.hands!.left.map((event) => `${event.symbol}@${event.startBeat}`);
        expect(right, example.id).not.toEqual(left);
        // Las dos manos no tocan la misma cantidad de golpes.
        expect(song.hands!.right.length, example.id).not.toBe(song.hands!.left.length);
      }
    });

    it('si el usuario no los ha editado, se ponen al día con la versión nueva', async () => {
      const library = new LibraryState(createSongsRepo(new PianoLabDB(name)));
      const target = revised[0]!;
      const old = target.source.split('\n{start_of_right}')[0] as string;
      await library.save({ id: target.id, source: old });
      const { revision } = await library.syncExamples(ALL, 1);
      expect(revision).toBe(EXAMPLE_REVISION);
      expect(library.byId(target.id)?.source).toBe(target.source);
      expect(library.byId(target.id)?.createdAt).toBe(library.byId(target.id)?.updatedAt);
    });

    it('si el usuario los editó, no se tocan', async () => {
      const library = new LibraryState(createSongsRepo(new PianoLabDB(name)));
      const target = revised[0]!;
      const old = target.source.split('\n{start_of_right}')[0] as string;
      const repo = createSongsRepo(new PianoLabDB(name));
      await repo.save({ id: target.id, source: old }, 1000);
      await repo.save({ id: target.id, source: `${old}\n# mis notas` }, 5000);
      await library.load();
      await library.syncExamples(ALL, 1);
      expect(library.byId(target.id)?.source).toBe(`${old}\n# mis notas`);
    });

    it('con la revisión al día no se vuelve a tocar nada', async () => {
      const library = new LibraryState(createSongsRepo(new PianoLabDB(name)));
      const target = revised[0]!;
      const old = target.source.split('\n{start_of_right}')[0] as string;
      await library.save({ id: target.id, source: old });
      await library.syncExamples(ALL, EXAMPLE_REVISION);
      expect(library.byId(target.id)?.source).toBe(old);
    });
  });
});

describe('bucle A-B', () => {
  const { song } = parseSong(
    '{time: 4/4}\n{start_of_verse}\n| C | G |\n{end_of_verse}\n{start_of_chorus}\n| F | C | Am |\n{end_of_chorus}',
  );

  it('una sección entera', () => {
    expect(loopOfSection(song, 0)).toEqual({ from: 0, to: 8 });
    expect(loopOfSection(song, 1)).toEqual({ from: 8, to: 20 });
    expect(loopOfSection(song, 2)).toBeNull();
  });

  it('un rango de compases, incluidos los dos extremos', () => {
    expect(loopOfBars(song, 1, 2)).toEqual({ from: 4, to: 12 });
    expect(loopOfBars(song, 2, 1)).toEqual({ from: 4, to: 12 });
    expect(loopOfBars(song, 3, 3)).toEqual({ from: 12, to: 16 });
    expect(loopOfBars(song, -3, 99)).toEqual({ from: 0, to: 20 });
    expect(loopOfBars(parseSong('').song, 0, 1)).toBeNull();
  });

  it('el compás y el acorde que caen en un pulso', () => {
    expect(barAtBeat(song, 0)).toBe(0);
    expect(barAtBeat(song, 3.9)).toBe(0);
    expect(barAtBeat(song, 4)).toBe(1);
    expect(barAtBeat(song, 19.99)).toBe(4);
    expect(barAtBeat(song, 20)).toBe(-1);
    expect(barAtBeat(song, -1)).toBe(-1);
    const split = parseSong('| C G | Am |').song;
    expect([0, 1.9, 2, 3.9, 4].map((beat) => eventAtBeat(split, beat))).toEqual([0, 0, 1, 1, 2]);
    expect(eventAtBeat(split, 8)).toBe(-1);
    expect(eventAtBeat(parseSong('').song, 0)).toBe(-1);
  });
});

describe('volumen por pista', () => {
  it('80 % es el nivel de base y 0 silencia', () => {
    expect(percentToDb(80)).toBeCloseTo(0, 9);
    expect(percentToDb(40)).toBeCloseTo(-6.02, 2);
    expect(percentToDb(100)).toBeGreaterThan(0);
    expect(percentToDb(0)).toBe(-80);
    expect(percentToDb(Number.NaN)).toBe(-80);
    expect(percentToDb(0.01)).toBeGreaterThanOrEqual(-80);
  });

  it('los ajustes de la banda tienen valores de partida', () => {
    expect(DEFAULT_SETTINGS).toMatchObject({
      stageBand: true,
      stageMetronome: true,
      bandStyleId: 'auto',
      countInBars: 1,
      lastSongId: null,
    });
    expect(DEFAULT_SETTINGS.trackVolumes).toEqual({ bass: 80, drums: 80, pad: 80, click: 80 });
  });
});
