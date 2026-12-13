import { keyName, type Key } from '../core/theory';
import { parseSong, resolveKey } from '../core/song';
import type { PianoLabDB } from './db';

/** Una canción guardada: el texto tal cual se escribió y lo mínimo para listarla (ADR 0014). */
export interface StoredSong {
  id: string;
  title: string;
  artist: string;
  /** Tonalidad indicada o detectada ("G", "Am"), vacía si no hay acordes. */
  key: string;
  source: string;
  /** Id de la canción de la que sale esta versión transportada, o null. */
  derivedFrom: string | null;
  /** Semitonos que se transportó respecto a la original, o 0. */
  semitones: number;
  createdAt: number;
  updatedAt: number;
}

export interface SongInput {
  source: string;
  /** Si existe, se actualiza esa canción; si no, se crea una nueva. */
  id?: string;
  derivedFrom?: string | null;
  semitones?: number;
}

function keyLabel(key: Key): string {
  return keyName(key, 'americana')
    .replace(/ mayor$/, '')
    .replace(/ menor$/, 'm');
}

/** Título, artista y tonalidad que salen del texto. */
export function describeSource(source: string): Pick<StoredSong, 'title' | 'artist' | 'key'> {
  const { song } = parseSong(source);
  const resolved = resolveKey(song);
  return {
    title: song.title,
    artist: song.artist,
    key: resolved ? keyLabel(resolved.key) : '',
  };
}

function newId(): string {
  return (
    globalThis.crypto?.randomUUID?.() ?? `song-${Date.now()}-${Math.random().toString(36).slice(2)}`
  );
}

export function createSongsRepo(database: PianoLabDB) {
  return {
    /** Las canciones de la más reciente a la más antigua. */
    async all(): Promise<StoredSong[]> {
      return (await database.songs.orderBy('updatedAt').toArray()).reverse();
    },

    async get(id: string): Promise<StoredSong | undefined> {
      return database.songs.get(id);
    },

    /** Crea o actualiza una canción. Los datos de lista salen siempre del texto. */
    async save(input: SongInput, now = Date.now()): Promise<StoredSong> {
      return database.transaction('rw', database.songs, async () => {
        const previous = input.id ? await database.songs.get(input.id) : undefined;
        const song: StoredSong = {
          ...describeSource(input.source),
          id: previous?.id ?? input.id ?? newId(),
          source: input.source,
          derivedFrom: input.derivedFrom ?? previous?.derivedFrom ?? null,
          semitones: input.semitones ?? previous?.semitones ?? 0,
          createdAt: previous?.createdAt ?? now,
          updatedAt: now,
        };
        await database.songs.put(song);
        return song;
      });
    },

    async remove(id: string): Promise<void> {
      await database.songs.delete(id);
    },

    async clear(): Promise<void> {
      await database.songs.clear();
    },
  };
}

export type SongsRepo = ReturnType<typeof createSongsRepo>;
