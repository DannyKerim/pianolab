import { SvelteMap } from 'svelte/reactivity';
import { parseSong, type ParseError, type ParseResult } from '../core/song';
import type { SongInput, StoredSong } from '../data/songs-repo';

export const DRAFT_KEY = 'pianolab:song-draft';
/** Un archivo de cifrado pesa unos pocos kilobytes: más de esto no es una canción. */
export const MAX_FILE_BYTES = 1_000_000;
/** Pausa tras la última tecla antes de volver a leer el texto, para no frenar la escritura. */
export const PREVIEW_DELAY_MS = 200;

export const NEW_SONG_TEMPLATE = `{title: Mi canción}
{artist: Yo}
{key: C}
{tempo: 100}
{time: 4/4}

{start_of_verse}
[C]Escribe la letra y pon los acordes [G]entre corchetes, [Am]justo antes de la [F]sílaba
{end_of_verse}

| C | G | Am | F |
`;

export interface EditorDeps {
  /** Guarda en la biblioteca (`LibraryState.save`). */
  save: (input: SongInput) => Promise<StoredSong>;
  /** Donde se guarda el borrador para no perder el texto al recargar. */
  storage?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null;
}

interface Draft {
  id: string | null;
  text: string;
  derivedFrom: string | null;
  semitones: number;
}

/**
 * Editor de canciones: el texto, su vista previa (con retraso para no frenar la escritura), los
 * errores por línea y un borrador que sobrevive a cerrar el panel y a recargar la página. Nunca
 * descarta el texto: solo cambia al abrir otra canción o descartar a propósito.
 */
export class SongEditor {
  text = $state('');
  /** Id de la canción que se edita, o null si es nueva. */
  editingId = $state<string | null>(null);
  derivedFrom = $state<string | null>(null);
  semitones = $state(0);
  /** Lectura del texto tal como estaba hace un momento. */
  preview = $state<ParseResult>(parseSong(''));
  /** El texto cambió y la vista previa aún no lo refleja. */
  pending = $state(false);
  saving = $state(false);
  /** Aviso para el lector de pantalla y para quien mira. */
  message = $state('');
  restored = $state(false);

  /** El texto con el que se abrió o se guardó por última vez. */
  #clean = '';
  #timer: ReturnType<typeof setTimeout> | null = null;
  readonly #deps: EditorDeps;

  constructor(deps: EditorDeps) {
    this.#deps = deps;
  }

  get dirty(): boolean {
    return this.text !== this.#clean;
  }

  get canSave(): boolean {
    return this.text.trim() !== '' && !this.saving;
  }

  /** Errores y avisos agrupados por línea. */
  byLine = $derived.by(() => {
    const map = new SvelteMap<number, ParseError[]>();
    for (const error of this.preview.errors) {
      const list = map.get(error.line);
      if (list) list.push(error);
      else map.set(error.line, [error]);
    }
    return map;
  });

  errorCount = $derived(this.preview.errors.filter((error) => error.severity === 'error').length);
  warningCount = $derived(
    this.preview.errors.filter((error) => error.severity === 'warning').length,
  );

  // ---------- Abrir y escribir ----------

  /** Empieza una canción nueva (con la plantilla) o abre una guardada. */
  open(song: StoredSong | null): void {
    this.#cancelTimer();
    this.restored = false;
    this.editingId = song?.id ?? null;
    this.derivedFrom = song?.derivedFrom ?? null;
    this.semitones = song?.semitones ?? 0;
    this.text = song ? song.source : NEW_SONG_TEMPLATE;
    this.#clean = song ? song.source : '';
    this.message = '';
    this.#parse();
    this.#storeDraft();
  }

  setText(text: string): void {
    this.text = text;
    this.restored = false;
    this.pending = true;
    this.#storeDraft();
    this.#cancelTimer();
    this.#timer = setTimeout(() => this.flush(), PREVIEW_DELAY_MS);
  }

  /** Lee el texto ya, sin esperar la pausa. */
  flush(): void {
    this.#cancelTimer();
    this.#parse();
  }

