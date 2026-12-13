<script lang="ts">
  import type { MicState } from '../../state/mic.svelte';
  import type { Snippet } from 'svelte';

  let {
    mic,
    midiActive,
    children,
  }: {
    mic: MicState;
    /** Hay un teclado MIDI escuchándose: manda el MIDI y el micrófono solo aprende. */
    midiActive: boolean;
    /** Contenido extra mientras escucha (indicador, perfil). */
    children?: Snippet;
  } = $props();

  const id = $props.id();

  const statusText = $derived.by(() => {
    switch (mic.status) {
      case 'requesting':
        return 'Esperando el permiso del navegador para usar el micrófono.';
      case 'denied':
        return 'El navegador no dio permiso para usar el micrófono. Actívalo en los permisos del sitio y vuelve a intentarlo.';
      case 'error':
        return 'No se pudo abrir el micrófono. Comprueba que hay uno conectado y que ninguna otra app lo está usando.';
      case 'listening':
        return midiActive
          ? 'Escuchando, pero con el teclado MIDI conectado manda el MIDI: el micrófono solo aprende para la calibración.'
          : `Escuchando${mic.report?.label ? `: ${mic.report.label}` : ''}.`;
      default:
        return '';
    }
  });
</script>

<section aria-labelledby="{id}-title" class="flex flex-col gap-3" data-testid="mic-panel">
  <h3 id="{id}-title" class="text-sm font-semibold">Micrófono</h3>

  {#if !mic.supported}
    <p class="rounded-xl bg-surface-2 p-3 text-sm" data-testid="mic-unsupported">
      Este navegador no permite analizar el micrófono. Puedes practicar con un teclado MIDI, el
      teclado del ordenador o la pantalla táctil.
    </p>
  {:else if mic.listening}
    <p class="text-xs text-muted" role="status" data-testid="mic-status">{statusText}</p>
    {#if mic.report && !mic.report.respected}
      <p class="rounded-xl bg-surface-2 p-3 text-xs" data-testid="mic-filters">
        El navegador mantiene activado algún filtro de voz (cancelación de eco, supresión de ruido o
        control de ganancia). La detección puede fallar más; si puedes, usa otro navegador o un
        micrófono externo.
      </p>
    {/if}
    {@render children?.()}
    <button
      type="button"
      class="min-h-11 self-start rounded-full border border-line bg-surface px-5 text-sm font-semibold hover:bg-surface-2"
      onclick={() => mic.disable()}
    >
      Dejar de escuchar
    </button>
  {:else}
    <p class="text-xs text-muted">
      La app escucha tu piano para corregir los acordes. El sonido se analiza en este dispositivo:
      no se graba ni se envía a ningún sitio. El navegador te pedirá permiso la primera vez.
    </p>
    {#if statusText}
      <p class="text-xs" role="status" data-testid="mic-status">{statusText}</p>
    {/if}
    <button
      type="button"
      class="min-h-11 self-start rounded-full bg-accent px-5 text-sm font-semibold text-on-accent disabled:opacity-50"
      disabled={mic.status === 'requesting'}
      onclick={() => void mic.enable()}
      data-testid="mic-enable"
    >
      Escuchar con el micrófono
    </button>
  {/if}
</section>
