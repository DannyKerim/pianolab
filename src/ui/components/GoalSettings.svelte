<script lang="ts">
  import {
    GOAL_STEP_MINUTES,
    MAX_GOAL_MINUTES,
    MIN_GOAL_MINUTES,
    normalizeTime,
  } from '../../core/practice';
  import { progress as defaultProgress, type ProgressState } from '../../state/progress.svelte';
  import { settings } from '../../state/settings.svelte';
  import ToggleRow from './ToggleRow.svelte';

  let { progress = defaultProgress }: { progress?: ProgressState } = $props();

  const id = $props.id();
  const goalOn = $derived(settings.dailyGoalMinutes > 0);

  const permissionText = $derived.by(() => {
    if (!settings.reminderEnabled) return '';
    switch (progress.permission) {
      case 'granted':
        return 'Las notificaciones están permitidas.';
      case 'denied':
        return 'El navegador tiene bloqueadas las notificaciones: el aviso saldrá solo dentro de la app.';
      case 'unsupported':
        return 'Este navegador no admite notificaciones: el aviso saldrá solo dentro de la app.';
      default:
        return 'Falta el permiso de notificaciones: el aviso saldrá solo dentro de la app.';
    }
  });
</script>

<section aria-labelledby="{id}-titulo" class="flex flex-col gap-4" data-testid="goal-settings">
  <div>
    <h3 id="{id}-titulo" class="text-sm font-semibold">Objetivo diario</h3>
    <p class="mt-0.5 text-xs text-muted">
      Minutos de práctica al día. Cuentan las sesiones del Escenario y las respuestas en el
      Laboratorio. La racha suma los días seguidos con práctica.
    </p>
  </div>

  <ToggleRow
    label="Objetivo diario"
    description="Muestra tu avance del día en el Laboratorio y el Escenario."
    checked={goalOn}
    onchange={(on) => settings.setDailyGoalMinutes(on ? 20 : 0)}
  />

  {#if goalOn}
    <div class="flex flex-col gap-1">
      <label for="{id}-minutos" class="text-sm font-semibold">
        Minutos al día: <span data-testid="goal-minutes">{settings.dailyGoalMinutes}</span>
      </label>
      <input
        id="{id}-minutos"
        type="range"
        min={MIN_GOAL_MINUTES}
        max={MAX_GOAL_MINUTES}
        step={GOAL_STEP_MINUTES}
        value={settings.dailyGoalMinutes}
        class="accent-accent min-h-11 w-full"
        onchange={(event) => settings.setDailyGoalMinutes(Number(event.currentTarget.value))}
      />
    </div>

    <ToggleRow
      label="Recordatorio"
      description="Si pasada la hora el objetivo no está cumplido, la app te avisa al abrirla o al volver a ella. No puede avisar con la app cerrada."
      checked={settings.reminderEnabled}
      onchange={(on) => (on ? progress.enableReminder() : progress.disableReminder())}
    />

    {#if settings.reminderEnabled}
      <div class="flex flex-col gap-1">
        <label for="{id}-hora" class="text-sm font-semibold">Hora del aviso</label>
        <input
          id="{id}-hora"
          type="time"
          value={settings.reminderTime}
          class="min-h-11 w-32 rounded-xl border border-line bg-surface px-3 text-sm"
          onchange={(event) => settings.setReminderTime(normalizeTime(event.currentTarget.value))}
        />
      </div>
      <p class="text-xs text-muted" role="status" data-testid="reminder-permission">
        {permissionText}
      </p>
    {/if}
  {/if}
</section>
