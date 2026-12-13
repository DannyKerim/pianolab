<script lang="ts">
  import { ALL_DEVICES } from '../../engines/input';
  import type { MidiState } from '../../state/midi.svelte';
  import ToggleRow from './ToggleRow.svelte';

  let {
    midi,
    sound,
    onsound,
  }: {
    midi: MidiState;
    /** Las notas MIDI suenan con el piano de la app. */
    sound: boolean;
    onsound: (value: boolean) => void;
  } = $props();

  const id = $props.id();

  const STATUS_TEXT = $derived.by(() => {
    switch (midi.status) {
      case 'requesting':
        return 'Esperando el permiso del navegador para usar el MIDI.';
      case 'denied':
        return 'El navegador no dio permiso para usar el MIDI. Actívalo en los permisos del sitio y vuelve a cargar la página.';
      case 'error':
        return 'No se pudo abrir el MIDI en este navegador.';
      case 'ready':
        return midi.active
          ? `Escuchando: ${midi.listening.join(', ')}.`
          : midi.devices.length === 0
            ? 'No hay ningún teclado MIDI conectado. Conecta uno y se detectará solo.'
            : 'El dispositivo elegido no está conectado. Cuando vuelva se detectará solo.';
      default:
        return '';
    }
  });
</script>

<section aria-labelledby="{id}-title" class="flex flex-col gap-3" data-testid="midi-panel">
  <h3 id="{id}-title" class="text-sm font-semibold">Teclado MIDI</h3>

  {#if !midi.supported}
    <p class="rounded-xl bg-surface-2 p-3 text-sm" data-testid="midi-unsupported">
      Este navegador no permite conectar un teclado MIDI (Safari no incluye Web MIDI). Puedes
      practicar con el teclado del ordenador o con la pantalla táctil. Para usar un piano digital,
      abre PianoLab en Chrome, Edge u otro navegador con Web MIDI.
    </p>
  {:else}
    <div class="flex flex-col gap-1">
      <label for="{id}-device" class="text-xs font-semibold">Dispositivo</label>
      <select
        id="{id}-device"
        class="min-h-11 rounded-xl border border-line bg-surface px-3 text-sm"
        value={midi.selectedId}
        disabled={midi.status !== 'ready'}
        onchange={(event) => midi.select(event.currentTarget.value)}
      >
        <option value={ALL_DEVICES}>Todos los dispositivos</option>
        {#each midi.devices as device (device.id)}
          <option value={device.id}>
            {device.name}{device.connected ? '' : ' (desconectado)'}
          </option>
        {/each}
      </select>
    </div>
    {#if midi.status === 'idle'}
      <p class="text-xs text-muted" data-testid="midi-status">
        El teclado MIDI no está conectado. Al pulsar Conectar, el navegador te pedirá permiso.
      </p>
      <button
        type="button"
        class="min-h-11 self-start rounded-full bg-accent px-5 text-sm font-semibold text-on-accent hover:opacity-90"
        data-testid="midi-connect"
        onclick={() => midi.connect()}
      >
        Conectar teclado MIDI
      </button>
    {:else}
      <p class="text-xs text-muted" role="status" data-testid="midi-status">{STATUS_TEXT}</p>
    {/if}
    <ToggleRow
      label="Sonar las notas MIDI"
      description="Apagado: tu piano digital ya suena solo. Enciéndelo si tu teclado no tiene altavoces."
      checked={sound}
      onchange={onsound}
    />
  {/if}
</section>
