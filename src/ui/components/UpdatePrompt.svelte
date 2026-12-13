<script lang="ts">
  import { useRegisterSW } from 'virtual:pwa-register/svelte';

  const { needRefresh, offlineReady, updateServiceWorker } = useRegisterSW();

  function dismiss() {
    needRefresh.set(false);
    offlineReady.set(false);
  }

  // El aviso de "listo sin conexión" es informativo; el de actualización espera al usuario.
  $effect(() => {
    if (!$offlineReady || $needRefresh) return;
    const timer = setTimeout(() => offlineReady.set(false), 4000);
    return () => clearTimeout(timer);
  });
</script>

{#if $needRefresh || $offlineReady}
  <div
    role="status"
    class="fixed inset-x-3 bottom-24 z-30 mx-auto flex max-w-md items-center gap-3 rounded-2xl border border-line bg-surface p-4 shadow-card md:bottom-6"
  >
    <p class="flex-1 text-sm">
      {$needRefresh ? 'Hay una nueva versión disponible.' : 'PianoLab ya funciona sin conexión.'}
    </p>
    {#if $needRefresh}
      <button
        type="button"
        class="rounded-lg bg-accent px-3 py-1.5 text-sm font-medium text-on-accent"
        onclick={() => updateServiceWorker(true)}
      >
        Actualizar
      </button>
    {/if}
    <button
      type="button"
      class="rounded-lg px-3 py-1.5 text-sm text-muted hover:bg-surface-2"
      onclick={dismiss}
    >
      {$needRefresh ? 'Más tarde' : 'Cerrar'}
    </button>
  </div>
{/if}
