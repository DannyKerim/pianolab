<script lang="ts">
  import { signatureText } from '../../content/functions';
  import {
    circleOfFifths,
    formatNote,
    keyId,
    keyName,
    keySignature,
    spokenKeyName,
    type Key,
    type Notation,
  } from '../../core/theory';

  let {
    selected,
    notation,
    onselect,
  }: {
    selected: Key | null;
    notation: Notation;
    onselect: (key: Key) => void;
  } = $props();

  const positions = circleOfFifths();

  function place(index: number, radius: number): string {
    const angle = (index * 30 - 90) * (Math.PI / 180);
    const x = 50 + radius * Math.cos(angle);
    const y = 50 + radius * Math.sin(angle);
    return `left:${x}%;top:${y}%`;
  }

  function label(key: Key): string {
    return `${spokenKeyName(key, notation)}, ${signatureText(keySignature(key))}`;
  }
</script>

<div class="flex flex-col items-center gap-3">
  <div
    role="group"
    aria-label="Círculo de quintas"
    class="relative aspect-square w-[min(20rem,calc(100vw-4rem))] rounded-full border border-line bg-surface-2"
  >
    {#each positions as position, index (index)}
      {#each [{ key: position.major, radius: 41 }, { key: position.minor, radius: 26 }] as ring (ring.key.mode)}
        <button
          type="button"
          class="absolute flex size-11 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full text-sm font-semibold transition-colors hover:bg-accent-soft aria-pressed:bg-accent aria-pressed:text-on-accent {ring
            .key.mode === 'minor'
            ? 'text-muted'
            : 'bg-surface'}"
          style={place(index, ring.radius)}
          aria-label={label(ring.key)}
          aria-pressed={selected !== null && keyId(selected) === keyId(ring.key)}
          onclick={() => onselect(ring.key)}
        >
          <span aria-hidden="true">
            {formatNote(ring.key.tonic, notation)}{ring.key.mode === 'minor' ? 'm' : ''}
          </span>
        </button>
      {/each}
    {/each}
    <p
      class="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center text-xs text-muted"
    >
      {#if selected}
        <span class="text-sm font-bold text-fg">{keyName(selected, notation)}</span>
        <span>{signatureText(keySignature(selected))}</span>
      {:else}
        <span>Elige una<br />tonalidad</span>
      {/if}
    </p>
  </div>
  <p class="max-w-xs text-center text-xs text-muted">
    Anillo exterior: tonalidades mayores. Anillo interior: sus relativas menores. Cada paso a la
    derecha añade un sostenido (o quita un bemol).
  </p>
</div>
