<script lang="ts">
  let {
    legend,
    name,
    roots,
    value,
    onchange,
    columns = 'grid-cols-6 md:grid-cols-12',
    freeLabel,
    onfree,
    from = null,
  }: {
    legend: string;
    name: string;
    /** Las 12 raíces en orden cromático, con el nombre ya formateado según la notación. */
    roots: { pitchClass: number; label: string; alt: string | null; spoken: string }[];
    value: number;
    onchange: (pitchClass: number) => void;
    /** Clases de Tailwind para repartir las raíces en columnas. */
    columns?: string;
    /** Texto de la opción sin raíz (piano libre). Sin él, no se ofrece. */
    freeLabel?: string;
    onfree?: () => void;
    /** Clase de nota de la raíz del acorde anterior, que se resalta con el color de la raíz. */
    from?: number | null;
  } = $props();
</script>

<fieldset>
  <legend class="mb-2 text-sm font-semibold">{legend}</legend>
  <div class="grid gap-1 rounded-xl bg-surface-2 p-1 {columns}">
    {#each roots as root (root.pitchClass)}
      <label
        class:from={from === root.pitchClass && value !== root.pitchClass}
        class="flex min-h-11 cursor-pointer items-center justify-center rounded-lg px-1 text-sm font-medium text-muted transition-colors has-checked:bg-accent has-checked:text-on-accent has-checked:shadow-card has-focus-visible:outline-2 has-focus-visible:outline-accent hover:text-fg has-checked:hover:text-on-accent"
      >
        <input
          type="radio"
          class="sr-only"
          {name}
          value={root.pitchClass}
          aria-label={root.spoken}
          title={from === root.pitchClass && value !== root.pitchClass
            ? 'Raíz del acorde anterior'
            : undefined}
          checked={value === root.pitchClass}
          onchange={() => onchange(root.pitchClass)}
        />
        <span class="flex flex-col items-center leading-tight" aria-hidden="true">
          {root.label}
          {#if root.alt && root.alt !== root.label}
            <span class="text-[0.65rem] font-normal opacity-75">{root.alt}</span>
          {/if}
        </span>
      </label>
    {/each}
    {#if freeLabel && onfree}
      <label
        class="col-span-full flex min-h-11 cursor-pointer items-center justify-center rounded-lg px-1 text-sm font-medium text-muted transition-colors has-checked:bg-accent has-checked:text-on-accent has-checked:shadow-card has-focus-visible:outline-2 has-focus-visible:outline-accent hover:text-fg has-checked:hover:text-on-accent"
      >
        <input
          type="radio"
          class="sr-only"
          {name}
          value="free"
          checked={value < 0}
          onchange={onfree}
        />
        <span>{freeLabel}</span>
      </label>
    {/if}
  </div>
</fieldset>

<style>
  /* Raíz del acorde anterior: relleno suave y contorno discontinuo con el color de la raíz. */
  label.from {
    background: color-mix(in srgb, var(--pl-int-root) 28%, var(--pl-surface-2));
    outline: 2px dashed var(--pl-int-root);
    outline-offset: -2px;
    color: var(--pl-fg);
  }
</style>
