<script lang="ts">
  import { buildKey, keyName } from '../../core/theory';
  import { mic } from '../../state/mic.svelte';
  import { midi } from '../../state/midi.svelte';
  import { settings } from '../../state/settings.svelte';
  import {
    DEFAULT_WINDOW_MS,
    MAX_WINDOW_MS,
    MIN_WINDOW_MS,
    type Advance,
    type Harmony,
    type ModePreset,
    type PracticePart,
    type RampMode,
    PASS_START_PERCENTS,
    PASS_STEPS,
    PASS_THRESHOLDS,
  } from '../../core/practice';
  import {
    MAX_STAGE_BPM,
    MIN_STAGE_BPM,
    RAMP_PERCENTS,
    type LoopMode,
    type StageState,
  } from '../../state/stage.svelte';
  import BandControls from './BandControls.svelte';
  import HandOctavePicker from './HandOctavePicker.svelte';
  import ListeningIndicator from './ListeningIndicator.svelte';
  import MicPanel from './MicPanel.svelte';
  import MidiPanel from './MidiPanel.svelte';
  import RangeRow from './RangeRow.svelte';
  import SegmentedControl from './SegmentedControl.svelte';
  import ToggleRow from './ToggleRow.svelte';

  let {
    stage,
    onsaveversion,
  }: {
    stage: StageState;
    /** Guarda la vista transportada como canción nueva de la biblioteca. */
    onsaveversion: () => void;
  } = $props();

  const id = $props.id();
  const notation = $derived(settings.notation);
  const mode = $derived(stage.baseKey?.key.mode ?? 'major');
  const baseTonic = $derived(stage.baseKey?.key.tonicPitchClass ?? 0);
  const currentTonic = $derived(stage.resolved?.key.tonicPitchClass ?? 0);
  const tonics = $derived(
    Array.from({ length: 12 }, (_, pitchClass) => ({
      pitchClass,
      label: keyName(buildKey(pitchClass, mode), notation),
    })),
  );
  const loopOptions: { value: LoopMode; label: string }[] = [
    { value: 'off', label: 'Sin bucle' },
    { value: 'section', label: 'Sección' },
    { value: 'bars', label: 'Compases' },
  ];
  const barCount = $derived(stage.song.bars.length);

  const locked = $derived(stage.running);
  const lockedTitle = 'Detén la canción para cambiarlo';
  const presetOptions = $derived<{ value: ModePreset; label: string; disabled: boolean }[]>(
    (
      [
        { value: 'strict', label: 'Estricto' },
        { value: 'fluid', label: 'Fluido' },
        { value: 'custom', label: 'A medida' },
      ] as const
    ).map((option) => ({ ...option, disabled: locked })),
  );
  const advanceOptions = $derived<{ value: Advance; label: string; disabled: boolean }[]>(
    (
      [
        { value: 'wait', label: 'La canción espera' },
        { value: 'follow', label: 'Sigue el tempo' },
      ] as const
    ).map((option) => ({ ...option, disabled: locked })),
  );
  const harmonyOptions = $derived<{ value: Harmony; label: string; disabled: boolean }[]>(
    (
      [
        { value: 'exact', label: 'Exactas' },
        { value: 'loose', label: 'Flexibles' },
      ] as const
    ).map((option) => ({ ...option, disabled: locked })),
  );
  const partOptions = $derived<{ value: PracticePart; label: string; disabled: boolean }[]>(
    (
      [
        { value: 'both', label: 'Ambas manos' },
        { value: 'chord', label: 'Solo acorde' },
        { value: 'bass', label: 'Solo bajo' },
      ] as const
    ).map((option) => ({ ...option, disabled: locked })),
  );
  const rampOptions = $derived<{ value: RampMode; label: string; disabled: boolean }[]>(
    (
      [
        { value: 'off', label: 'Sin rampa' },
        { value: 'continuous', label: 'Continua' },
        { value: 'passes', label: 'Por pasadas' },
      ] as const
    ).map((option) => ({ ...option, disabled: locked })),
  );
  const PART_HELP: Record<PracticePart, string> = {
    both: 'Se valida el acorde completo, con el bajo si la canción lo escribe (C/E).',
    chord: 'Solo se valida el acorde de la mano derecha; el bajo escrito no se exige.',
    bass: 'Solo se valida la nota más grave: la raíz o, en un acorde con barra (C/E), el bajo escrito.',
  };

  const modeHelp = $derived.by(() => {
    const { advance, harmony, windowMs } = stage.mode;
    const time =
      advance === 'wait'
        ? 'La canción espera en cada acorde hasta que lo tocas bien; la banda lo repite mientras tanto. Se mide cuánto tardas.'
        : `La canción sigue al tempo pase lo que pase. Un acorde vale entero si llega a ±${windowMs} ms de su pulso; fuera de ese margen cuenta como parcial.`;
    const notes =
      harmony === 'exact'
        ? 'Notas exactas: todas las del acorde, sin repetir ninguna, y el bajo si la canción lo indica.'
        : 'Notas flexibles: cualquier inversión, octava o duplicación; con dos de tres notas es parcial.';
    return `${time} ${notes}`;
  });

  const details =
    'rounded-xl border border-line [&>summary]:flex [&>summary]:min-h-11 [&>summary]:cursor-pointer [&>summary]:items-center [&>summary]:justify-between [&>summary]:px-3 [&>summary]:text-sm [&>summary]:font-semibold';
