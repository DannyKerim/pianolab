<script lang="ts">
  import { analyzeSong, resolveKey } from '../../core/song';
  import { keyName } from '../../core/theory';
  import type { SongEditor as SongEditorState } from '../../state/song-editor.svelte';
  import type { StoredSong } from '../../data/songs-repo';
  import { settings } from '../../state/settings.svelte';
  import ChordRail from './ChordRail.svelte';

  let {
    editor,
    onsaved,
  }: {
    editor: SongEditorState;
    onsaved: (song: StoredSong) => void;
  } = $props();

  const id = $props.id();
  let area = $state<HTMLTextAreaElement>();
  let gutter = $state<HTMLElement>();
  let picker = $state<HTMLInputElement>();

  const song = $derived(editor.preview.song);
  const resolved = $derived(resolveKey(song));
  const analysis = $derived(
    resolved ? analyzeSong(song, resolved.key) : song.events.map(() => null),
  );
  const lineCount = $derived(editor.text.split(/\r\n|\r|\n/).length);
  const lineNumbers = $derived(Array.from({ length: lineCount }, (_, index) => index + 1));

  function marker(line: number): string {
    const found = editor.byLine.get(line);
    if (!found) return '';
    return found.some((error) => error.severity === 'error') ? '✕' : '!';
  }

  function goTo(line: number) {
    if (!area) return;
    const lines = editor.text.split(/\r\n|\r|\n/);
    let start = 0;
    for (let index = 0; index < line - 1; index++) start += (lines[index]?.length ?? 0) + 1;
    area.focus();
    area.setSelectionRange(start, start + (lines[line - 1]?.length ?? 0));
    // Lleva la línea a la vista dentro del cuadro de texto.
    const lineHeight = 24;
    area.scrollTop = Math.max(0, (line - 3) * lineHeight);
    syncScroll();
  }

  function syncScroll() {
    if (area && gutter) gutter.scrollTop = area.scrollTop;
  }

  async function onpick(event: Event & { currentTarget: HTMLInputElement }) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = '';
    if (file) await editor.importFile(file);
  }

  async function save() {
    const saved = await editor.save();
    if (saved) onsaved(saved);
  }

  function discard() {
    if (!editor.dirty || confirm('¿Descartar los cambios y volver al texto guardado?')) {
      editor.discard();
    }
  }
</script>

