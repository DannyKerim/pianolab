<script lang="ts">
  import type { Verdict } from '../../core/practice';
  import { formatNote, sharpName, type Chord, type Notation } from '../../core/theory';

  let {
    verdict,
    chord,
    notation,
    help,
    idleText,
    bassName = null,
    latencyMs = null,
    title = null,
    hand = null,
    compact = false,
  }: {
    verdict: Verdict | null;
    chord: Chord | null;
    notation: Notation;
    /** Con ayuda se nombran las notas que faltan; sin ella solo se cuentan. */
    help: boolean;
    idleText: string;
    /** Nota que debe ir en el bajo, para el aviso de bajo equivocado. */
    bassName?: string | null;
    latencyMs?: number | null;
    /** Encabezado opcional, por ejemplo la mano a la que se refiere el veredicto. */
    title?: string | null;
    /** Mano a la que se refiere el veredicto: lleva su color en el borde y en el encabezado. */
    hand?: 'left' | 'right' | null;
    /** Una línea de estado, sin el texto de espera: para ocupar poco alto junto a otros paneles. */
    compact?: boolean;
  } = $props();

  const HEAD = {
    empty: { glyph: '○', text: 'Esperando', tone: 'text-muted' },
    ok: { glyph: '✓', text: 'Correcto', tone: 'text-ok' },
    partial: { glyph: '≈', text: 'Casi', tone: 'text-partial' },
    error: { glyph: '✕', text: 'No es este acorde', tone: 'text-error' },
  } as const;

  function noteName(pitchClass: number): string {
    const note =
      chord?.notes.find((candidate) => candidate.pitchClass === pitchClass) ??
      (chord?.bass?.pitchClass === pitchClass ? chord.bass : undefined);
    return formatNote(note?.name ?? sharpName(pitchClass), notation);
  }

  const status = $derived(verdict?.status ?? 'empty');
  const head = $derived(HEAD[status]);

  const correct = $derived(
    [...new Set((verdict?.correct ?? []).map((midi) => midi % 12))].map(noteName),
  );
  const missing = $derived(verdict?.missing ?? []);
  const extra = $derived(verdict?.extra ?? []);

  const missingText = $derived(
    help
      ? `Faltan: ${missing.map((note) => formatNote(note.name, notation)).join(', ')}`
      : `Faltan ${missing.length} ${missing.length === 1 ? 'nota' : 'notas'}`,
  );
  const extraText = $derived(
    `Sobran: ${extra
      .map(
        (note) =>
          formatNote(sharpName(note.midi % 12), notation) +
          (note.reason === 'duplicate' ? ' (repetida)' : ''),
      )
      .join(', ')}`,
  );
  const bassText = $derived(
    help && bassName
      ? `La nota más grave debe ser ${formatNote(bassName, notation)}`
      : 'La nota más grave no es la del bajo pedido',
  );
</script>

{#if compact}
  <div
    class="rounded-xl border border-line bg-surface px-3 py-1.5 shadow-card"
    role="status"
    aria-live="polite"
    aria-atomic="true"
    style:border-left={hand ? `5px solid var(--pl-hand-${hand})` : undefined}
    data-hand={hand ?? undefined}
    data-compact="true"
    data-testid="verdict"
    data-status={status}
    data-latency={latencyMs === null ? undefined : Math.round(latencyMs)}
  >
    <p class="flex flex-wrap items-center gap-x-3 text-sm">
      {#if title}
        <span
          class="text-xs font-semibold {hand === 'right'
            ? 'text-hand-right'
            : hand === 'left'
              ? 'text-hand-left'
              : 'text-muted'}"
        >
          {#if hand}<span aria-hidden="true">● </span>{/if}{title}
        </span>
      {/if}
      <span class="flex items-center gap-1 font-bold {head.tone}">
        <span aria-hidden="true" class="w-4 text-center">{head.glyph}</span>
        {head.text}
      </span>
    </p>
    {#if verdict === null || status === 'empty'}
      <span class="sr-only">{idleText}</span>
    {:else}
      <ul class="flex flex-wrap gap-x-3 text-xs">
        {#if correct.length > 0}
          <li class="text-ok">
            <span aria-hidden="true">✓ </span>{correct.join(', ')}
          </li>
        {/if}
        {#if missing.length > 0}
          <li class="text-partial">
            <span aria-hidden="true">+ </span>{missingText}
          </li>
        {/if}
        {#if extra.length > 0}
          <li class="text-error">
            <span aria-hidden="true">✕ </span>{extraText}
          </li>
        {/if}
        {#if verdict.bass === 'wrong'}
          <li class="text-partial">
            <span aria-hidden="true">↓ </span>{bassText}
          </li>
        {/if}
      </ul>
    {/if}
  </div>
{:else}
  <div
    class="rounded-2xl border border-line bg-surface px-4 py-3 shadow-card"
    role="status"
    aria-live="polite"
    aria-atomic="true"
    style:border-left={hand ? `6px solid var(--pl-hand-${hand})` : undefined}
    data-hand={hand ?? undefined}
    data-testid="verdict"
    data-status={status}
    data-latency={latencyMs === null ? undefined : Math.round(latencyMs)}
  >
    {#if title}
      <p
        class="text-xs font-semibold {hand === 'right'
          ? 'text-hand-right'
          : hand === 'left'
            ? 'text-hand-left'
            : 'text-muted'}"
      >
        {#if hand}<span aria-hidden="true">● </span>{/if}{title}
      </p>
    {/if}
    <p class="flex items-center gap-2 text-lg font-bold {head.tone}">
      <span aria-hidden="true" class="w-5 text-center">{head.glyph}</span>
      <span>{head.text}</span>
    </p>
    {#if verdict === null}
      <p class="mt-1 text-sm text-muted">{idleText}</p>
    {:else if status === 'empty'}
      <p class="mt-1 text-sm text-muted">{idleText}</p>
    {:else}
      <ul class="mt-1 flex flex-col gap-0.5 text-sm">
        {#if correct.length > 0}
          <li class="text-ok">
            <span aria-hidden="true" class="mr-1 inline-block w-3 text-center">✓</span>Correctas: {correct.join(
              ', ',
            )}
          </li>
        {/if}
        {#if missing.length > 0}
          <li class="text-partial">
            <span aria-hidden="true" class="mr-1 inline-block w-3 text-center">+</span>{missingText}
          </li>
        {/if}
        {#if extra.length > 0}
          <li class="text-error">
            <span aria-hidden="true" class="mr-1 inline-block w-3 text-center">✕</span>{extraText}
          </li>
        {/if}
        {#if verdict.bass === 'wrong'}
          <li class="text-partial">
            <span aria-hidden="true" class="mr-1 inline-block w-3 text-center">↓</span>{bassText}
          </li>
        {/if}
      </ul>
    {/if}
  </div>
{/if}
