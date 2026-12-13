import { fireEvent, render, screen } from '@testing-library/svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createDaysRepo } from '../../src/data/days-repo';
import { PianoLabDB } from '../../src/data/db';
import { ProgressState } from '../../src/state/progress.svelte';
import { settings } from '../../src/state/settings.svelte';
import GoalSettings from '../../src/ui/components/GoalSettings.svelte';
import GoalStrip from '../../src/ui/components/GoalStrip.svelte';
import ReminderPrompt from '../../src/ui/components/ReminderPrompt.svelte';

let counter = 0;
let db: PianoLabDB;
let clock: number;
let goal: number;
let reminder: { enabled: boolean; time: string; lastDay: string | null };
let notify: (title: string, body: string) => Promise<boolean>;

const at = (d: number, h = 12, m = 0) => new Date(2026, 10, d, h, m).getTime();

function make() {
  return new ProgressState({
    repo: createDaysRepo(db),
    now: () => clock,
    goalMinutes: () => goal,
    reminder: () => ({
      ...reminder,
      markShown: (day) => {
        reminder.lastDay = day;
      },
    }),
    notify,
  });
}

beforeEach(() => {
  db = new PianoLabDB(`pianolab-progress-${counter++}`);
  clock = at(9);
  goal = 20;
  reminder = { enabled: false, time: '19:00', lastDay: null };
  notify = vi.fn(async () => true);
});

describe('ProgressState', () => {
  it('una sesión del Escenario suma su duración al día en que empezó', async () => {
    const progress = make();
    await progress.load();
    await progress.addSession(at(9, 11), 90_000);
    expect(progress.todayMs).toBe(90_000);
    expect(await db.practiceDays.get('2026-11-09')).toEqual({
      day: '2026-11-09',
      ms: 90_000,
      sessions: 1,
    });
  });

  it('cuenta el Laboratorio por actividad: la primera respuesta abre sesión y las siguientes suman', async () => {
    const progress = make();
    await progress.load();
    progress.touch();
    expect(progress.days.get('2026-11-09')).toMatchObject({ ms: 0, sessions: 1 });
    clock += 10_000;
    progress.touch();
    clock += 5_000;
    progress.touch();
    expect(progress.todayMs).toBe(15_000);
    await progress.flush();
    expect(await db.practiceDays.get('2026-11-09')).toMatchObject({ ms: 15_000, sessions: 1 });
  });

  it('no suma los huecos largos entre respuestas', async () => {
    const progress = make();
    await progress.load();
    progress.touch();
    clock += 120_000;
    progress.touch();
    expect(progress.todayMs).toBe(0);
  });

  it('la racha y el objetivo salen de los días guardados', async () => {
    await db.practiceDays.bulkPut([
      { day: '2026-11-07', ms: 60_000, sessions: 1 },
      { day: '2026-11-08', ms: 60_000, sessions: 1 },
      { day: '2026-11-09', ms: 12 * 60_000, sessions: 2 },
    ]);
    const progress = make();
    await progress.load();
    expect(progress.streak).toBe(3);
    expect(progress.goal).toMatchObject({ minutes: 12, percent: 60, reached: false });
    goal = 10;
    expect(progress.goal.reached).toBe(true);
  });

  it('al pasar medianoche el día es otro y hoy parte de cero', async () => {
    await db.practiceDays.put({ day: '2026-11-09', ms: 600_000, sessions: 1 });
    const progress = make();
    await progress.load();
    clock = at(10, 0, 5);
    await progress.checkReminder();
    expect(progress.today).toBe('2026-11-10');
    expect(progress.todayMs).toBe(0);
    expect(progress.streak).toBe(1);
  });
});

describe('recordatorio', () => {
  it('avisa una vez al día, dentro de la app y con notificación', async () => {
    reminder.enabled = true;
    const progress = make();
    await progress.load();
    clock = at(9, 18, 59);
    expect(await progress.checkReminder()).toBe(false);
    clock = at(9, 19, 1);
    expect(await progress.checkReminder()).toBe(true);
    expect(progress.reminderVisible).toBe(true);
    expect(notify).toHaveBeenCalledTimes(1);
    expect(reminder.lastDay).toBe('2026-11-09');
    expect(await progress.checkReminder()).toBe(false);
  });

  it('no avisa si el objetivo ya está cumplido', async () => {
    reminder.enabled = true;
    await db.practiceDays.put({ day: '2026-11-09', ms: 21 * 60_000, sessions: 1 });
    const progress = make();
    await progress.load();
    clock = at(9, 20);
    expect(await progress.checkReminder()).toBe(false);
    expect(notify).not.toHaveBeenCalled();
  });
});

