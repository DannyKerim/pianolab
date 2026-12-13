<script lang="ts">
  import { onMount } from 'svelte';
  import { signatureText } from '../../content/functions';
  import {
    ALL_KEYS,
    keyFromId,
    keyId,
    keyName,
    keySignature,
    type Key,
    type Notation,
  } from '../../core/theory';
  import CircleOfFifths from './CircleOfFifths.svelte';
  import ToggleRow from './ToggleRow.svelte';

  let {
    value,
    notation,
    sevenths,
    onchange,
    onsevenths,
  }: {
    value: Key | null;
    notation: Notation;
    sevenths: boolean;
    onchange: (key: Key | null) => void;
    onsevenths: (value: boolean) => void;
  } = $props();

  const id = $props.id();
  const majors = ALL_KEYS.filter((key) => key.mode === 'major');
  const minors = ALL_KEYS.filter((key) => key.mode === 'minor');

  let open = $state(false);
  let root: HTMLDivElement;
  let trigger: HTMLButtonElement;

  function close(returnFocus: boolean) {
    open = false;
    if (returnFocus) trigger?.focus();
  }

  function onPointerDown(event: PointerEvent) {
    if (open && event.target instanceof Node && !root.contains(event.target)) close(false);
  }

  function onKeyDown(event: KeyboardEvent) {
    if (open && event.key === 'Escape') {
      event.stopPropagation();
      close(true);
    }
  }

  $effect(() => {
    if (open) {
      queueMicrotask(() =>
        root.querySelector<HTMLElement>('[data-testid="circle-popover"] button')?.focus(),
      );
    }
  });

  function pick(key: Key) {
    onchange(key);
    close(true);
  }

  onMount(() => {
    window.addEventListener('pointerdown', onPointerDown);
    return () => window.removeEventListener('pointerdown', onPointerDown);
  });
</script>

<svelte:window onkeydown={onKeyDown} />

<div bind:this={root} class="relative flex flex-col gap-3">
  <div class="flex flex-wrap items-end gap-3">
    <div class="flex flex-col gap-1">
      <label for="{id}-key" class="text-sm font-semibold">Tonalidad</label>
      <select
        id="{id}-key"
        class="min-h-11 rounded-xl border border-line bg-surface px-3 text-sm font-medium"
        value={value ? keyId(value) : 'none'}
        onchange={(event) => onchange(keyFromId(event.currentTarget.value))}
      >
        <option value="none">Sin tonalidad</option>
        <optgroup label="Mayores">
          {#each majors as key (keyId(key))}
            <option value={keyId(key)}>{keyName(key, notation)}</option>
          {/each}
        </optgroup>
        <optgroup label="Menores">
          {#each minors as key (keyId(key))}
            <option value={keyId(key)}>{keyName(key, notation)}</option>
          {/each}
        </optgroup>
      </select>
    </div>

    <button
      bind:this={trigger}
      type="button"
      class="min-h-11 rounded-full border border-line bg-surface px-4 text-sm font-medium hover:bg-surface-2"
      aria-expanded={open}
      aria-controls="{id}-circle"
      onclick={() => (open = !open)}
    >
      Círculo de quintas
    </button>

    {#if value}
      <p class="pb-2 text-sm text-muted" data-testid="key-signature">
        {keyName(value, notation)}: {signatureText(keySignature(value))}
      </p>
    {/if}

    {#if value}
      <div class="min-w-64 flex-1 md:max-w-sm md:flex-none lg:ml-auto">
        <ToggleRow
          label="Con séptimas"
          description="Muestra los acordes de cuatro notas de la tonalidad."
          checked={sevenths}
          onchange={onsevenths}
        />
      </div>
    {/if}
  </div>

  {#if open}
    <div
      id="{id}-circle"
      role="dialog"
      aria-label="Círculo de quintas"
      class="absolute top-full left-0 z-20 mt-2 rounded-2xl border border-line bg-surface p-4 shadow-card"
      data-testid="circle-popover"
    >
      <CircleOfFifths selected={value} {notation} onselect={pick} />
    </div>
  {/if}
</div>
