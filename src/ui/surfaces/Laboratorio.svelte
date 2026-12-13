<script lang="ts">
  import EarMode from '../components/EarMode.svelte';
  import GoalStrip from '../components/GoalStrip.svelte';
  import ExploreMode from '../components/ExploreMode.svelte';
  import PageHeader from '../components/PageHeader.svelte';
  import PlayMode from '../components/PlayMode.svelte';
  import { LAB_MODES, router, type LabMode } from '../../state/router.svelte';
  import SegmentedControl from '../components/SegmentedControl.svelte';

  const LABELS: Record<LabMode, string> = {
    explorar: 'Explorar',
    escuchar: 'Escuchar',
    tocar: 'Tocar',
  };

  /** En móvil no hay menú lateral: los modos se eligen aquí. En escritorio van bajo Laboratorio. */
  const modes = LAB_MODES.map((value) => ({ value, label: LABELS[value] }));

  const mode = $derived(router.mode);
  let earPoolId = $state('triads-white');
</script>

<div class="mb-4 flex flex-wrap items-end justify-between gap-x-8 gap-y-3">
  <PageHeader
    title="Laboratorio de Acordes"
    subtitle="Explora, escucha y toca acordes en una sola vista."
    class="mb-0"
  />
  <div class="w-full md:hidden">
    <SegmentedControl
      legend="Modo"
      name="modo"
      options={modes}
      value={mode}
      onchange={(value) => router.setMode(value)}
    />
  </div>
</div>

<div class="mb-4"><GoalStrip /></div>

<div class="flex flex-col gap-6">
  {#if mode === 'explorar'}
    <ExploreMode />
  {:else if mode === 'escuchar'}
    <EarMode bind:poolId={earPoolId} />
  {:else if mode === 'tocar'}
    <PlayMode />
  {/if}
</div>
