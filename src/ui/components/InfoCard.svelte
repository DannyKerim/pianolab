<script lang="ts">
  import type { Snippet } from 'svelte';

  let {
    title,
    open = true,
    testid,
    children,
  }: { title: string; open?: boolean; testid?: string; children: Snippet } = $props();
</script>

<details
  {open}
  class="group rounded-2xl border border-line bg-surface shadow-card"
  data-testid={testid}
>
  <summary
    class="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 rounded-2xl px-4 py-2 [&::-webkit-details-marker]:hidden"
  >
    <h2 class="text-base font-semibold">{title}</h2>
    <span aria-hidden="true" class="text-muted transition-transform group-open:rotate-180">▾</span>
  </summary>
  <div class="px-4 pb-4">
    {@render children()}
  </div>
</details>
