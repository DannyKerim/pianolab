<script lang="ts">
  import { BACKUP_TABLES } from '../../core/backup/format';
  import {
    backup as defaultBackup,
    TABLE_LABELS,
    type BackupState,
  } from '../../state/backup.svelte';
  import { downloadJson } from '../download';
  import SegmentedControl from './SegmentedControl.svelte';
  import ToggleRow from './ToggleRow.svelte';

  let {
    backup = defaultBackup,
    reload = () => location.reload(),
  }: { backup?: BackupState; reload?: () => void } = $props();

  const id = $props.id();
  let input: HTMLInputElement | undefined = $state();

  async function exportAll() {
    try {
      downloadJson(await backup.buildExport(), 'pianolab-copia');
      backup.exported = 'Copia descargada. Guárdala en un lugar seguro: no está cifrada.';
    } catch {
      // El error ya está en `backup.error`.
    }
  }

  async function onfile(event: Event & { currentTarget: HTMLInputElement }) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = '';
    if (file) await backup.load(file);
  }

  async function apply() {
    if (
      backup.mode === 'replace' &&
      !confirm(
        'Reemplazar borra todos los datos de este dispositivo y deja los de la copia. ¿Continuar?',
      )
    ) {
      return;
    }
    await backup.apply();
  }

  function dateText(time: number): string {
    return time > 0 ? new Date(time).toLocaleString('es') : 'fecha desconocida';
  }

  /** Recuentos de la copia, solo de las tablas con algo dentro. */
  const contents = $derived(
    backup.pending
      ? BACKUP_TABLES.filter((table) => backup.pending!.tables[table].length > 0).map(
          (table) => `${backup.pending!.tables[table].length} ${TABLE_LABELS[table]}`,
        )
      : [],
  );

  const resultLines = $derived(
    backup.report
      ? BACKUP_TABLES.map((table) => ({ table, ...backup.report!.tables[table] })).filter(
          (row) => row.added + row.updated + row.skipped > 0,
        )
      : [],
  );
</script>

<section aria-labelledby="{id}-titulo" class="flex flex-col gap-4" data-testid="backup-settings">
  <div>
    <h3 id="{id}-titulo" class="text-sm font-semibold">Exportar e importar</h3>
    <p class="mt-0.5 text-xs text-muted">
      Un único archivo con tus ajustes, canciones, historial, dominio de acordes y perfiles de
      calibración. Sirve para pasar tus datos a otro dispositivo o recuperarlos. El archivo no está
      cifrado.
    </p>
  </div>

  <ToggleRow
    label="Incluir grabaciones"
    description="Sesiones MIDI y tomas de audio. Pueden hacer el archivo mucho más grande."
    checked={backup.includeRecordings}
    onchange={(value) => (backup.includeRecordings = value)}
  />

  <div class="flex flex-wrap gap-2">
    <button
      type="button"
      class="min-h-11 rounded-full bg-accent px-5 text-sm font-semibold text-on-accent hover:opacity-90 disabled:opacity-50"
      disabled={backup.busy}
      data-testid="backup-export"
      onclick={exportAll}
    >
      Descargar copia
    </button>
    <button
      type="button"
      class="min-h-11 rounded-full border border-line bg-surface px-5 text-sm font-semibold hover:bg-surface-2 disabled:opacity-50"
      disabled={backup.busy}
      onclick={() => input?.click()}
    >
      Importar copia…
    </button>
    <input
      bind:this={input}
      type="file"
      accept="application/json,.json"
      class="sr-only"
      tabindex="-1"
      aria-label="Archivo de copia de seguridad"
      data-testid="backup-file"
      onchange={onfile}
    />
  </div>

  {#if backup.exported}
    <p class="text-xs" role="status">{backup.exported}</p>
  {/if}

  {#if backup.error}
    <p
      class="rounded-xl border border-line bg-surface-2 p-3 text-sm"
      role="alert"
      data-testid="backup-error"
    >
      <span aria-hidden="true">✕</span>
      {backup.error}
    </p>
  {/if}

  {#if backup.pending}
    <div class="flex flex-col gap-3 rounded-xl border border-line p-3" data-testid="backup-pending">
      <p class="text-sm">
        <strong>{backup.pendingName}</strong>: copia de PianoLab
        {backup.pending.appVersion ? `v${backup.pending.appVersion}` : ''} del
        {dateText(backup.pending.exportedAt)}.
      </p>
      <p class="text-xs text-muted">
        Contiene {contents.length > 0 ? contents.join(', ') : 'ningún dato'}.
      </p>
      <SegmentedControl
        legend="Cómo importar"
        name="importar-modo"
        options={[
          { value: 'merge', label: 'Fusionar', hint: 'añade lo que falta' },
          { value: 'replace', label: 'Reemplazar', hint: 'borra lo actual' },
        ]}
        value={backup.mode}
        onchange={(value) => (backup.mode = value)}
      />
      <p class="text-xs text-muted">
        {#if backup.mode === 'merge'}
          Se conserva lo de este dispositivo y se añade lo que falta. Si una canción está en los
          dos, gana la más reciente. Tus ajustes no cambian.
        {:else}
          Este dispositivo queda igual que el de la copia, ajustes incluidos. Lo que había se borra.
        {/if}
      </p>
      <div class="flex flex-wrap gap-2">
        <button
          type="button"
          class="min-h-11 rounded-full bg-accent px-5 text-sm font-semibold text-on-accent hover:opacity-90 disabled:opacity-50"
          disabled={backup.busy}
          data-testid="backup-apply"
          onclick={apply}
        >
          Importar
        </button>
        <button
          type="button"
          class="min-h-11 rounded-full border border-line bg-surface px-5 text-sm font-semibold hover:bg-surface-2"
          onclick={() => backup.cancel()}
        >
          Cancelar
        </button>
      </div>
    </div>
  {/if}

  {#if backup.report}
    <div
      class="flex flex-col gap-2 rounded-xl border border-line p-3"
      role="status"
      data-testid="backup-report"
    >
      <p class="text-sm font-semibold">
        <span aria-hidden="true">✓</span>
        {backup.report.mode === 'replace' ? 'Copia restaurada' : 'Copia fusionada'}
        ({backup.changes}
        {backup.changes === 1 ? 'registro nuevo o cambiado' : 'registros nuevos o cambiados'}).
      </p>
      {#if resultLines.length > 0}
        <ul class="text-xs text-muted">
          {#each resultLines as row (row.table)}
            <li>
              {TABLE_LABELS[row.table]}: {row.added} añadidos, {row.updated} actualizados,
              {row.skipped} omitidos
            </li>
          {/each}
        </ul>
      {/if}
      <button
        type="button"
        class="min-h-11 self-start rounded-full border border-line bg-surface px-5 text-sm font-semibold hover:bg-surface-2"
        data-testid="backup-reload"
        onclick={reload}
      >
        Recargar la app para aplicar los cambios
      </button>
    </div>
  {/if}
</section>
