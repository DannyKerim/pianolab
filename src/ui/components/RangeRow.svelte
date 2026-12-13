<script lang="ts">
  let {
    label,
    description,
    value,
    min,
    max,
    step = 1,
    defaultValue,
    format = (value: number) => `${value}`,
    onchange,
  }: {
    label: string;
    description?: string;
    value: number;
    min: number;
    max: number;
    step?: number;
    defaultValue: number;
    /** Texto del valor (también para lectores de pantalla). */
    format?: (value: number) => string;
    onchange: (value: number) => void;
  } = $props();

  const id = $props.id();
  const changed = $derived(Math.abs(value - defaultValue) > step / 2);
</script>

<div class="flex flex-col gap-1">
  <div class="flex items-baseline justify-between gap-2">
    <label for={id} class="text-sm font-semibold">{label}</label>
    <span class="text-xs tabular-nums" data-testid="range-value">{format(value)}</span>
  </div>
  {#if description}
    <p id="{id}-desc" class="text-xs text-muted">{description}</p>
  {/if}
  <input
    {id}
    type="range"
    {min}
    {max}
    {step}
    {value}
    aria-describedby={description ? `${id}-desc` : undefined}
    aria-valuetext={format(value)}
    class="w-full accent-accent"
    oninput={(event) => onchange(Number(event.currentTarget.value))}
  />
  <div class="flex items-center justify-between text-xs text-muted">
    <span>Por defecto: {format(defaultValue)}</span>
    {#if changed}
      <button
        type="button"
        class="underline hover:text-fg"
        onclick={() => onchange(defaultValue)}
        aria-label="Restablecer {label}"
      >
        Restablecer
      </button>
    {/if}
  </div>
</div>
