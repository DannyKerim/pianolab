<script lang="ts">
  import { chordSymbol, formatNote, midiOctave, sharpName, type Notation } from '../../core/theory';
  import type { MicState } from '../../state/mic.svelte';

  let { mic, notation }: { mic: MicState; notation: Notation } = $props();

  const id = $props.id();
  /** De -70 dB (nada) a 0 dB (saturación). */
  const level = $derived(Math.min(100, Math.max(0, ((mic.levelDb + 70) / 70) * 100)));
  const confidence = $derived(Math.round(mic.confidence * 100));
  const dominant = $derived(
    mic.dominant === null
      ? '—'
      : `${formatNote(sharpName(mic.dominant % 12), notation)}${midiOctave(mic.dominant)}`,
  );
  const heard = $derived(mic.heard ? chordSymbol(mic.heard, notation) : null);

  /** Por qué la app duda: el texto acompaña siempre al color. */
  const reason = $derived.by(() => {
    switch (mic.reason) {
      case 'silence':
        return 'No oigo nada. Toca, o acerca el micrófono al piano.';
      case 'clipping':
        return 'El sonido satura: aleja el micrófono o repite el paso de nivel de la calibración.';
      case 'weak':
        return heard
          ? `Suena, pero no se parece lo bastante al acorde pedido. Me parece ${heard}.`
          : 'Suena, pero no se parece lo bastante al acorde pedido.';
      case 'rival':
        return heard
          ? `Se parece más a ${heard} que al acorde pedido.`
          : 'Se parece demasiado a otro acorde.';
      case 'ok':
        return 'Acorde reconocido.';
      case 'free':
        return heard ? `Sin acorde pedido. Me parece ${heard}.` : 'Sin acorde pedido.';
    }
  });

  const tone = $derived(
    mic.reason === 'ok'
      ? 'bg-ok'
      : mic.reason === 'clipping'
        ? 'bg-error'
        : mic.reason === 'silence'
          ? 'bg-neutral'
          : 'bg-partial',
  );
  const symbol = $derived(
    mic.reason === 'ok' ? '✓' : mic.reason === 'silence' || mic.reason === 'free' ? '·' : '?',
  );
</script>

<div class="flex flex-col gap-2 rounded-xl bg-surface-2 p-3" data-testid="listen-indicator">
  <div class="flex items-center gap-2">
    <span id="{id}-level" class="w-12 shrink-0 text-xs text-muted">Nivel</span>
    <div
      class="h-2 flex-1 overflow-hidden rounded-full bg-line"
      role="meter"
      aria-labelledby="{id}-level"
      aria-valuemin={-70}
      aria-valuemax={0}
      aria-valuenow={Math.round(mic.levelDb)}
      aria-valuetext="{Math.round(mic.levelDb)} dB"
    >
      <div
        class="h-full {mic.peak >= 0.98 ? 'bg-error' : 'bg-accent'}"
        style:width="{level}%"
        data-testid="listen-level"
      ></div>
    </div>
  </div>
  <dl class="grid grid-cols-2 gap-x-3 text-xs">
    <dt class="text-muted">Nota dominante</dt>
    <dd class="font-semibold" data-testid="listen-dominant">{dominant}</dd>
    <dt class="text-muted">Confianza</dt>
    <dd class="font-semibold tabular-nums" data-testid="listen-confidence">{confidence} %</dd>
    {#if mic.latencyP95 !== null}
      <dt class="text-muted">Latencia (p95)</dt>
      <dd class="font-semibold tabular-nums" data-testid="listen-latency">
        {mic.latencyP95} ms
      </dd>
    {/if}
  </dl>
  <p class="flex items-start gap-2 text-xs" role="status" data-testid="listen-reason">
    <span
      class="mt-0.5 inline-flex size-4 shrink-0 items-center justify-center rounded-full text-[0.6rem] text-on-accent {tone}"
      aria-hidden="true">{symbol}</span
    >
    <span>{reason}</span>
  </p>
</div>
