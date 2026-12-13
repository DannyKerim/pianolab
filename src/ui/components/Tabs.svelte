<script lang="ts" generics="T extends string">
  let {
    label,
    idPrefix,
    tabs,
    value,
    onchange,
  }: {
    label: string;
    /** Prefijo para enlazar cada pestaña con su panel: `${idPrefix}-tab-${id}` y `${idPrefix}-panel`. */
    idPrefix: string;
    tabs: { id: T; label: string }[];
    value: T;
    onchange: (id: T) => void;
  } = $props();

  function onKeyDown(event: KeyboardEvent, index: number) {
    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    const target =
      event.key === 'Home'
        ? 0
        : event.key === 'End'
          ? tabs.length - 1
          : (index + step + tabs.length) % tabs.length;
    if (step === 0 && event.key !== 'Home' && event.key !== 'End') return;
    event.preventDefault();
    const next = tabs[target];
    if (!next) return;
    onchange(next.id);
    queueMicrotask(() => document.getElementById(`${idPrefix}-tab-${next.id}`)?.focus());
  }
</script>

<div role="tablist" aria-label={label} class="flex gap-1 rounded-xl bg-surface-2 p-1">
  {#each tabs as tab, index (tab.id)}
    <button
      type="button"
      role="tab"
      id="{idPrefix}-tab-{tab.id}"
      aria-selected={value === tab.id}
      aria-controls="{idPrefix}-panel"
      tabindex={value === tab.id ? 0 : -1}
      class="min-h-11 flex-1 rounded-lg px-3 text-sm font-medium text-muted transition-colors hover:text-fg aria-selected:bg-surface aria-selected:text-fg aria-selected:shadow-card"
      onclick={() => onchange(tab.id)}
      onkeydown={(event) => onKeyDown(event, index)}
    >
      {tab.label}
    </button>
  {/each}
</div>