  /** Recupera el borrador de la última sesión, si lo hay. Devuelve si había uno. */
  restore(): boolean {
    const raw = this.#read();
    if (!raw) return false;
    this.editingId = raw.id;
    this.derivedFrom = raw.derivedFrom;
    this.semitones = raw.semitones;
    this.text = raw.text;
    this.#clean = '';
    this.restored = true;
    this.#parse();
    return true;
  }

  /** Lee un archivo (`.cho`, `.chopro`, `.txt`) y lo deja como canción nueva en el editor. */
  async importFile(file: Pick<File, 'name' | 'size' | 'text'>): Promise<boolean> {
    if (file.size > MAX_FILE_BYTES) {
      this.message = `«${file.name}» pesa demasiado para ser una canción (más de 1 MB).`;
      return false;
    }
    let content: string;
    try {
      content = (await file.text()).replace(/^\uFEFF/, '');
    } catch {
      this.message = `No se pudo leer «${file.name}».`;
      return false;
    }
    const name = file.name.replace(/\.[^.]+$/, '');
    const hasTitle = /^\s*\{\s*(?:title|t)\s*[:\s]/im.test(content);
    this.#cancelTimer();
    this.editingId = null;
    this.derivedFrom = null;
    this.semitones = 0;
    this.restored = false;
    this.text = hasTitle ? content : `{title: ${name}}\n${content}`;
    this.#clean = '';
    this.#parse();
    this.#storeDraft();
    this.message = `Se importó «${file.name}».`;
    return true;
  }

  // ---------- Guardar ----------

  /** Guarda la canción en la biblioteca. El texto queda en el editor pase lo que pase. */
  async save(): Promise<StoredSong | null> {
    if (!this.canSave) return null;
    this.flush();
    this.saving = true;
    try {
      const saved = await this.#deps.save({
        source: this.text,
        ...(this.editingId ? { id: this.editingId } : {}),
        derivedFrom: this.derivedFrom,
        semitones: this.semitones,
      });
      this.editingId = saved.id;
      this.#clean = this.text;
      this.#clearDraft();
      this.message = `Guardada «${saved.title}».`;
      return saved;
    } catch {
      this.message = 'No se pudo guardar. El texto sigue aquí: inténtalo de nuevo.';
      return null;
    } finally {
      this.saving = false;
    }
  }

  /** Vuelve al texto guardado (o vacía el editor si era una canción nueva). */
  discard(): void {
    this.#cancelTimer();
    this.text = this.#clean;
    this.restored = false;
    this.message = '';
    this.#parse();
    if (this.#clean === '') this.#clearDraft();
    else this.#storeDraft();
  }

  dispose(): void {
    this.#cancelTimer();
  }

  // ---------- Interno ----------

  #parse(): void {
    this.preview = parseSong(this.text);
    this.pending = false;
  }

  #cancelTimer(): void {
    if (this.#timer !== null) clearTimeout(this.#timer);
    this.#timer = null;
  }

  #read(): Draft | null {
    try {
      const raw = this.#deps.storage?.getItem(DRAFT_KEY);
      if (!raw) return null;
      const draft = JSON.parse(raw) as Partial<Draft>;
      if (typeof draft.text !== 'string' || draft.text === '') return null;
      return {
        text: draft.text,
        id: typeof draft.id === 'string' ? draft.id : null,
        derivedFrom: typeof draft.derivedFrom === 'string' ? draft.derivedFrom : null,
        semitones: typeof draft.semitones === 'number' ? draft.semitones : 0,
      };
    } catch {
      return null;
    }
  }

  #storeDraft(): void {
    try {
      if (this.text === '' || !this.dirty) {
        this.#deps.storage?.removeItem(DRAFT_KEY);
        return;
      }
      const draft: Draft = {
        id: this.editingId,
        text: this.text,
        derivedFrom: this.derivedFrom,
        semitones: this.semitones,
      };
      this.#deps.storage?.setItem(DRAFT_KEY, JSON.stringify(draft));
    } catch {
      // Sin almacenamiento (modo privado, cuota llena): el texto sigue en el editor.
    }
  }

  #clearDraft(): void {
    try {
      this.#deps.storage?.removeItem(DRAFT_KEY);
    } catch {
      // Igual que arriba.
    }
  }
}
