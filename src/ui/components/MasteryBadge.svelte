<script lang="ts">
  import { MAX_LEVEL, type MasteryView } from '../../core/practice';

  let {
    view,
    compact = false,
  }: {
    view: MasteryView;
    /** Solo las casillas y «3/5»; el texto completo queda para lectores de pantalla. */
    compact?: boolean;
  } = $props();

  const pips = Array.from({ length: MAX_LEVEL }, (_, index) => index + 1);

  const full = $derived(
    view.seen
      ? `Dominio: nivel ${view.level} de ${MAX_LEVEL}, ${view.name.toLowerCase()}${view.due ? ', toca repasar' : ''}`
      : 'Dominio: sin practicar todavía',
  );
</script>

<span
  class="inline-flex items-center gap-1.5 align-middle text-xs text-muted"
  data-testid="mastery-badge"
  data-level={view.level}
  title={full}
>
  <!-- Casillas llenas y vacías: el nivel se lee por la forma, no solo por el color. -->
  <span class="inline-flex gap-0.5" aria-hidden="true">
    {#each pips as pip (pip)}
      <span
        class="size-2 rounded-[2px] border border-accent {view.seen && pip <= view.level
          ? 'bg-accent'
          : ''}"
      ></span>
    {/each}
  </span>
  {#if compact}
    <span aria-hidden="true">{view.seen ? `${view.level}/${MAX_LEVEL}` : '–'}</span>
    <span class="sr-only">{full}</span>
  {:else}
    <span>
      {#if view.seen}
        Nivel {view.level} de {MAX_LEVEL} · {view.name}{view.due ? ' · toca repasar' : ''}
      {:else}
        Sin practicar
      {/if}
    </span>
  {/if}
</span>
