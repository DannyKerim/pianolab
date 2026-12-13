<script lang="ts">
  let {
    label,
    description,
    checked,
    onchange,
    disabled = false,
  }: {
    label: string;
    description?: string;
    checked: boolean;
    onchange: (value: boolean) => void;
    disabled?: boolean;
  } = $props();

  const id = $props.id();
</script>

<div class="flex items-start justify-between gap-4">
  <div class="min-w-0">
    <label for={id} class="text-sm font-semibold">{label}</label>
    {#if description}
      <p id="{id}-desc" class="mt-0.5 text-xs text-muted">{description}</p>
    {/if}
  </div>
  <span class="relative mt-0.5 inline-flex h-7 w-12 shrink-0">
    <input
      {id}
      type="checkbox"
      role="switch"
      {checked}
      {disabled}
      aria-describedby={description ? `${id}-desc` : undefined}
      class="peer absolute inset-0 z-10 size-full cursor-pointer opacity-0 disabled:cursor-not-allowed"
      onchange={(event) => onchange(event.currentTarget.checked)}
    />
    <span
      aria-hidden="true"
      class="absolute inset-0 rounded-full bg-surface-2 ring-1 ring-line transition-colors peer-checked:bg-accent peer-disabled:opacity-50 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-accent motion-reduce:transition-none"
    ></span>
    <span
      aria-hidden="true"
      class="absolute top-1 left-1 size-5 rounded-full bg-muted transition-transform peer-checked:translate-x-5 peer-checked:bg-on-accent motion-reduce:transition-none"
    ></span>
  </span>
</div>
