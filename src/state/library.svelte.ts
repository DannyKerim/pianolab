import { EXAMPLE_REVISION, EXAMPLE_SONGS } from '../content/example-songs';
import { searchSongs } from '../core/song';
import { db } from '../data/db';
import {
  createSongsRepo,
  type SongInput,
  type SongsRepo,
  type StoredSong,
} from '../data/songs-repo';

/** Fecha de guardado de los ejemplos recibidos solos: anterior a cualquier canción propia. */
const EXAMPLE_EPOCH = 1;

/** Biblioteca local de canciones: lista, búsqueda y guardado en IndexedDB (ADR 0014). */
export class LibraryState {
  songs = $state<StoredSong[]>([]);
  query = $state('');
  loaded = $state(false);
  /** Las canciones que cumplen la búsqueda, con las del título primero. */
  filtered = $derived(searchSongs(this.songs, this.query));

  /** Ejemplos que no están en la biblioteca (borrados o aún no recibidos). */
  missingExamples = $derived(
    EXAMPLE_SONGS.filter((example) => !this.songs.some((song) => song.id === example.id)).length,
  );

  readonly #repo: SongsRepo;

  constructor(repo: SongsRepo) {
    this.#repo = repo;
  }

  async load(): Promise<void> {
    this.songs = await this.#repo.all();
    this.loaded = true;
  }

  byId(id: string | null): StoredSong | undefined {
    return id === null ? undefined : this.songs.find((song) => song.id === id);
  }

  /** Crea o actualiza una canción y la deja la primera de la lista. */
  async save(input: SongInput): Promise<StoredSong> {
    const song = await this.#repo.save(input);
    this.songs = [song, ...this.songs.filter((other) => other.id !== song.id)];
    return song;
  }

  async remove(id: string): Promise<void> {
    await this.#repo.remove(id);
    this.songs = this.songs.filter((song) => song.id !== id);
  }

  /**
   * Recibe los ejemplos que la biblioteca no había visto, sin adelantarlos a las canciones del
   * usuario (quedan al final de la lista), y pone al día los que cambiaron en una revisión
   * posterior a `revision` si el usuario no los ha editado (se guardaron y no se tocaron más).
   * Devuelve los ids vistos y la revisión alcanzada, para guardarlos: un ejemplo borrado no vuelve solo.
   */
  async syncExamples(
    seen: readonly string[],
    revision = 1,
  ): Promise<{ seen: string[]; revision: number }> {
    const fresh = EXAMPLE_SONGS.filter((example) => !seen.includes(example.id));
    for (const [position, example] of fresh.entries()) {
      if (this.byId(example.id)) continue;
      const song = await this.#repo.save(
        { id: example.id, source: example.source },
        EXAMPLE_EPOCH + fresh.length - position,
      );
      this.songs = [...this.songs, song].sort((a, b) => b.updatedAt - a.updatedAt);
    }
    for (const example of EXAMPLE_SONGS) {
      if ((example.revision ?? 1) <= revision) continue;
      const stored = this.byId(example.id);
      if (!stored || stored.createdAt !== stored.updatedAt || stored.source === example.source) {
        continue;
      }
      const song = await this.#repo.save(
        { id: example.id, source: example.source },
        stored.updatedAt,
      );
      this.songs = this.songs.map((other) => (other.id === song.id ? song : other));
    }
    return { seen: EXAMPLE_SONGS.map((example) => example.id), revision: EXAMPLE_REVISION };
  }

  /** Añade las canciones de ejemplo que todavía no están. Devuelve las nuevas. */
  async addExamples(): Promise<StoredSong[]> {
    const added: StoredSong[] = [];
    for (const example of EXAMPLE_SONGS) {
      if (this.byId(example.id)) continue;
      added.push(await this.save({ id: example.id, source: example.source }));
    }
    return added;
  }
}

export const library = new LibraryState(createSongsRepo(db));
