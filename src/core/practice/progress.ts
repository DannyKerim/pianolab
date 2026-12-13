/** Objetivo diario, racha de días y recordatorio (ADR 0032). Núcleo puro. */

/** Un día de práctica acumulada. */
export interface DayTotal {
  /** Día local en formato `AAAA-MM-DD`. */
  day: string;
  ms: number;
  sessions: number;
}

export const MIN_GOAL_MINUTES = 5;
export const MAX_GOAL_MINUTES = 120;
export const GOAL_STEP_MINUTES = 5;
export const DEFAULT_GOAL_MINUTES = 20;
export const DEFAULT_REMINDER_TIME = '19:00';

/** Tiempo máximo entre dos respuestas para contarlo como práctica seguida. */
export const MAX_GAP_MS = 60_000;
/** Silencio tras el cual la siguiente respuesta empieza una sesión nueva. */
export const SESSION_GAP_MS = 5 * 60_000;

const pad = (value: number) => String(value).padStart(2, '0');

/** Día natural local de un instante, como `AAAA-MM-DD`. */
export function dayKey(time: number): string {
  const date = new Date(time);
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** El día anterior o posterior (hora de mediodía: los cambios de hora no desplazan el día). */
export function shiftDay(day: string, offset: number): string {
  const [year, month, date] = day.split('-').map(Number) as [number, number, number];
  return dayKey(new Date(year, month - 1, date + offset, 12).getTime());
}

/**
 * Días naturales seguidos con práctica. Sigue viva si el último día con práctica es hoy o ayer:
 * hoy todavía puede completarse. Si el último fue anteayer o antes, vale 0.
 */
export function streakOf(days: readonly DayTotal[], today: string): number {
  const practiced = new Set(days.filter((d) => d.ms > 0 || d.sessions > 0).map((d) => d.day));
  let cursor = practiced.has(today) ? today : shiftDay(today, -1);
  let count = 0;
  while (practiced.has(cursor)) {
    count += 1;
    cursor = shiftDay(cursor, -1);
  }
  return count;
}

/** Racha más larga de la historia, para motivar sin que un día perdido borre el logro. */
export function longestStreak(days: readonly DayTotal[]): number {
  const keys = days
    .filter((d) => d.ms > 0 || d.sessions > 0)
    .map((d) => d.day)
    .sort();
  let best = 0;
  let run = 0;
  let previous: string | null = null;
  for (const key of keys) {
    run = previous !== null && shiftDay(previous, 1) === key ? run + 1 : 1;
    best = Math.max(best, run);
    previous = key;
  }
  return best;
}

export function clampGoal(minutes: number): number {
  if (!Number.isFinite(minutes) || minutes <= 0) return 0;
  const stepped = Math.round(minutes / GOAL_STEP_MINUTES) * GOAL_STEP_MINUTES;
  return Math.min(MAX_GOAL_MINUTES, Math.max(MIN_GOAL_MINUTES, stepped));
}

export interface GoalProgress {
  goalMinutes: number;
  /** Minutos practicados hoy, redondeados hacia abajo. */
  minutes: number;
  /** De 0 a 100, topado. */
  percent: number;
  reached: boolean;
  remainingMinutes: number;
}

export function goalProgress(todayMs: number, goalMinutes: number): GoalProgress {
  const minutes = Math.floor(todayMs / 60_000);
  if (goalMinutes <= 0) {
    return { goalMinutes: 0, minutes, percent: 0, reached: false, remainingMinutes: 0 };
  }
  return {
    goalMinutes,
    minutes,
    percent: Math.min(100, Math.floor((todayMs / (goalMinutes * 60_000)) * 100)),
    reached: todayMs >= goalMinutes * 60_000,
    remainingMinutes: Math.max(0, Math.ceil((goalMinutes * 60_000 - todayMs) / 60_000)),
  };
}

/**
 * Convierte las respuestas del Laboratorio en tiempo de práctica: el hueco entre dos respuestas
 * cuenta si es corto (pensar un acorde es practicar, irse a por un café no) y la primera
 * respuesta tras un silencio largo abre una sesión nueva.
 */
export class ActivityClock {
  #last: number | null = null;

  /** Registra una respuesta y devuelve el tiempo que suma y si abre una sesión nueva. */
  touch(now: number): { ms: number; newSession: boolean } {
    const last = this.#last;
    this.#last = now;
    if (last === null || now - last > SESSION_GAP_MS) return { ms: 0, newSession: true };
    const gap = now - last;
    return { ms: gap <= MAX_GAP_MS ? gap : 0, newSession: false };
  }

  reset(): void {
    this.#last = null;
  }
}

/** `HH:MM` válido, o la hora por defecto. */
export function normalizeTime(value: string): string {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(value) ? value : DEFAULT_REMINDER_TIME;
}

export interface ReminderInput {
  enabled: boolean;
  time: string;
  goalMinutes: number;
  now: number;
  todayMs: number;
  /** Día en que ya se avisó, para no repetirlo. */
  lastReminderDay: string | null;
}

/** Toca avisar: recordatorio activo, pasada la hora, objetivo sin cumplir y sin aviso hoy. */
export function reminderDue(input: ReminderInput): boolean {
  if (!input.enabled || input.goalMinutes <= 0) return false;
  const today = dayKey(input.now);
  if (input.lastReminderDay === today) return false;
  if (input.todayMs >= input.goalMinutes * 60_000) return false;
  const date = new Date(input.now);
  const [hour, minute] = normalizeTime(input.time).split(':').map(Number) as [number, number];
  return date.getHours() * 60 + date.getMinutes() >= hour * 60 + minute;
}