<div class="flex flex-col gap-4" data-testid="song-editor">
  <div class="flex flex-wrap items-center gap-2">
    <button
      type="button"
      class="min-h-11 rounded-full border border-line bg-surface px-4 text-sm font-semibold hover:bg-surface-2"
      onclick={() => picker?.click()}
    >
      Importar archivo…
    </button>
    <input
      bind:this={picker}
      type="file"
      accept=".cho,.chopro,.chordpro,.crd,.txt,text/plain"
      class="sr-only"
      tabindex="-1"
      aria-label="Elegir archivo de cifrado"
      data-testid="song-file"
      onchange={onpick}
    />
    <button
      type="button"
      class="min-h-11 rounded-full border border-line bg-surface px-4 text-sm font-semibold hover:bg-surface-2"
      onclick={() => {
        if (!editor.dirty || confirm('Hay cambios sin guardar. ¿Empezar una canción nueva?')) {
          editor.open(null);
        }
      }}
    >
      Canción nueva
    </button>
    {#if editor.restored}
      <span class="text-xs text-muted" role="status">Borrador recuperado de la última vez.</span>
    {/if}
  </div>

  <div class="flex flex-col gap-1">
    <label for="{id}-text" class="text-sm font-semibold">Texto de la canción</label>
    <p id="{id}-help" class="text-xs text-muted">
      ChordPro (<code>[C]letra</code>, <code>{'{title: …}'}</code>), rejilla de compases (<code
        >| C | Am |</code
      >) o acordes sobre la letra. Pega aquí el cifrado o escríbelo. Para que cada mano toque algo
      distinto añade <code>{'{start_of_right}'}</code> y <code>{'{start_of_left}'}</code> con sus
      compases; dentro, <code>Am@arp</code> arpegia el acorde (también <code>@arpd</code>,
      <code>@alb</code>,
      <code>@bajo</code> y <code>@rep</code>) y <code>mi5</code> es una nota suelta.
    </p>
    <div class="flex overflow-hidden rounded-xl border border-line bg-surface font-mono text-sm">
      <div
        bind:this={gutter}
        aria-hidden="true"
        class="h-72 shrink-0 overflow-hidden border-r border-line bg-surface-2 py-2 pr-2 pl-3 text-right text-xs leading-6 text-muted select-none"
        data-testid="song-gutter"
      >
        {#each lineNumbers as number (number)}
          <div
            class="h-6 data-[error=true]:font-bold data-[error=true]:text-error data-[warning=true]:font-bold data-[warning=true]:text-partial"
            data-error={marker(number) === '✕'}
            data-warning={marker(number) === '!'}
          >
            {marker(number)}{number}
          </div>
        {/each}
      </div>
      <textarea
        bind:this={area}
        id="{id}-text"
        class="h-72 min-w-0 flex-1 resize-y bg-transparent px-3 py-2 leading-6 outline-none focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent"
        wrap="off"
        spellcheck="false"
        autocomplete="off"
        autocapitalize="off"
        aria-describedby="{id}-help {id}-status"
        value={editor.text}
        oninput={(event) => editor.setText(event.currentTarget.value)}
        onscroll={syncScroll}></textarea>
    </div>
  </div>

  <section
    aria-labelledby="{id}-preview"
    class="flex flex-col gap-3 rounded-xl border border-line p-3"
    data-testid="song-preview"
  >
    <h3 id="{id}-preview" class="text-sm font-semibold">Vista previa</h3>
    <p id="{id}-status" class="text-sm" role="status" data-testid="song-status">
      {#if editor.pending}
        <span class="text-muted">Leyendo…</span>
      {:else if song.events.length === 0}
        <span class="text-muted">Todavía no hay acordes.</span>
      {:else}
        <strong>{song.title}</strong>
        {song.artist ? `· ${song.artist}` : ''}
        · {resolved ? keyName(resolved.key, settings.notation) : 'sin tonalidad'}{resolved?.detected
          ? ' (detectada)'
          : ''}
        · {song.tempo} BPM · {song.time.numerator}/{song.time.denominator}
        · {song.bars.length}
        {song.bars.length === 1 ? 'compás' : 'compases'}
        · {song.sections.length}
        {song.sections.length === 1 ? 'sección' : 'secciones'}
      {/if}
    </p>

    {#if song.events.length > 0}
      <ChordRail
        {song}
        {analysis}
        notation={settings.notation}
        altNotation={settings.altNotation}
        maxBars={24}
        label="Vista previa de los acordes"
      />
    {/if}

    {#if editor.preview.errors.length > 0}
      <div class="flex flex-col gap-1">
        <h4 class="text-sm font-semibold" data-testid="song-error-count">
          {editor.errorCount}
          {editor.errorCount === 1 ? 'error' : 'errores'} y {editor.warningCount}
          {editor.warningCount === 1 ? 'aviso' : 'avisos'}
        </h4>
        <ul class="flex flex-col gap-1 text-sm" data-testid="song-errors">
          {#each editor.preview.errors as error, index (index)}
            <li class="flex items-baseline gap-2">
              <button
                type="button"
                class="min-h-8 shrink-0 rounded-lg bg-surface-2 px-2 font-mono text-xs font-semibold hover:bg-accent-soft"
                aria-label="Ir a la línea {error.line}"
                onclick={() => goTo(error.line)}
              >
                Línea {error.line}
              </button>
              <span class={error.severity === 'error' ? 'text-error' : 'text-partial'}>
                <span aria-hidden="true">{error.severity === 'error' ? '✕' : '!'}</span>
                <span class="sr-only">{error.severity === 'error' ? 'Error:' : 'Aviso:'}</span>
                {error.message}
              </span>
            </li>
          {/each}
        </ul>
      </div>
    {/if}
  </section>

  {#if editor.message}
    <p class="text-sm text-muted" role="status" data-testid="song-message">{editor.message}</p>
  {/if}

  <div class="flex flex-wrap gap-2">
    <button
      type="button"
      class="min-h-11 rounded-full bg-accent px-6 font-semibold text-on-accent hover:opacity-90 disabled:opacity-50"
      disabled={!editor.canSave}
      onclick={save}
    >
      {editor.editingId ? 'Guardar cambios' : 'Guardar en la biblioteca'}
    </button>
    <button
      type="button"
      class="min-h-11 rounded-full border border-line bg-surface px-5 font-semibold hover:bg-surface-2 disabled:opacity-50"
      disabled={!editor.dirty}
      onclick={discard}
    >
      Descartar cambios
    </button>
  </div>
</div>
