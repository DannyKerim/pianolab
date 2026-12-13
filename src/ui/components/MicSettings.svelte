<script lang="ts">
  import { CALIBRATION_STEPS } from '../../core/listen';
  import type { CalibrationWizard as Wizard } from '../../state/calibration.svelte';
  import type { ProfilesState } from '../../state/profiles.svelte';
  import CalibrationWizard from './CalibrationWizard.svelte';

  let { profiles, wizard }: { profiles: ProfilesState; wizard: Wizard } = $props();

  const id = $props.id();
  const active = $derived(profiles.active);
  let renaming = $state(false);
  let name = $state('');

  const summary = $derived.by(() => {
    if (active.calibrated.length === 0) return 'Sin calibrar: se usan los valores de partida.';
    const parts = [`Calibrado: ${active.calibrated.length} de ${CALIBRATION_STEPS.length} pasos`];
    if (active.calibrated.includes('tuning')) parts.push(`La a ${active.a4Hz} Hz`);
    if (active.calibrated.includes('latency')) parts.push(`latencia ${active.latencyMs} ms`);
    return `${parts.join(' · ')}.`;
  });

  async function create() {
    const count = profiles.list.length + 1;
    await profiles.create(`Perfil ${count}`);
  }

  async function remove() {
    if (confirm(`¿Borrar el perfil «${active.name}»?`)) await profiles.remove(active.id);
  }

  async function saveName() {
    await profiles.rename(name);
    renaming = false;
  }
</script>

<section aria-labelledby="{id}-title" class="flex flex-col gap-3" data-testid="mic-settings">
  <div>
    <h3 id="{id}-title" class="text-sm font-semibold">Micrófono y calibración</h3>
    <p class="mt-0.5 text-xs text-muted">
      Un perfil por piano y sala (el de casa, el teclado digital, el aula). El activo es el que usa
      el micrófono en el modo Tocar.
    </p>
  </div>

  <div class="flex flex-col gap-1">
    <label for="{id}-profile" class="text-xs font-semibold">Perfil activo</label>
    {#if renaming}
      <form
        class="flex gap-2"
        onsubmit={(event) => {
          event.preventDefault();
          void saveName();
        }}
      >
        <input
          id="{id}-profile"
          class="min-h-11 min-w-0 flex-1 rounded-xl border border-line bg-surface px-3 text-sm"
          bind:value={name}
          maxlength="40"
        />
        <button
          type="submit"
          class="min-h-11 rounded-full bg-accent px-4 text-sm font-semibold text-on-accent"
        >
          Guardar
        </button>
      </form>
    {:else}
      <select
        id="{id}-profile"
        class="min-h-11 rounded-xl border border-line bg-surface px-3 text-sm"
        value={active.id}
        onchange={(event) => void profiles.select(event.currentTarget.value)}
      >
        {#if !profiles.saved}
          <option value={active.id}>{active.name}</option>
        {/if}
        {#each profiles.list as profile (profile.id)}
          <option value={profile.id}>{profile.name}</option>
        {/each}
      </select>
    {/if}
  </div>
  <p class="text-xs text-muted" data-testid="profile-summary">{summary}</p>

  {#if wizard.open}
    <CalibrationWizard {wizard} />
  {:else}
    {#if wizard.elapsedSeconds !== null}
      <p class="text-xs text-ok" role="status">
        ✓ Perfil guardado. La calibración llevó {wizard.elapsedSeconds} s.
      </p>
    {/if}
    <div class="flex flex-wrap gap-2">
      <button
        type="button"
        class="min-h-11 rounded-full bg-accent px-5 text-sm font-semibold text-on-accent"
        onclick={() => void wizard.begin()}
        data-testid="calibrate"
      >
        Calibrar
      </button>
      <button
        type="button"
        class="min-h-11 rounded-full border border-line bg-surface px-4 text-sm font-semibold hover:bg-surface-2"
        onclick={() => {
          name = active.name;
          renaming = true;
        }}
      >
        Renombrar
      </button>
      <button
        type="button"
        class="min-h-11 rounded-full border border-line bg-surface px-4 text-sm font-semibold hover:bg-surface-2"
        onclick={create}
      >
        Nuevo perfil
      </button>
      <button
        type="button"
        class="min-h-11 rounded-full border border-line bg-surface px-4 text-sm font-semibold hover:bg-surface-2 disabled:opacity-50"
        disabled={active.calibrated.length === 0}
        onclick={() => void profiles.resetCalibration()}
      >
        Restablecer calibración
      </button>
      {#if profiles.saved}
        <button
          type="button"
          class="min-h-11 rounded-full border border-line bg-surface px-4 text-sm font-semibold hover:bg-surface-2"
          onclick={remove}
        >
          Borrar perfil
        </button>
      {/if}
    </div>
  {/if}
</section>
