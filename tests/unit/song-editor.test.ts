import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SongInput, StoredSong } from '../../src/data/songs-repo';
import {
  DRAFT_KEY,
  MAX_FILE_BYTES,
  NEW_SONG_TEMPLATE,
  PREVIEW_DELAY_MS,
  SongEditor,
} from '../../src/state/song-editor.svelte';

function memoryStorage() {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
    removeItem: (key: string) => void data.delete(key),
  };
}

function stored(overrides: Partial<StoredSong> = {}): StoredSong {
  return {
    id: 'uno',
    title: 'Uno',
    artist: '',
    key: 'C',
    source: '{title: Uno}\n| C | G |',
    derivedFrom: null,
    semitones: 0,
    createdAt: 1,
    updatedAt: 1,
    ...overrides,
  };
}

function setup(save?: (input: SongInput) => Promise<StoredSong>) {
  const storage = memoryStorage();
  const saved: SongInput[] = [];
  const editor = new SongEditor({
    storage,
    save:
      save ??
      (async (input) => {
        saved.push(input);
        return stored({ id: input.id ?? 'nuevo', source: input.source, title: 'Guardada' });
      }),
  });
  return { editor, storage, saved };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('SongEditor: escribir', () => {
  it('la vista previa espera una pausa tras la última tecla', () => {
    const { editor } = setup();
    editor.setText('| C |');
    expect(editor.text).toBe('| C |');
    expect(editor.pending).toBe(true);
    expect(editor.preview.song.events).toHaveLength(0);
    vi.advanceTimersByTime(PREVIEW_DELAY_MS - 1);
    editor.setText('| C | G |');
    vi.advanceTimersByTime(PREVIEW_DELAY_MS - 1);
    expect(editor.pending).toBe(true);
    vi.advanceTimersByTime(2);
    expect(editor.pending).toBe(false);
    expect(editor.preview.song.events).toHaveLength(2);
  });

  it('flush lee el texto al momento', () => {
    const { editor } = setup();
    editor.setText('| Am |');
    editor.flush();
    expect(editor.preview.song.events[0]?.symbol).toBe('Am');
    expect(editor.pending).toBe(false);
  });

  it('señala cada error y aviso con su línea y nunca toca el texto', () => {
    const { editor } = setup();
    const text = '{key: Q}\n[C]uno [Xyz]dos\n| C |\n{tempo: x}';
    editor.setText(text);
    editor.flush();
    expect(editor.text).toBe(text);
    expect([...editor.byLine.keys()]).toEqual([1, 2, 4]);
    expect(editor.errorCount).toBe(2);
    expect(editor.warningCount).toBe(1);
    expect(editor.byLine.get(2)?.[0]?.message).toContain('Xyz');
  });

  it('un texto con errores graves se puede seguir editando y guardando', async () => {
    const { editor, saved } = setup();
    editor.setText('{key: Q}\n| C |');
    const result = await editor.save();
    expect(result).not.toBeNull();
    expect(saved[0]?.source).toBe('{key: Q}\n| C |');
  });
});

describe('SongEditor: abrir', () => {
  it('una canción nueva empieza con la plantilla, que se lee sin errores', () => {
    const { editor } = setup();
    editor.open(null);
    expect(editor.text).toBe(NEW_SONG_TEMPLATE);
    expect(editor.editingId).toBeNull();
    expect(editor.preview.errors).toEqual([]);
    expect(editor.preview.song.events.length).toBeGreaterThan(4);
    expect(editor.dirty).toBe(true);
  });

  it('una guardada se abre con su texto, sin cambios pendientes', () => {
    const { editor, storage } = setup();
    editor.open(stored({ derivedFrom: 'padre', semitones: 2 }));
    expect(editor.text).toBe('{title: Uno}\n| C | G |');
    expect(editor.editingId).toBe('uno');
    expect(editor.derivedFrom).toBe('padre');
    expect(editor.dirty).toBe(false);
    expect(storage.data.size).toBe(0);
  });
});

describe('SongEditor: borrador', () => {
  it('guarda el borrador en cada cambio y lo recupera al recargar', () => {
    const { editor, storage } = setup();
    editor.open(stored());
    editor.setText('{title: Uno}\n| C | G | Am |');
    expect(JSON.parse(storage.data.get(DRAFT_KEY) as string)).toMatchObject({
      id: 'uno',
      text: '{title: Uno}\n| C | G | Am |',
    });

    const reloaded = new SongEditor({ storage, save: async () => stored() });
    expect(reloaded.restore()).toBe(true);
    expect(reloaded.text).toBe('{title: Uno}\n| C | G | Am |');
    expect(reloaded.editingId).toBe('uno');
    expect(reloaded.restored).toBe(true);
    expect(reloaded.preview.song.events).toHaveLength(3);
  });

  it('sin borrador no restaura nada, y un borrador roto se ignora', () => {
    const { editor, storage } = setup();
    expect(editor.restore()).toBe(false);
    storage.data.set(DRAFT_KEY, '{no es json');
    expect(editor.restore()).toBe(false);
    storage.data.set(DRAFT_KEY, JSON.stringify({ text: 5 }));
    expect(editor.restore()).toBe(false);
    storage.data.set(DRAFT_KEY, JSON.stringify({ text: '' }));
    expect(editor.restore()).toBe(false);
  });

  it('funciona sin almacenamiento o si este falla', () => {
    const editor = new SongEditor({ storage: null, save: async () => stored() });
    editor.setText('| C |');
    expect(editor.restore()).toBe(false);
    const broken = new SongEditor({
      save: async () => stored(),
      storage: {
        getItem: () => {
          throw new Error('bloqueado');
        },
        setItem: () => {
          throw new Error('cuota');
        },
        removeItem: () => {
          throw new Error('bloqueado');
        },
      },
    });
    expect(() => broken.setText('| C |')).not.toThrow();
    expect(broken.restore()).toBe(false);
    expect(broken.text).toBe('| C |');
  });

  it('descartar vuelve al texto guardado y borra el borrador de una canción nueva', () => {
    const { editor, storage } = setup();
    editor.open(stored());
    editor.setText('otra cosa');
    editor.discard();
    expect(editor.text).toBe('{title: Uno}\n| C | G |');
    expect(storage.data.size).toBe(0);
    editor.open(null);
    editor.discard();
    expect(editor.text).toBe('');
    expect(storage.data.size).toBe(0);
  });
});

describe('SongEditor: guardar', () => {
  it('guarda, se queda con el id y borra el borrador', async () => {
    const { editor, storage, saved } = setup();
    editor.open(null);
    expect(storage.data.size).toBe(1);
    const song = await editor.save();
    expect(song?.id).toBe('nuevo');
    expect(saved[0]).toMatchObject({ source: NEW_SONG_TEMPLATE, derivedFrom: null, semitones: 0 });
    expect(saved[0]).not.toHaveProperty('id');
    expect(editor.editingId).toBe('nuevo');
    expect(editor.dirty).toBe(false);
    expect(storage.data.size).toBe(0);
    expect(editor.message).toBe('Guardada «Guardada».');
    editor.setText('{title: Otra}\n| C |');
    await editor.save();
    expect(saved[1]?.id).toBe('nuevo');
  });

  it('si falla, conserva el texto y el borrador y lo dice', async () => {
    const { editor, storage } = setup(async () => {
      throw new Error('disco lleno');
    });
    editor.setText('| C | G |');
    expect(await editor.save()).toBeNull();
    expect(editor.text).toBe('| C | G |');
    expect(editor.dirty).toBe(true);
    expect(editor.saving).toBe(false);
    expect(storage.data.size).toBe(1);
    expect(editor.message).toContain('El texto sigue aquí');
  });

  it('un texto vacío no se guarda', async () => {
    const { editor, saved } = setup();
    expect(editor.canSave).toBe(false);
    expect(await editor.save()).toBeNull();
    editor.setText('   \n');
    expect(await editor.save()).toBeNull();
    expect(saved).toEqual([]);
  });
});

describe('SongEditor: importar archivos', () => {
  const file = (name: string, content: string, size = content.length) => ({
    name,
    size,
    text: async () => content,
  });

  it.each(['cancion.cho', 'cancion.chopro', 'cancion.txt'])('lee %s', async (name) => {
    const { editor } = setup();
    expect(await editor.importFile(file(name, '{title: Dentro}\n[C]hola [G]mundo'))).toBe(true);
    expect(editor.text).toBe('{title: Dentro}\n[C]hola [G]mundo');
    expect(editor.preview.song.title).toBe('Dentro');
    expect(editor.editingId).toBeNull();
    expect(editor.message).toContain(name);
  });

  it('sin título en el archivo usa el nombre del archivo', async () => {
    const { editor } = setup();
    await editor.importFile(file('Mi tema.cho', '| C | G |'));
    expect(editor.preview.song.title).toBe('Mi tema');
    expect(editor.text.startsWith('{title: Mi tema}\n')).toBe(true);
  });

  it('quita la marca de orden de bytes', async () => {
    const { editor } = setup();
    await editor.importFile(file('a.txt', '﻿{title: A}\n| C |'));
    expect(editor.text).toBe('{title: A}\n| C |');
  });

  it('rechaza un archivo enorme o ilegible sin tocar lo que había', async () => {
    const { editor } = setup();
    editor.setText('| C |');
    expect(await editor.importFile(file('gran.txt', 'x', MAX_FILE_BYTES + 1))).toBe(false);
    expect(editor.text).toBe('| C |');
    expect(editor.message).toContain('pesa demasiado');
    const unreadable = {
      name: 'roto.cho',
      size: 3,
      text: async () => {
        throw new Error('no');
      },
    };
    expect(await editor.importFile(unreadable)).toBe(false);
    expect(editor.text).toBe('| C |');
    expect(editor.message).toContain('No se pudo leer');
  });
});
