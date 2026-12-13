<script lang="ts">
  import {
    AUTO_BAND_STYLE,
    BAND_STYLES,
    bandStyleById,
    isBandStyle,
    resolveBandStyle,
  } from '../../content/band-styles';
  import type { Song } from '../../core/song';
  import { settings } from '../../state/settings.svelte';
  import ToggleRow from './ToggleRow.svelte';

  /**
   * Banda fantasma, metrónomo y volumen por pista: lo comparten el Escenario y los Ajustes. Con la
   * canción abierta indica qué estilo suena y de dónde sale; sin ella (Ajustes) explica el automático.
   */
  let { song = null }: { song?: Song | null } = $props();

  const id = $props.id();

  const TRACKS = [
    { key: 'bass', label: 'Bajo' },
    { key: 'drums', label: 'Batería' },
    { key: 'pad', label: 'Pad' },
    { key: 'click', label: 'Metrónomo' },
  ] as const;

  const resolved = $derived(song ? resolveBandStyle(settings.bandStyleId, song) : null);
  const style = $derived(
    resolved?.style ??
      (isBandStyle(settings.bandStyleId) ? bandStyleById(settings.bandStyleId) : null),
  );
  const automatic = $derived(
    settings.bandStyleId === AUTO_BAND_STYLE || !isBandStyle(settings.bandStyleId),
  );
  const own = $derived(song && isBandStyle(song.style) ? bandStyleById(song.style) : null);
  const origin = $derived.by(() => {
    if (!resolved || !song) return '';
    if (resolved.origin === 'cancion') return 'Es el estilo que indica la propia canción.';
    if (resolved.origin === 'compas') {
      return `La canción no indica estilo: se elige por su compás (${song.time.numerator}/${song.time.denominator}).`;
    }
    return own && own.id !== resolved.style.id
      ? `Lo elegiste tú. La canción indica ${own.label}.`
      : 'Lo elegiste tú.';
  });
</script>

<div class="flex flex-col gap-4" data-testid="band-controls">
  <ToggleRow
    label="Banda fantasma"
    description="Bajo, batería y pad que siguen los acordes de la canción."
    checked={settings.stageBand}
    onchange={(value) => settings.setStageBand(value)}
  />

  <div class="flex flex-col gap-1">
    <label for="{id}-style" class="text-sm font-semibold">Estilo</label>
    <select
      id="{id}-style"
      class="min-h-11 rounded-xl border border-line bg-surface px-3 text-sm disabled:opacity-50"
      value={automatic ? AUTO_BAND_STYLE : settings.bandStyleId}
      disabled={!settings.stageBand}
      aria-describedby="{id}-style-help"
      onchange={(event) => settings.setBandStyle(event.currentTarget.value)}
    >
      <option value={AUTO_BAND_STYLE}>
        Automático{song
          ? ` (${resolveBandStyle(AUTO_BAND_STYLE, song).style.label})`
          : ': el de cada canción'}
      </option>
      {#each BAND_STYLES as option (option.id)}
        <option value={option.id}>
          {option.label}{own?.id === option.id ? ' (la de la canción)' : ''}
        </option>
      {/each}
    </select>
    <p id="{id}-style-help" class="text-xs text-muted" data-testid="style-help">
      {#if resolved}
        <strong>Suena {resolved.style.label}.</strong>
        {origin}
      {:else if automatic}
        Cada canción suena con el estilo que indica o, si no indica ninguno, con el de su compás.
      {/if}
      {#if style}{style.description}{/if}
    </p>
  </div>

  <ToggleRow
    label="Metrónomo"
    description="Un clic por pulso, con acento en el primero de cada compás."
    checked={settings.stageMetronome}
    onchange={(value) => settings.setStageMetronome(value)}
  />

  <div class="flex flex-col gap-1">
    <label for="{id}-countin" class="text-sm font-semibold">Cuenta previa</label>
    <select
      id="{id}-countin"
      class="min-h-11 rounded-xl border border-line bg-surface px-3 text-sm"
      value={String(settings.countInBars)}
      onchange={(event) => settings.setCountInBars(Number(event.currentTarget.value))}
    >
      <option value="0">Sin cuenta previa</option>
      <option value="1">1 compás</option>
      <option value="2">2 compases</option>
    </select>
  </div>

  <fieldset class="flex flex-col gap-2">
    <legend class="mb-1 text-sm font-semibold">Volumen por pista</legend>
    {#each TRACKS as track (track.key)}
      <div class="flex items-center gap-3">
        <label for="{id}-vol-{track.key}" class="w-24 shrink-0 text-sm">{track.label}</label>
        <input
          id="{id}-vol-{track.key}"
          type="range"
          min="0"
          max="100"
          step="5"
          value={settings.trackVolumes[track.key]}
          class="h-11 min-w-0 flex-1 cursor-pointer accent-accent"
          aria-valuetext={settings.trackVolumes[track.key] === 0
            ? 'silenciado'
            : `${settings.trackVolumes[track.key]} %`}
          oninput={(event) => settings.setTrackVolume(track.key, Number(event.currentTarget.value))}
        />
        <output class="w-12 shrink-0 text-right text-xs text-muted" for="{id}-vol-{track.key}">
          {settings.trackVolumes[track.key] === 0
            ? 'Mudo'
            : `${settings.trackVolumes[track.key]} %`}
        </output>
      </div>
    {/each}
  </fieldset>
</div>
