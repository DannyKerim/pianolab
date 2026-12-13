<script lang="ts">
  import { onMount } from 'svelte';
  import { audio } from './state/audio.svelte';
  import { startBandMitigation } from './state/band.svelte';
  import { midi } from './state/midi.svelte';
  import { profiles } from './state/profiles.svelte';
  import { progress } from './state/progress.svelte';
  import { recording } from './state/recording.svelte';
  import { router } from './state/router.svelte';
  import { settings } from './state/settings.svelte';
  import { takes } from './state/takes.svelte';
  import NavBar from './ui/components/NavBar.svelte';
  import ReminderPrompt from './ui/components/ReminderPrompt.svelte';
  import UpdatePrompt from './ui/components/UpdatePrompt.svelte';
  import { applyTheme } from './ui/theme/theme';

  let settingsOpen = $state(false);
  /** Ajustes se carga la primera vez que se abre; después queda montado para conservar su estado. */
  let settingsLoaded = $state(false);
  $effect(() => {
    if (settingsOpen) settingsLoaded = true;
  });

  // Cada superficie y los diálogos se descargan al necesitarlos (ADR 0033).
  const loadLaboratorio = () => import('./ui/surfaces/Laboratorio.svelte');
  const loadEscenario = () => import('./ui/surfaces/Escenario.svelte');
  const loadAjustes = () => import('./ui/surfaces/Ajustes.svelte');
  const loadWelcome = () => import('./ui/components/Welcome.svelte');

  onMount(() => {
    const stopRouter = router.start();
    // La primera vez, la bienvenida se descarga a la vez que se leen los ajustes, no después.
    if (!settings.onboardingDone) void loadWelcome();
    const stopBand = startBandMitigation();
    let stopSettings: (() => void) | undefined;
    void settings.init().then((stop) => {
      stopSettings = stop;
      void recording.refresh();
      void recording.sync(settings.recordMidi);
      void profiles.load();
      takes.sync(settings.recordTakes);
      void progress.load().then(() => progress.checkReminder());
      if (settings.hasMidi) void midi.connect();
    });
    // Al ocultar la pestaña (en el móvil, al cambiar de app) se cierra la sesión grabada para no perderla.
    const onHidden = () => {
      if (document.visibilityState === 'hidden') {
        recording.flush();
        void takes.flush();
        void progress.flush();
        progress.pause();
      } else if (progress.loaded) {
        void progress.checkReminder();
      }
    };
    document.addEventListener('visibilitychange', onHidden);
    // Con la pestaña visible, se mira cada minuto si ya es la hora del aviso y si cambió el día.
    const reminderTimer = setInterval(() => {
      if (document.visibilityState === 'visible' && progress.loaded) void progress.checkReminder();
    }, 60_000);
    return () => {
      clearInterval(reminderTimer);
      document.removeEventListener('visibilitychange', onHidden);
      stopRouter();
      stopBand();
      stopSettings?.();
    };
  });

  $effect(() => applyTheme(settings.resolvedTheme));
  $effect(() => audio.engine.keepAwake(settings.keepAudioAwake, settings.keepAudioAwakeLevel));
</script>

<div class="min-h-dvh md:grid md:grid-cols-[6rem_1fr]">
  <NavBar
    current={router.current}
    mode={router.mode}
    onOpenSettings={() => (settingsOpen = true)}
  />

  <main class="mx-auto w-full max-w-[96rem] px-4 pt-6 pb-28 md:px-8 md:pt-6 md:pb-10">
    {#if router.current === 'laboratorio'}
      {#await loadLaboratorio()}
        <p class="text-muted" role="status">Cargando el Laboratorio…</p>
      {:then { default: Laboratorio }}
        <Laboratorio />
      {:catch}
        <p role="alert">No se pudo cargar el Laboratorio. Recarga la página.</p>
      {/await}
    {:else}
      {#await loadEscenario()}
        <p class="text-muted" role="status">Cargando el Escenario…</p>
      {:then { default: Escenario }}
        <Escenario />
      {:catch}
        <p role="alert">No se pudo cargar el Escenario. Recarga la página.</p>
      {/await}
    {/if}
  </main>
</div>

{#if settingsLoaded}
  {#await loadAjustes() then { default: Ajustes }}
    <Ajustes bind:open={settingsOpen} />
  {/await}
{/if}
{#if settings.loaded && !settings.onboardingDone}
  {#await loadWelcome() then { default: Welcome }}
    <Welcome />
  {/await}
{/if}
<UpdatePrompt />
<ReminderPrompt />
