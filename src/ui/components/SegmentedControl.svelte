<script lang="ts" generics="T extends string">
  type Option = {
    value: T;
    label: string;
    hint?: string;
    disabled?: boolean;
    /** Ayuda al pasar el ratón y para lectores de pantalla, por ejemplo por qué está desactivada. */
    title?: string;
    /** Marca la opción de la que se viene tras un cambio, con el color indicado. */
    from?: { color: string };
  };

  let {
    legend,
    name,
    options,
    value,
    onchange,
    columns,
    compact = false,
    shortLegend,
  }: {
    legend: string;
    name: string;
    options: Option[];
    value: T;
    onchange: (value: T) => void;
    /** Clases de Tailwind para repartir las opciones en filas ("grid-cols-4 md:grid-cols-6"). */
    columns?: string;
    /** Leyenda en la misma línea que las opciones, para barras de herramientas. */
    compact?: boolean;
    /** Texto corto visible en modo compacto; la leyenda completa queda solo para lectores de pantalla. */
    shortLegend?: string;
  } = $props();
</script>

<fieldset
  class:flex={compact}
  class:items-center={compact}
  class:gap-2={compact}
  class:flex-wrap={compact}
>
  {#if compact && shortLegend}
    <legend class="sr-only">{legend}</legend>
    <span class="text-xs font-semibold" aria-hidden="true">{shortLegend}</span>
  {:else}
    <legend class="font-semibold {compact ? 'float-left mb-0 text-xs' : 'mb-2 text-sm'}"
      >{legend}</legend
    >
  {/if}
  <div class="grid gap-1 rounded-xl bg-surface-2 p-1 {columns ?? 'auto-cols-fr grid-flow-col'}">
    {#each options as option (option.value)}
      <label
        style:--from={option.from?.color}
        class:from={option.from !== undefined}
        title={option.title}
        class="flex cursor-pointer flex-col items-center rounded-lg {compact
          ? 'min-h-10 justify-center px-2.5 py-1'
          : 'px-2 py-2'} text-center {compact
          ? 'text-xs'
          : 'text-sm'} transition-colors has-checked:bg-surface has-checked:text-fg has-checked:shadow-card has-focus-visible:outline-2 has-focus-visible:outline-accent text-muted has-disabled:cursor-not-allowed has-disabled:opacity-50"
      >
        <input
          type="radio"
          class="sr-only"
          {name}
          value={option.value}
          checked={value === option.value}
          disabled={option.disabled}
          title={option.from ? 'Calidad anterior' : option.title}
          onchange={() => onchange(option.value)}
        />
        <span class="font-medium">{option.label}</span>
        {#if option.hint}
          <span class="text-xs">{option.hint}</span>
        {/if}
      </label>
    {/each}
  </div>
</fieldset>

<style>
  /* Opción de la que se viene: relleno suave, contorno discontinuo y la solo con color y contorno. */
  label.from {
    background: color-mix(in srgb, var(--from) 22%, var(--pl-surface-2));
    outline: 2px dashed var(--from);
    outline-offset: -2px;
  }
</style>
