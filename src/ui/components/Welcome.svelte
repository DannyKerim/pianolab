<script lang="ts">
  import { midi as defaultMidi } from '../../state/midi.svelte';
  import { settings } from '../../state/settings.svelte';
  import type { Notation } from '../../data/types';
  import type { ThemePreference } from '../theme/theme';
  import SegmentedControl from './SegmentedControl.svelte';

  let { midi = defaultMidi }: { midi?: { connect(): Promise<void> | void } } = $props();

  const STEPS = 3;
  const id = $props.id();

  let dialog: HTMLDialogElement | undefined = $state();
  let heading: HTMLHeadingElement | undefined = $state();
  let step = $state(1);

  const visible = $derived(settings.loaded && !settings.onboardingDone);

  const themeOptions: { value: ThemePreference; label: string }[] = [
    { value: 'light', label: 'Claro' },
    { value: 'dark', label: 'Oscuro' },
    { value: 'system', label: 'Sistema' },
  ];
  const notationOptions: { value: Notation; label: string; hint: string }[] = [
    { value: 'americana', label: 'Americana', hint: 'C, Dm, G7' },
    { value: 'latina', label: 'Latina', hint: 'Do, Rem, Sol7' },
  ];
  const midiOptions = [
    { value: 'yes', label: 'Sí, tengo uno' },
    { value: 'no', label: 'No por ahora' },
  ];

  $effect(() => {
    if (visible && dialog && !dialog.open) dialog.showModal();
    if (!visible && dialog?.open) dialog.close();
  });

  // Al cambiar de paso, el foco va al título para que el lector de pantalla lo anuncie.
  $effect(() => {
    void step;
    heading?.focus();
  });

  async function finish() {
    if (settings.hasMidi) void midi.connect();
    await settings.completeOnboarding();
  }

  async function skip() {
    await settings.completeOnboarding();
  }
</script>

<dialog
  bind:this={dialog}
  aria-labelledby="{id}-titulo"
  oncancel={(event) => {
    // Esc equivale a saltar: la bienvenida no vuelve a salir.
    event.preventDefault();
    void skip();
  }}
  class="m-auto w-[min(32rem,calc(100vw-2rem))] rounded-3xl border border-line bg-surface p-0 text-fg shadow-card backdrop:bg-black/50"
  data-testid="welcome"
>
  <div class="flex flex-col gap-5 p-6">
    <div>
      <p class="text-xs font-semibold text-muted" data-testid="welcome-step">
        Paso {step} de {STEPS}
      </p>
      <h2
        id="{id}-titulo"
        bind:this={heading}
        tabindex="-1"
        class="mt-1 text-2xl font-bold tracking-tight outline-none"
      >
        {#if step === 1}
          Bienvenido a PianoLab
        {:else if step === 2}
          ¿Cómo quieres ver los acordes?
        {:else}
          ¿Tienes un teclado MIDI?
        {/if}
      </h2>
    </div>

    <div aria-live="polite" class="flex flex-col gap-4">
      {#if step === 1}
        <p class="text-sm text-muted">
          Aprende piano con acordes. Elige el aspecto de la app; podrás cambiarlo cuando quieras en
          Ajustes.
        </p>
        <SegmentedControl
          legend="Tema"
          name="bienvenida-tema"
          options={themeOptions}
          value={settings.theme}
          onchange={(value) => settings.setTheme(value)}
        />
      {:else if step === 2}
        <p class="text-sm text-muted">
          La americana usa letras (C, Dm, G7) y la latina los nombres de las notas (Do, Rem, Sol7).
        </p>
        <SegmentedControl
          legend="Notación de acordes"
          name="bienvenida-notacion"
          options={notationOptions}
          value={settings.notation}
          onchange={(value) => settings.setNotation(value)}
        />
      {:else}
        <p class="text-sm text-muted">
          Con un teclado MIDI conectado por USB o Bluetooth, la app corrige lo que tocas al
          instante. Al terminar, el navegador te pedirá permiso para usarlo. Sin teclado puedes
          tocar con la pantalla, el teclado del ordenador o el micrófono.
        </p>
        <SegmentedControl
          legend="Teclado MIDI"
          name="bienvenida-midi"
          options={midiOptions}
          value={settings.hasMidi ? 'yes' : 'no'}
          onchange={(value) => settings.setHasMidi(value === 'yes')}
        />
      {/if}
    </div>

    <div class="flex flex-wrap items-center justify-between gap-2">
      <button
        type="button"
        class="min-h-11 rounded-full px-4 text-sm font-semibold text-muted hover:bg-surface-2"
        data-testid="welcome-skip"
        onclick={skip}
      >
        Saltar
      </button>
      <div class="flex gap-2">
        {#if step > 1}
          <button
            type="button"
            class="min-h-11 rounded-full border border-line px-5 text-sm font-semibold hover:bg-surface-2"
            onclick={() => (step -= 1)}
          >
            Atrás
          </button>
        {/if}
        {#if step < STEPS}
          <button
            type="button"
            class="min-h-11 rounded-full bg-accent px-5 text-sm font-semibold text-on-accent hover:opacity-90"
            data-testid="welcome-next"
            onclick={() => (step += 1)}
          >
            Siguiente
          </button>
        {:else}
          <button
            type="button"
            class="min-h-11 rounded-full bg-accent px-5 text-sm font-semibold text-on-accent hover:opacity-90"
            data-testid="welcome-finish"
            onclick={finish}
          >
            Empezar
          </button>
        {/if}
      </div>
    </div>
  </div>
</dialog>
