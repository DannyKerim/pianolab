<script lang="ts">
  import { CALIBRATION_STEPS, type CalibrationStep } from '../../core/listen';
  import { chordSymbol } from '../../core/theory';
  import {
    GUIDED_CHORDS,
    LATENCY_CLICKS,
    MIDI_TIMBRE_MS,
    type CalibrationWizard,
  } from '../../state/calibration.svelte';
  import { settings } from '../../state/settings.svelte';

  let { wizard }: { wizard: CalibrationWizard } = $props();

  const id = $props.id();

  const TITLES: Record<CalibrationStep, string> = {
    device: 'Dispositivo',
    silence: 'Silencio',
    level: 'Nivel',
    tuning: 'Afinación',
    timbre: 'Timbre',
    latency: 'Latencia',
  };

  const guidedChord = $derived(GUIDED_CHORDS[Math.min(wizard.guided, GUIDED_CHORDS.length - 1)]);

  const instructions = $derived.by(() => {
    switch (wizard.step) {
      case 'device':
        return 'Elige el micrófono que vas a usar al practicar y comprueba que el navegador lo abre sin filtros de voz.';
      case 'silence':
        return 'Quédate en silencio tres segundos para medir el ruido de la sala.';
      case 'level':
        return 'Toca un acorde fuerte, como lo más fuerte que tocarías en una canción.';
      case 'tuning':
        return 'Toca el La central del piano (La4) y mantenlo pulsado.';
      case 'timbre':
        return wizard.phase === 'measuring' && wizard.midiTimbre
          ? `Toca acordes, los que quieras, durante ${MIDI_TIMBRE_MS / 1000} segundos: el teclado MIDI dice qué notas son.`
          : `Toca cuatro acordes cuando se te pidan: ${GUIDED_CHORDS.map((item) => chordSymbol(item.chord, settings.notation)).join(', ')}. Con un teclado MIDI conectado, este paso es automático.`;
      case 'latency':
        return `Sonarán ${LATENCY_CLICKS} clics. Toca un acorde justo en cada clic. Si usas auriculares, el micrófono solo oirá tu piano.`;
    }
  });

  const measureLabel = $derived.by(() => {
    if (wizard.phase === 'failed' || wizard.phase === 'done') return 'Repetir';
    switch (wizard.step) {
      case 'device':
        return 'Comprobar';
      case 'silence':
        return 'Medir silencio';
      case 'latency':
        return 'Empezar clics';
      default:
        return 'Escuchar';
    }
  });
</script>

<section
  aria-labelledby="{id}-title"
  class="flex flex-col gap-3 rounded-2xl border border-line bg-surface-2 p-4"
  data-testid="calibration-wizard"
>
  <div class="flex items-baseline justify-between gap-2">
    <h4 id="{id}-title" class="text-sm font-semibold">
      Paso {wizard.index + 1} de {CALIBRATION_STEPS.length}: {TITLES[wizard.step]}
    </h4>
    <button
      type="button"
      class="text-xs text-muted underline hover:text-fg"
      onclick={() => wizard.cancel()}
    >
      Cancelar
    </button>
  </div>

  <ol class="flex gap-1" aria-hidden="true">
    {#each CALIBRATION_STEPS as step, index (step)}
      <li
        class="h-1.5 flex-1 rounded-full {wizard.completed.includes(step)
          ? 'bg-ok'
          : index === wizard.index
            ? 'bg-accent'
            : 'bg-line'}"
      ></li>
    {/each}
  </ol>

  <p class="text-sm" data-testid="calibration-instructions">{instructions}</p>

  {#if wizard.step === 'device'}
    <label for="{id}-device" class="text-xs font-semibold">Micrófono</label>
    <select
      id="{id}-device"
      class="min-h-11 rounded-xl border border-line bg-surface px-3 text-sm"
      value={wizard.deviceId ?? ''}
      onchange={(event) => void wizard.chooseDevice(event.currentTarget.value || null)}
    >
      <option value="">El del sistema</option>
      {#each wizard.devices as device (device.id)}
        <option value={device.id}>{device.label}</option>
      {/each}
    </select>
  {/if}

  {#if wizard.step === 'timbre' && wizard.phase === 'measuring' && !wizard.midiTimbre && guidedChord}
    <p class="text-2xl font-bold" data-testid="calibration-chord">
      {chordSymbol(guidedChord.chord, settings.notation)}
      <span class="text-sm font-normal text-muted">{guidedChord.zone}</span>
    </p>
  {/if}

  {#if wizard.phase === 'measuring'}
    <div
      class="h-2 overflow-hidden rounded-full bg-line"
      role="progressbar"
      aria-label="Progreso del paso"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(wizard.progress * 100)}
    >
      <div class="h-full bg-accent" style:width="{Math.round(wizard.progress * 100)}%"></div>
    </div>
  {/if}

  {#if wizard.message}
    <p
      class="text-sm {wizard.phase === 'failed' ? 'text-error' : 'text-ok'}"
      role="status"
      data-testid="calibration-message"
    >
      {wizard.phase === 'failed' ? '✗' : '✓'}
      {wizard.message}
    </p>
  {/if}

  <div class="flex flex-wrap gap-2">
    <button
      type="button"
      class="min-h-11 rounded-full bg-accent px-5 text-sm font-semibold text-on-accent disabled:opacity-50"
      disabled={wizard.phase === 'measuring'}
      onclick={() => void wizard.measure()}
    >
      {measureLabel}
    </button>
    <button
      type="button"
      class="min-h-11 rounded-full border border-line bg-surface px-5 text-sm font-semibold hover:bg-surface-2 disabled:opacity-50"
      disabled={wizard.phase === 'measuring'}
      onclick={() => void wizard.next()}
    >
      {wizard.last ? 'Guardar perfil' : wizard.phase === 'done' ? 'Siguiente' : 'Omitir este paso'}
    </button>
    {#if wizard.index > 0}
      <button
        type="button"
        class="min-h-11 rounded-full px-4 text-sm text-muted hover:text-fg"
        disabled={wizard.phase === 'measuring'}
        onclick={() => wizard.back()}
      >
        Atrás
      </button>
    {/if}
  </div>
</section>
