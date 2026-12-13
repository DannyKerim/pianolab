import { describe, expect, it } from 'vitest';
import {
  ActivityClock,
  MAX_GAP_MS,
  SESSION_GAP_MS,
  clampGoal,
  dayKey,
  goalProgress,
  longestStreak,
  normalizeTime,
  reminderDue,
  shiftDay,
  streakOf,
} from '../../src/core/practice';

const day = (key: string, ms = 60_000, sessions = 1) => ({ day: key, ms, sessions });
const at = (y: number, m: number, d: number, h = 12, min = 0) =>
  new Date(y, m - 1, d, h, min).getTime();

describe('días', () => {
  it('dayKey usa el día local', () => {
    expect(dayKey(at(2026, 11, 9, 0, 5))).toBe('2026-11-09');
    expect(dayKey(at(2026, 11, 9, 23, 59))).toBe('2026-11-09');
  });

  it('shiftDay cruza meses y años', () => {
    expect(shiftDay('2026-03-01', -1)).toBe('2026-02-28');
    expect(shiftDay('2026-12-31', 1)).toBe('2027-01-01');
    expect(shiftDay('2024-03-01', -1)).toBe('2024-02-29');
  });
});

describe('racha', () => {
  it('cuenta días naturales seguidos hasta hoy', () => {
    const days = [day('2026-11-07'), day('2026-11-08'), day('2026-11-09')];
    expect(streakOf(days, '2026-11-09')).toBe(3);
  });

  it('sigue viva si hoy aún no se ha practicado pero ayer sí', () => {
    expect(streakOf([day('2026-11-07'), day('2026-11-08')], '2026-11-09')).toBe(2);
  });

  it('se rompe si el último día fue anteayer', () => {
    expect(streakOf([day('2026-11-06'), day('2026-11-07')], '2026-11-09')).toBe(0);
  });

  it('un hueco en medio solo cuenta el tramo final', () => {
    const days = [day('2026-11-04'), day('2026-11-05'), day('2026-11-08'), day('2026-11-09')];
    expect(streakOf(days, '2026-11-09')).toBe(2);
    expect(longestStreak(days)).toBe(2);
  });

  it('un día sin tiempo ni sesiones no cuenta', () => {
    expect(streakOf([day('2026-11-09', 0, 0)], '2026-11-09')).toBe(0);
  });

  it('una sesión sin tiempo medido basta para el día', () => {
    expect(streakOf([day('2026-11-09', 0, 1)], '2026-11-09')).toBe(1);
  });

  it('sin días la racha es 0', () => {
    expect(streakOf([], '2026-11-09')).toBe(0);
    expect(longestStreak([])).toBe(0);
  });
});

describe('objetivo', () => {
  it('ajusta a pasos de 5 y a los límites; 0 lo desactiva', () => {
    expect(clampGoal(20)).toBe(20);
    expect(clampGoal(22)).toBe(20);
    expect(clampGoal(23)).toBe(25);
    expect(clampGoal(1)).toBe(5);
    expect(clampGoal(500)).toBe(120);
    expect(clampGoal(0)).toBe(0);
    expect(clampGoal(Number.NaN)).toBe(0);
  });

  it('calcula el avance del día', () => {
    expect(goalProgress(5 * 60_000, 20)).toMatchObject({
      minutes: 5,
      percent: 25,
      reached: false,
      remainingMinutes: 15,
    });
    expect(goalProgress(25 * 60_000, 20)).toMatchObject({ percent: 100, reached: true });
    expect(goalProgress(10_000, 0)).toMatchObject({ reached: false, goalMinutes: 0 });
  });
});

describe('ActivityClock', () => {
  it('la primera respuesta abre sesión y no suma', () => {
    const clock = new ActivityClock();
    expect(clock.touch(1000)).toEqual({ ms: 0, newSession: true });
  });

  it('suma el hueco si es corto', () => {
    const clock = new ActivityClock();
    clock.touch(0);
    expect(clock.touch(8000)).toEqual({ ms: 8000, newSession: false });
  });

  it('no suma un hueco largo pero sigue en la misma sesión', () => {
    const clock = new ActivityClock();
    clock.touch(0);
    expect(clock.touch(MAX_GAP_MS + 1)).toEqual({ ms: 0, newSession: false });
  });

  it('tras un silencio largo empieza una sesión nueva', () => {
    const clock = new ActivityClock();
    clock.touch(0);
    expect(clock.touch(SESSION_GAP_MS + 1)).toEqual({ ms: 0, newSession: true });
  });
});

describe('recordatorio', () => {
  const base = {
    enabled: true,
    time: '19:00',
    goalMinutes: 20,
    todayMs: 0,
    lastReminderDay: null,
  };

  it('avisa pasada la hora con el objetivo sin cumplir', () => {
    expect(reminderDue({ ...base, now: at(2026, 11, 9, 19, 0) })).toBe(true);
    expect(reminderDue({ ...base, now: at(2026, 11, 9, 18, 59) })).toBe(false);
  });

  it('no avisa dos veces el mismo día', () => {
    expect(reminderDue({ ...base, now: at(2026, 11, 9, 20), lastReminderDay: '2026-11-09' })).toBe(
      false,
    );
    expect(reminderDue({ ...base, now: at(2026, 11, 9, 20), lastReminderDay: '2026-11-08' })).toBe(
      true,
    );
  });

  it('no avisa con el objetivo cumplido, el recordatorio apagado o sin objetivo', () => {
    const now = at(2026, 11, 9, 20);
    expect(reminderDue({ ...base, now, todayMs: 20 * 60_000 })).toBe(false);
    expect(reminderDue({ ...base, now, enabled: false })).toBe(false);
    expect(reminderDue({ ...base, now, goalMinutes: 0 })).toBe(false);
  });

  it('una hora inválida vuelve a las 19:00', () => {
    expect(normalizeTime('25:00')).toBe('19:00');
    expect(normalizeTime('07:30')).toBe('07:30');
  });
});