</script>

<div class="flex flex-col gap-4" data-testid="stage-controls">
  <details class={details} open data-testid="practice-controls">
    <summary>Práctica</summary>
    <div class="flex flex-col gap-3 p-3 pt-0">
      <SegmentedControl
        legend="Modo de validación"
        name="modo-practica"
        options={presetOptions}
        value={stage.mode.preset}
        onchange={(value) => stage.setMode(value)}
      />
      {#if stage.mode.preset === 'custom'}
        <SegmentedControl
          legend="Avance"
          name="avance"
          options={advanceOptions}
          value={stage.mode.advance}
          onchange={(value) => stage.setMode('custom', { advance: value })}
        />
        <SegmentedControl
          legend="Notas"
          name="notas"
          options={harmonyOptions}
          value={stage.mode.harmony}
          onchange={(value) => stage.setMode('custom', { harmony: value })}
        />
      {/if}
      {#if stage.mode.advance === 'follow' && !locked}
        <RangeRow
          label="Ventana de aceptación"
          value={stage.mode.windowMs}
          min={MIN_WINDOW_MS}
          max={MAX_WINDOW_MS}
          step={10}
          defaultValue={DEFAULT_WINDOW_MS}
          format={(value) => `±${value} ms`}
          onchange={(value) => stage.setWindow(value)}
        />
      {/if}
      <p class="text-xs text-muted" data-testid="mode-help">{modeHelp}</p>
      {#if locked}
        <p class="text-xs text-muted">{lockedTitle}.</p>
      {/if}
    </div>
  </details>

  <div class="flex flex-col gap-1">
    <label for="{id}-tempo" class="flex justify-between text-sm font-semibold">
      Tempo
      <span class="font-normal text-muted" data-testid="stage-tempo">{stage.tempo} BPM</span>
    </label>
    <input
      id="{id}-tempo"
      type="range"
      min={MIN_STAGE_BPM}
      max={MAX_STAGE_BPM}
      step="1"
      value={stage.tempo}
      class="h-11 w-full cursor-pointer accent-accent"
      oninput={(event) => stage.setTempo(Number(event.currentTarget.value))}
    />
    <p class="text-xs text-muted">
      {#if stage.base.tempo !== stage.tempo}
        La canción está escrita a {stage.base.tempo} BPM.
        <button type="button" class="underline" onclick={() => stage.setTempo(stage.base.tempo)}>
          Volver a ese tempo
        </button>
      {:else}
        El tempo de la canción.
      {/if}
    </p>
  </div>

  <details class={details} open>
    <summary>Transponer</summary>
    <div class="flex flex-col gap-3 p-3 pt-0">
      <div class="flex items-center gap-2">
        <button
          type="button"
          class="min-h-11 min-w-11 rounded-full border border-line bg-surface hover:bg-surface-2"
          aria-label="Bajar la tonalidad un semitono"
          onclick={() => stage.setSemitones(stage.semitones - 1)}
        >
          <span aria-hidden="true">−1</span>
        </button>
        <label for="{id}-key" class="sr-only">Tonalidad</label>
        <select
          id="{id}-key"
          class="min-h-11 min-w-0 flex-1 rounded-xl border border-line bg-surface px-3 text-sm"
          value={String(currentTonic)}
          onchange={(event) => stage.setSemitones(Number(event.currentTarget.value) - baseTonic)}
        >
          {#each tonics as option (option.pitchClass)}
            <option value={String(option.pitchClass)}>{option.label}</option>
          {/each}
        </select>
        <button
          type="button"
          class="min-h-11 min-w-11 rounded-full border border-line bg-surface hover:bg-surface-2"
          aria-label="Subir la tonalidad un semitono"
          onclick={() => stage.setSemitones(stage.semitones + 1)}
        >
          <span aria-hidden="true">+1</span>
        </button>
      </div>
      <p class="text-xs text-muted" data-testid="transpose-note" role="status">
        {#if stage.semitones === 0}
          Tonalidad original{stage.baseKey?.detected ? ' (detectada)' : ''}.
        {:else}
          {stage.semitones > 0 ? '+' : ''}{stage.semitones} semitonos respecto a la original.
        {/if}
      </p>
      {#if stage.semitones !== 0}
        <div class="flex flex-wrap gap-2">
          <button
            type="button"
            class="min-h-11 rounded-full bg-accent px-4 text-sm font-semibold text-on-accent hover:opacity-90"
            onclick={onsaveversion}
          >
            Guardar esta versión
          </button>
          <button
            type="button"
            class="min-h-11 rounded-full border border-line bg-surface px-4 text-sm font-semibold hover:bg-surface-2"
            onclick={() => stage.setSemitones(0)}
          >
            Volver a la original
          </button>
        </div>
      {/if}
    </div>
  </details>

  <details class={details}>
    <summary>Manos</summary>
    <div class="flex flex-col gap-3 p-3 pt-0">
      <SegmentedControl
        legend="Qué se valida"
        name="parte"
        options={partOptions}
        value={stage.part}
        onchange={(value) => stage.setPart(value)}
      />
      <p class="text-xs text-muted" data-testid="part-help">{PART_HELP[stage.part]}</p>
      {#if stage.part === 'both'}
        <ToggleRow
          label="Tocar a dos manos"
          description="Cada mano toca el acorde en su octava y tiene su veredicto y su color."
          checked={stage.twoHands}
          onchange={(value) => stage.setTwoHands(value)}
        />
      {/if}
      {#if stage.twoHands}
        <HandOctavePicker
          octaves={stage.handOctaves}
          notation={settings.notation}
          name="octavas-escenario"
          onchange={(hand, octave) => stage.setHandOctave(hand, octave)}
        />
        <p class="text-xs text-muted" data-testid="two-hands-note">
          {#if mic.listening && !midi.active}
            El micrófono no distingue qué mano toca cada nota: con dos manos usa un teclado MIDI, el
            del ordenador o la pantalla.
          {:else}
            Con el teclado del ordenador, <kbd class="font-mono">Mayús</kbd> toca con la izquierda.
          {/if}
        </p>
      {/if}
    </div>
  </details>

  <details class={details}>
    <summary>Bucle A-B</summary>
    <div class="flex flex-col gap-3 p-3 pt-0">
      <SegmentedControl
        legend="Repetir"
        name="bucle"
        options={loopOptions}
        value={stage.loopMode}
        onchange={(value) => stage.setLoopMode(value)}
      />
      {#if stage.loopMode === 'section'}
        <div class="flex flex-col gap-1">
          <label for="{id}-section" class="text-sm font-semibold">Sección</label>
          <select
            id="{id}-section"
            class="min-h-11 rounded-xl border border-line bg-surface px-3 text-sm"
            value={String(stage.loopSection)}
            onchange={(event) => stage.setLoopSection(Number(event.currentTarget.value))}
          >
            {#each stage.song.sections as section, index (index)}
              <option value={String(index)}>
                {section.name} ({section.barCount}
                {section.barCount === 1 ? 'compás' : 'compases'})
              </option>
            {/each}
          </select>
        </div>
      {:else if stage.loopMode === 'bars'}
        <div class="grid grid-cols-2 gap-3">
          <div class="flex flex-col gap-1">
            <label for="{id}-from" class="text-sm font-semibold">Desde el compás (A)</label>
            <input
              id="{id}-from"
              type="number"
              inputmode="numeric"
              min="1"
              max={barCount}
              value={stage.loopFromBar + 1}
              class="min-h-11 rounded-xl border border-line bg-surface px-3 text-sm"
              onchange={(event) => {
                stage.setLoopBars(Number(event.currentTarget.value) - 1, stage.loopToBar);
                event.currentTarget.value = String(stage.loopFromBar + 1);
              }}
            />
          </div>
          <div class="flex flex-col gap-1">
            <label for="{id}-to" class="text-sm font-semibold">Hasta el compás (B)</label>
            <input
              id="{id}-to"
              type="number"
              inputmode="numeric"
              min="1"
              max={barCount}
              value={stage.loopToBar + 1}
              class="min-h-11 rounded-xl border border-line bg-surface px-3 text-sm"
              onchange={(event) => {
                stage.setLoopBars(stage.loopFromBar, Number(event.currentTarget.value) - 1);
                event.currentTarget.value = String(stage.loopToBar + 1);
              }}
            />
          </div>
        </div>
      {/if}
      <p class="text-xs text-muted" data-testid="loop-note">
        {#if stage.loop}
          Se repiten los compases {Math.floor(stage.loop.from / stage.song.beatsPerBar) + 1} a
          {Math.ceil(stage.loop.to / stage.song.beatsPerBar)} sin hueco en la vuelta.
        {:else}
          Sin bucle: la canción suena una vez
          {stage.startBar > 0 ? ` desde el compás ${stage.startBar + 1}` : ''}.
        {/if}
      </p>
    </div>
  </details>

  <details class={details}>
    <summary>Rampa de tempo</summary>
    <div class="flex flex-col gap-3 p-3 pt-0">
      <SegmentedControl
        legend="Rampa"
        name="rampa"
        options={rampOptions}
        value={stage.rampMode}
        onchange={(value) => stage.setRampMode(value)}
      />
      {#if stage.rampMode === 'continuous'}
        <p class="text-xs text-muted">Empieza más lento y llega al tempo elegido sin saltos.</p>
        <div class="grid grid-cols-2 gap-3">
          <div class="flex flex-col gap-1">
            <label for="{id}-ramp-from" class="text-sm font-semibold">Empieza al</label>
            <select
              id="{id}-ramp-from"
              class="min-h-11 rounded-xl border border-line bg-surface px-3 text-sm"
              value={String(stage.rampPercent)}
              onchange={(event) => (stage.rampPercent = Number(event.currentTarget.value))}
            >
              {#each RAMP_PERCENTS as percent (percent)}
                <option value={String(percent)}>
                  {percent} % ({Math.round((stage.tempo * percent) / 100)} BPM)
                </option>
              {/each}
            </select>
          </div>
          <div class="flex flex-col gap-1">
            <label for="{id}-ramp-bars" class="text-sm font-semibold">En (compases)</label>
            <input
              id="{id}-ramp-bars"
              type="number"
              inputmode="numeric"
              min="1"
              max="64"
              value={stage.rampBars}
              class="min-h-11 rounded-xl border border-line bg-surface px-3 text-sm"
              onchange={(event) => {
                stage.rampBars = Math.min(
                  64,
                  Math.max(1, Math.round(Number(event.currentTarget.value) || 1)),
                );
                event.currentTarget.value = String(stage.rampBars);
              }}
            />
          </div>
        </div>
      {:else if stage.rampMode === 'passes'}
        <div class="grid grid-cols-3 gap-3">
          <div class="flex flex-col gap-1">
            <label for="{id}-pass-start" class="text-sm font-semibold">Empieza al</label>
            <select
              id="{id}-pass-start"
              class="min-h-11 rounded-xl border border-line bg-surface px-2 text-sm"
              disabled={locked}
              value={String(stage.passRamp.start)}
              onchange={(event) => stage.setPassRamp({ start: Number(event.currentTarget.value) })}
            >
              {#each PASS_START_PERCENTS as percent (percent)}
                <option value={String(percent)}>{percent} %</option>
              {/each}
            </select>
          </div>
          <div class="flex flex-col gap-1">
            <label for="{id}-pass-step" class="text-sm font-semibold">Sube</label>
            <select
              id="{id}-pass-step"
              class="min-h-11 rounded-xl border border-line bg-surface px-2 text-sm"
              disabled={locked}
              value={String(stage.passRamp.step)}
              onchange={(event) => stage.setPassRamp({ step: Number(event.currentTarget.value) })}
            >
              {#each PASS_STEPS as step (step)}
                <option value={String(step)}>{step} %</option>
              {/each}
            </select>
          </div>
          <div class="flex flex-col gap-1">
            <label for="{id}-pass-threshold" class="text-sm font-semibold">Si aciertas</label>
            <select
              id="{id}-pass-threshold"
              class="min-h-11 rounded-xl border border-line bg-surface px-2 text-sm"
              disabled={locked}
              value={String(stage.passRamp.threshold)}
              onchange={(event) =>
                stage.setPassRamp({ threshold: Number(event.currentTarget.value) })}
            >
              {#each PASS_THRESHOLDS as threshold (threshold)}
                <option value={String(threshold)}>{Math.round(threshold * 100)} %</option>
              {/each}
            </select>
          </div>
        </div>
        <p class="text-xs text-muted" data-testid="pass-ramp-status" role="status">
          {#if stage.passes.length > 0}
            {@const last = stage.passes.at(-1)!}
            Última pasada al {last.percent} %: {Math.round(last.accuracy * 100)} % de precisión.
            {last.next > last.percent ? 'Sube' : 'Se repite'} al {last.next} % ({stage.playBpm} BPM).
          {:else}
            Primera pasada al {stage.passPercent} % ({stage.playBpm} BPM). Sube un
            {stage.passRamp.step} % tras cada pasada con al menos un
            {Math.round(stage.passRamp.threshold * 100)} % de precisión, hasta el tempo elegido.
          {/if}
        </p>
        {#if stage.passPercent !== stage.passRamp.start && !locked}
          <button
            type="button"
            class="min-h-11 self-start rounded-full border border-line bg-surface px-4 text-sm font-semibold hover:bg-surface-2"
            onclick={() => stage.resetPassRamp()}
          >
            Volver al {stage.passRamp.start} %
          </button>
        {/if}
      {/if}
    </div>
  </details>

  <details class={details}>
    <summary>Banda y metrónomo</summary>
    <div class="p-3 pt-0">
      <BandControls song={stage.hasSong ? stage.song : null} />
    </div>
  </details>

  <details class={details}>
    <summary>Entradas: MIDI y micrófono</summary>
    <div class="flex flex-col gap-4 p-3 pt-0">
      <MidiPanel
        {midi}
        sound={settings.midiSound}
        onsound={(value) => settings.setMidiSound(value)}
      />
      <div class="border-t border-line pt-4">
        <MicPanel {mic} midiActive={midi.active}>
          <ListeningIndicator {mic} {notation} />
        </MicPanel>
      </div>
    </div>
  </details>
</div>
