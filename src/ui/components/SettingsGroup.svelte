<script lang="ts">
  import type { Snippet } from 'svelte';

  let {
    id,
    title,
    summary,
    open = $bindable(false),
    children,
  }: {
    id: string;
    title: string;
    /** Una línea que dice qué hay dentro, visible con el grupo plegado. */
    summary: string;
    open?: boolean;
    children: Snippet;
  } = $props();
</script>

<details bind:open class="group rounded-2xl border border-line" data-testid="settings-group-{id}">
  <summary
    class="flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 rounded-2xl px-4 py-2 hover:bg-surface-2 focus-visible:outline-2 focus-visible:outline-accent [&::-webkit-details-marker]:hidden"
  >
    <span class="min-w-0">
      <span class="block text-sm font-semibold">{title}</span>
      <span class="block text-xs text-muted">{summary}</span>
    </span>
    <span
      aria-hidden="true"
      class="shrink-0 text-muted transition-transform group-open:rotate-90 motion-reduce:transition-none"
      >▸</span
    >
  </summary>
  <div class="flex flex-col gap-6 border-t border-line p-4">
    {@render children()}
  </div>
</details>
