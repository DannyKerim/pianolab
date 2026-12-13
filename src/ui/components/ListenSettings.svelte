<script lang="ts">
  import { DEFAULT_PERSONALIZATION } from '../../core/listen';
  import { formatNote, midiOctave, sharpName } from '../../core/theory';
  import { DEFAULT_SETTINGS } from '../../data/settings-repo';
  import type { ProfilesState } from '../../state/profiles.svelte';
  import { settings } from '../../state/settings.svelte';
  import SegmentedControl from './SegmentedControl.svelte';
  import RangeRow from './RangeRow.svelte';
  import ToggleRow from './ToggleRow.svelte';

  let { profiles }: { profiles: ProfilesState } = $props();

  const id = $props.id();
  const active = $derived(profiles.active);

  const noteName = (midi: number) =>
    `${formatNote(sharpName(midi % 12), settings.notation)}${midiOctave(midi)}`;
  const sensitivityText = (value: number) =>
    value <= 0.2
      ? 'Exigente'
      : value >= 0.8
        ? 'Permisiva'
        : value === DEFAULT_PERSONALIZATION.sensitivity
          ? 'Media'
          : `${Math.round(value * 100)} %`;
  const ms = (value: number) => `${value > 0 ? '+' : ''}${value} ms`;

  const windowOptions: { value: string; label: string; hint: string }[] = [
    { value: '64', label: 'Normal', hint: 'Responde antes' },
    { value: '128', label: 'Graves', hint: 'Más precisa abajo' },
  ];

  const isDefault = $derived(
    active.sensitivity === DEFAULT_PERSONALIZATION.sensitivity &&
      active.lowMidi === DEFAULT_PERSONALIZATION.lowMidi &&
      active.highMidi === DEFAULT_PERSONALIZATION.highMidi &&
      active.latencyOffsetMs === DEFAULT_PERSONALIZATION.latencyOffsetMs &&
      active.windowMs === DEFAULT_PERSONALIZATION.windowMs &&
      settings.timingWindowMs === DEFAULT_SETTINGS.timingWindowMs &&
      settings.headphones === DEFAULT_SETTINGS.headphones,
  );

  async function resetAll() {
    await profiles.update({ ...DEFAULT_PERSONALIZATION });
    await settings.setTimingWindowMs(DEFAULT_SETTINGS.timingWindowMs);
    await settings.setHeadphones(DEFAULT_SETTINGS.headphones);
  }
</script>

<section aria-labelledby="{id}-title" class="flex flex-col gap-4" data-testid="listen-settings">
  <div>
    <h3 id="{id}-title" class="text-sm font-semibold">Escucha: personalización</h3>
    <p class="mt-0.5 text-xs text-muted">
      Se guarda en el perfil «{active.name}», salvo los auriculares y la ventana temporal, que valen
      para todos.
    </p>
  </div>

  <RangeRow
    label="Sensibilidad"
    description="Permisiva acepta antes un acorde que se parece; exigente pide más diferencia con los acordes parecidos."
    value={active.sensitivity}
    min={0}
    max={1}
    step={0.05}
    defaultValue={DEFAULT_PERSONALIZATION.sensitivity}
    format={sensitivityText}
    onchange={(value) => void profiles.update({ sensitivity: value })}
  />

  <RangeRow
    label="Ventana temporal"
    description="Cuánto antes del pulso se acepta un acorde adelantado en las progresiones."
    value={settings.timingWindowMs}
    min={50}
    max={300}
    step={10}
    defaultValue={DEFAULT_SETTINGS.timingWindowMs}
    format={(value) => `${value} ms`}
    onchange={(value) => void settings.setTimingWindowMs(value)}
  />

  <RangeRow
    label="Nota más grave que se analiza"
    description="Súbela para ignorar el bajo de la banda o el ruido grave de la sala."
    value={active.lowMidi}
    min={21}
    max={60}
    defaultValue={DEFAULT_PERSONALIZATION.lowMidi}
    format={noteName}
    onchange={(value) => void profiles.update({ lowMidi: value })}
  />

  <RangeRow
    label="Nota más aguda que se analiza"
    value={active.highMidi}
    min={72}
    max={108}
    defaultValue={DEFAULT_PERSONALIZATION.highMidi}
    format={noteName}
    onchange={(value) => void profiles.update({ highMidi: value })}
  />

  <RangeRow
    label="Compensación de latencia"
    description="Se suma a la latencia medida en la calibración ({active.latencyMs} ms). Súbela si la app te marca siempre tarde."
    value={active.latencyOffsetMs}
    min={-100}
    max={200}
    step={5}
    defaultValue={DEFAULT_PERSONALIZATION.latencyOffsetMs}
    format={ms}
    onchange={(value) => void profiles.update({ latencyOffsetMs: value })}
  />

  <SegmentedControl
    legend="Ventana de análisis"
    name="{id}-ventana"
    options={windowOptions}
    value={String(active.windowMs)}
    onchange={(value) => void profiles.update({ windowMs: Number(value) })}
  />

  <ToggleRow
    label="Uso auriculares"
    description="Apagado, la app baja su propio sonido (no el metrónomo) al empezar cada acorde y resta del análisis todo lo que suena por el altavoz, metrónomo incluido."
    checked={settings.headphones}
    onchange={(value) => void settings.setHeadphones(value)}
  />

  <button
    type="button"
    class="min-h-11 self-start rounded-full border border-line bg-surface px-5 text-sm font-semibold hover:bg-surface-2 disabled:opacity-50"
    disabled={isDefault}
    onclick={resetAll}
  >
    Restablecer personalización
  </button>
</section>
