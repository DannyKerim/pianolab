<script lang="ts">
  import type { StoredSong } from '../../data/songs-repo';
  import { library } from '../../state/library.svelte';
  import { settings } from '../../state/settings.svelte';
  import { editor } from '../../state/songs.svelte';
  import type { StageState } from '../../state/stage.svelte';
  import Icon from './Icon.svelte';
  import SongEditor from './SongEditor.svelte';
  import SongHistory from './SongHistory.svelte';
  import Tabs from './Tabs.svelte';

  type Tab = 'biblioteca' | 'editor';

  let {
    open = $bindable(false),
    tab = $bindable('biblioteca'),
    stage,
  }: { open?: boolean; tab?: Tab; stage: StageState } = $props();

  let dialog: HTMLDialogElement;
  /** Canción cuyo historial está desplegado. */
  let historyId = $state<string | null>(null);
  const id = $props.id();

  $effect(() => {
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  });

  const tabs: { id: Tab; label: string }[] = [
    { id: 'biblioteca', label: 'Biblioteca' },
    { id: 'editor', label: 'Editor' },
  ];

  /** Se guarda como última canción antes de abrirla: una recarga inmediata la vuelve a abrir. */
  async function openSong(song: StoredSong) {
    open = false;
    await settings.setLastSongId(song.id);
    stage.loadStored(song);
  }

  function edit(song: StoredSong) {
    if (editor.dirty && editor.editingId !== song.id) {
      if (!confirm('Hay cambios sin guardar en el editor. ¿Abrir otra canción y descartarlos?'))
        return;
    }
    if (editor.editingId !== song.id || !editor.dirty) editor.open(song);
    tab = 'editor';
  }

  function newSong() {
    if (
      editor.dirty &&
      !confirm('Hay cambios sin guardar en el editor. ¿Empezar una canción nueva?')
    ) {
      tab = 'editor';
      return;
    }
    editor.open(null);
    tab = 'editor';
  }

  async function remove(song: StoredSong) {
    if (!confirm(`¿Borrar «${song.title}» de la biblioteca? No se puede deshacer.`)) return;
    await library.remove(song.id);
    if (stage.songId === song.id) {
      stage.clear();
      void settings.setLastSongId(null);
    }
  }

  async function onsaved(song: StoredSong) {
    tab = 'biblioteca';
    open = false;
    await settings.setLastSongId(song.id);
    stage.loadStored(song);
  }

  function dateText(time: number): string {
    return new Date(time).toLocaleDateString('es', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
  }

  function detail(song: StoredSong): string {
    // Las canciones de ejemplo llevan fecha 0 para ordenarse después de las del usuario: sin fecha que mostrar.
    const parts = [
      song.artist,
      song.key ? `en ${song.key}` : '',
      song.updatedAt > 0 ? dateText(song.updatedAt) : '',
    ];
    if (song.derivedFrom) {
      parts.unshift(`Transportada ${song.semitones > 0 ? '+' : ''}${song.semitones}`);
    }
    return parts.filter(Boolean).join(' · ');
  }
</script>

<dialog
  bind:this={dialog}
  aria-labelledby="{id}-title"
  onclose={() => (open = false)}
  onclick={(event) => {
    if (event.target === dialog) open = false;
  }}
  class="m-0 mt-auto max-h-[92dvh] w-full max-w-none overflow-y-auto rounded-t-3xl border border-line bg-surface p-0 text-fg shadow-card md:mr-0 md:ml-auto md:h-dvh md:max-h-dvh md:w-[44rem] md:max-w-[100vw] md:rounded-none md:rounded-l-3xl"
  data-testid="song-panel"
>
  <div class="flex flex-col gap-4 p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
    <div class="flex items-center justify-between">
      <h2 id="{id}-title" class="text-xl font-bold">Canciones</h2>
      <button
        type="button"
        class="rounded-full p-2 text-muted hover:bg-surface-2 hover:text-fg"
        aria-label="Cerrar canciones"
        onclick={() => (open = false)}
      >
        <Icon name="close" class="size-5" />
      </button>
    </div>

    <Tabs
      label="Canciones"
      idPrefix="canciones"
      {tabs}
      value={tab}
      onchange={(next) => (tab = next)}
    />

    <div id="canciones-panel" role="tabpanel" aria-labelledby="canciones-tab-{tab}">
      {#if tab === 'biblioteca'}
        <div class="flex flex-col gap-4" data-testid="song-library">
          <div class="flex flex-wrap items-end gap-2">
            <div class="flex min-w-48 flex-1 flex-col gap-1">
              <label for="{id}-search" class="text-sm font-semibold">Buscar</label>
              <input
                id="{id}-search"
                type="search"
                placeholder="Título, artista o letra"
                class="min-h-11 rounded-xl border border-line bg-surface px-3 text-sm"
                value={library.query}
                oninput={(event) => (library.query = event.currentTarget.value)}
              />
            </div>
            <button
              type="button"
              class="min-h-11 rounded-full bg-accent px-5 text-sm font-semibold text-on-accent hover:opacity-90"
              onclick={newSong}
            >
              Canción nueva
            </button>
          </div>

          {#if !library.loaded}
            <p class="text-sm text-muted" role="status">Cargando tus canciones…</p>
          {:else if library.songs.length === 0}
            <div class="flex flex-col items-start gap-3 rounded-xl border border-line p-4">
              <p class="text-sm">
                Todavía no hay canciones. Escribe o importa una, o empieza con unas de ejemplo (tres
                piezas clásicas de dominio público).
              </p>
              <button
                type="button"
                class="min-h-11 rounded-full border border-line bg-surface px-5 text-sm font-semibold hover:bg-surface-2"
                onclick={() => library.addExamples()}
              >
                Añadir canciones de ejemplo
              </button>
            </div>
          {:else}
            <p class="text-xs text-muted" role="status" data-testid="song-count">
              {library.filtered.length}
              {library.filtered.length === 1 ? 'canción' : 'canciones'}{library.query.trim() !== ''
                ? ` para «${library.query.trim()}»`
                : ''}. Se guardan solo en este dispositivo y funcionan sin conexión.
            </p>
            {#if library.missingExamples > 0}
              <button
                type="button"
                class="min-h-11 self-start rounded-full border border-line bg-surface px-5 text-sm font-semibold hover:bg-surface-2"
                data-testid="add-missing-examples"
                onclick={() => library.addExamples()}
              >
                Añadir {library.missingExamples}
                {library.missingExamples === 1
                  ? 'canción de ejemplo que falta'
                  : 'canciones de ejemplo que faltan'}
              </button>
            {/if}
            <ul class="flex flex-col gap-2">
              {#each library.filtered as song (song.id)}
                <li
                  class="flex flex-col gap-2 rounded-xl border border-line p-2 data-[open=true]:border-accent data-[open=true]:bg-accent-soft"
                  data-open={stage.songId === song.id}
                >
                  <div class="flex items-center gap-2">
                    <button
                      type="button"
                      class="flex min-h-11 min-w-0 flex-1 flex-col items-start rounded-lg px-2 text-left hover:bg-surface-2"
                      aria-label="Abrir {song.title}"
                      onclick={() => openSong(song)}
                    >
                      <span class="w-full truncate font-semibold">{song.title}</span>
                      <span class="w-full truncate text-xs text-muted">{detail(song)}</span>
                    </button>
                    <button
                      type="button"
                      class="min-h-11 rounded-full border border-line px-3 text-sm hover:bg-surface-2"
                      aria-label="Historial de {song.title}"
                      aria-expanded={historyId === song.id}
                      aria-controls="history-{song.id}"
                      onclick={() => (historyId = historyId === song.id ? null : song.id)}
                    >
                      Historial
                    </button>
                    <button
                      type="button"
                      class="min-h-11 rounded-full border border-line px-3 text-sm hover:bg-surface-2"
                      aria-label="Editar {song.title}"
                      onclick={() => edit(song)}
                    >
                      Editar
                    </button>
                    <button
                      type="button"
                      class="min-h-11 rounded-full border border-line px-3 text-sm hover:bg-surface-2"
                      aria-label="Borrar {song.title}"
                      onclick={() => remove(song)}
                    >
                      Borrar
                    </button>
                  </div>
                  {#if historyId === song.id}
                    <div id="history-{song.id}">
                      <SongHistory songId={song.id} title={song.title} />
                    </div>
                  {/if}
                </li>
              {:else}
                <li class="rounded-xl border border-line p-4 text-sm text-muted">
                  Ninguna canción coincide con la búsqueda.
                </li>
              {/each}
            </ul>
          {/if}
        </div>
      {:else}
        <SongEditor {editor} {onsaved} />
      {/if}
    </div>
  </div>
</dialog>
