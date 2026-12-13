<script lang="ts">
  let {
    title,
    subtitle,
    class: className = 'mb-6',
  }: { title: string; subtitle?: string; class?: string } = $props();
</script>

<header class={className}>
  <h1 class="text-2xl font-bold tracking-tight md:text-3xl">{title}</h1>
  {#if subtitle}
    <p class="mt-1 text-muted">{subtitle}</p>
  {/if}
</header>
