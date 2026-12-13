<script lang="ts">
  import { LAB_MODES, routeHref, type LabMode, type Route } from '../../state/router.svelte';
  import Icon from './Icon.svelte';

  let {
    current,
    mode,
    onOpenSettings,
  }: { current: Route; mode: LabMode; onOpenSettings: () => void } = $props();

  const MODE_LABEL: Record<LabMode, string> = {
    explorar: 'Explorar',
    escuchar: 'Escuchar',
    tocar: 'Tocar',
  };

  const id = $props.id();

  /** Los modos se despliegan bajo Laboratorio; empiezan visibles y el clic los pliega o los abre. */
  let labOpen = $state(true);

  const itemClass =
    'flex flex-1 flex-col items-center gap-1 rounded-xl px-3 py-2 text-xs font-medium transition-colors md:flex-none md:w-full';

  function onLabClick() {
    labOpen = current === 'laboratorio' ? !labOpen : true;
  }
</script>

<nav
  aria-label="Principal"
  class="fixed inset-x-0 bottom-0 z-20 flex items-stretch gap-1 border-t border-line bg-surface/95 px-2 pt-1 pb-[max(0.25rem,env(safe-area-inset-bottom))] backdrop-blur md:sticky md:top-0 md:h-dvh md:flex-col md:items-center md:gap-2 md:border-t-0 md:border-r md:px-2 md:py-4"
>
  <img src="icon.svg" alt="PianoLab" class="mb-4 hidden size-10 md:block" />

  <div class="flex flex-1 flex-col md:w-full md:flex-none md:gap-1">
    <a
      href={routeHref('laboratorio', mode)}
      aria-current={current === 'laboratorio' ? 'page' : undefined}
      aria-expanded={labOpen}
      aria-controls="{id}-modos"
      class="{itemClass} {current === 'laboratorio'
        ? 'bg-accent-soft text-accent'
        : 'text-muted hover:bg-surface-2 hover:text-fg'}"
      onclick={onLabClick}
    >
      <Icon name="keyboard" />
      <span>
        Laboratorio
        <span aria-hidden="true" class="hidden md:inline">{labOpen ? '▴' : '▾'}</span>
      </span>
    </a>

    {#if labOpen}
      <ul
        id="{id}-modos"
        aria-label="Modos del Laboratorio"
        class="hidden flex-col gap-0.5 md:flex"
      >
        {#each LAB_MODES as item (item)}
          {@const active = current === 'laboratorio' && mode === item}
          <li>
            <a
              href={routeHref('laboratorio', item)}
              aria-current={active ? 'true' : undefined}
              class="block rounded-lg py-1.5 text-center text-xs font-medium transition-colors {active
                ? 'bg-accent text-on-accent'
                : 'text-muted hover:bg-surface-2 hover:text-fg'}"
            >
              {MODE_LABEL[item]}
            </a>
          </li>
        {/each}
      </ul>
    {/if}
  </div>

  <a
    href={routeHref('escenario')}
    aria-current={current === 'escenario' ? 'page' : undefined}
    class="{itemClass} {current === 'escenario'
      ? 'bg-accent-soft text-accent'
      : 'text-muted hover:bg-surface-2 hover:text-fg'}"
  >
    <Icon name="stage" />
    <span>Escenario</span>
  </a>

  <button
    type="button"
    onclick={onOpenSettings}
    class="{itemClass} text-muted hover:bg-surface-2 hover:text-fg md:mt-auto"
  >
    <Icon name="settings" />
    <span>Ajustes</span>
  </button>
</nav>