describe('GoalStrip', () => {
  it('dice el avance con texto y barra, y la racha', async () => {
    await db.practiceDays.bulkPut([
      { day: '2026-11-08', ms: 60_000, sessions: 1 },
      { day: '2026-11-09', ms: 5 * 60_000, sessions: 1 },
    ]);
    const progress = make();
    await progress.load();
    render(GoalStrip, { progress });
    expect(screen.getByTestId('goal-text')).toHaveTextContent('Hoy: 5 de 20 min');
    expect(screen.getByTestId('streak-text')).toHaveTextContent('Racha de 2 días');
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '5');
    expect(screen.getByTestId('goal-live')).toHaveTextContent('');
  });

  it('anuncia el objetivo cumplido con texto y marca', async () => {
    await db.practiceDays.put({ day: '2026-11-09', ms: 20 * 60_000, sessions: 1 });
    const progress = make();
    await progress.load();
    render(GoalStrip, { progress });
    expect(screen.getByTestId('goal-live')).toHaveTextContent('¡Objetivo de hoy cumplido!');
    expect(screen.getByTestId('goal-text')).toHaveTextContent('✓');
    expect(screen.getByTestId('goal-text')).toHaveTextContent('Objetivo de hoy cumplido');
  });

  it('sin objetivo solo cuenta los minutos', async () => {
    goal = 0;
    const progress = make();
    await progress.load();
    render(GoalStrip, { progress });
    expect(screen.queryByRole('progressbar')).toBeNull();
    expect(screen.getByTestId('goal-text')).toHaveTextContent('Hoy llevas 0 min');
  });
});

describe('ReminderPrompt', () => {
  it('se ve cuando toca avisar y se puede cerrar', async () => {
    reminder.enabled = true;
    const progress = make();
    await progress.load();
    clock = at(9, 20);
    await progress.checkReminder();
    render(ReminderPrompt, { progress });
    expect(screen.getByTestId('reminder-prompt')).toHaveTextContent('Hora de tu práctica');
    await fireEvent.click(screen.getByRole('button', { name: 'Cerrar' }));
    expect(screen.queryByTestId('reminder-prompt')).toBeNull();
  });
});

describe('GoalSettings', () => {
  beforeEach(async () => {
    await (await import('../../src/data/db')).db.settings.clear();
    settings.dailyGoalMinutes = 20;
    settings.reminderEnabled = false;
  });

  it('no pide permiso hasta que se activa el recordatorio', async () => {
    const request = vi.fn().mockResolvedValue('granted');
    vi.stubGlobal(
      'Notification',
      Object.assign(vi.fn(), { permission: 'default', requestPermission: request }),
    );
    try {
      const { ProgressState: Real } = await import('../../src/state/progress.svelte');
      const progress = new Real({
        repo: createDaysRepo(db),
        goalMinutes: () => settings.dailyGoalMinutes,
        reminder: () => ({ enabled: false, time: '19:00', lastDay: null, markShown: () => {} }),
      });
      render(GoalSettings, { progress });
      expect(request).not.toHaveBeenCalled();
      await fireEvent.click(screen.getByRole('switch', { name: 'Recordatorio' }));
      await vi.waitFor(() => expect(request).toHaveBeenCalledTimes(1));
      expect(settings.reminderEnabled).toBe(true);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('el objetivo se puede apagar y vuelve a 20 al encenderlo', async () => {
    render(GoalSettings, { progress: make() });
    await fireEvent.click(screen.getByRole('switch', { name: 'Objetivo diario' }));
    expect(settings.dailyGoalMinutes).toBe(0);
    expect(screen.queryByRole('switch', { name: 'Recordatorio' })).toBeNull();
    await fireEvent.click(screen.getByRole('switch', { name: 'Objetivo diario' }));
    expect(settings.dailyGoalMinutes).toBe(20);
  });
});
