import { library } from './library.svelte';
import { SongEditor } from './song-editor.svelte';

function storage(): Storage | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

/** El editor de canciones de la sesión: comparte la biblioteca y guarda su borrador en el dispositivo. */
export const editor = new SongEditor({ save: (input) => library.save(input), storage: storage() });
