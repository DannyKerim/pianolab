import { SvelteMap } from 'svelte/reactivity';
import {
  ActivityClock,
  dayKey,
  goalProgress,
  reminderDue,
  streakOf,
  type GoalProgress,
} from '../core/practice';
import { db } from '../data/db';
import { createDaysRepo, type DaysRepo, type PracticeDay } from '../data/days-repo';
import {
  notificationPermission,
  requestNotificationPermission,
  showLocalNotification,
  type NotificationPermissionState,
} from '../engines/notifications';
import { settings } from './settings.svelte';

/** Milisegundos acumulados en memoria antes de escribirlos en la base. */
const FLUSH_MS = 15_000;

export interface ProgressDeps {
  repo: DaysRepo;
  now?: () => number;
  goalMinutes: () => number;
  reminder: () => {
    enabled: boolean;
    time: string;
    lastDay: string | null;
    markShown: (day: string) => void;
  };
  notify?: (title: string, body: string) => Promise<boolean>;
}

/** Objetivo diario, racha y recordatorio (ADR 0032). */
export class ProgressState {
  readonly #deps: ProgressDeps;
  readonly #activity = new ActivityClock();
  days = new SvelteMap<string, PracticeDay>();
  loaded = $state(false);
  /** Instante de la última lectura del reloj, para que el día cambie a medianoche. */
  clock = $state(Date.now());
  /** El aviso del recordatorio está a la vista. */
  reminderVisible = $state(false);
  permission = $state<NotificationPermissionState>(notificationPermission());

  today = $derived(dayKey(this.clock));
  todayMs = $derived(this.days.get(this.today)?.ms ?? 0);
  streak = $derived(streakOf([...this.days.values()], this.today));

  #pending: { day: string; ms: number; sessions: number } | null = null;

  constructor(deps: ProgressDeps) {
    this.#deps = deps;
  }

  /** Avance del día frente al objetivo (lee los ajustes y el tiempo de hoy, así que es reactivo). */
  get goal(): GoalProgress {
    return goalProgress(this.todayMs, this.#deps.goalMinutes());
  }

  #now(): number {
    return this.#deps.now ? this.#deps.now() : Date.now();
  }

  async load(): Promise<void> {
    const stored = await this.#deps.repo.all();
    this.days.clear();
    for (const day of stored) this.days.set(day.day, day);
    this.clock = this.#now();
    this.loaded = true;
  }

  /** Suma tiempo y sesiones a un día, en memoria al momento. */
  #apply(day: string, ms: number, sessions: number): void {
    const current = this.days.get(day) ?? { day, ms: 0, sessions: 0 };
    this.days.set(day, { day, ms: current.ms + ms, sessions: current.sessions + sessions });
  }

  /** Una sesión del Escenario terminada: suma su duración al día en que empezó. */
  async addSession(startedAt: number, durationMs: number): Promise<void> {
    const day = dayKey(startedAt);
    const ms = Math.max(0, Math.round(durationMs));
    this.clock = this.#now();
    this.#apply(day, ms, 1);
    await this.#deps.repo.add(day, ms, 1);
  }

  /** El Laboratorio registra una respuesta (acierto o fallo): suma el tiempo desde la anterior. */
  touch(): void {
    const now = this.#now();
    this.clock = now;
    const { ms, newSession } = this.#activity.touch(now);
    if (ms === 0 && !newSession) return;
    const day = dayKey(now);
    if (this.#pending && this.#pending.day !== day) void this.flush();
    this.#apply(day, ms, newSession ? 1 : 0);
    this.#pending ??= { day, ms: 0, sessions: 0 };
    this.#pending.ms += ms;
    this.#pending.sessions += newSession ? 1 : 0;
    // Una sesión nueva se guarda al momento: así la racha no depende de que la pestaña siga abierta.
    if (newSession || this.#pending.ms >= FLUSH_MS) void this.flush();
  }

  /** Escribe en la base lo acumulado (al ocultar la pestaña, por ejemplo). */
  async flush(): Promise<void> {
    const pending = this.#pending;
    this.#pending = null;
    if (!pending || (pending.ms === 0 && pending.sessions === 0)) return;
    await this.#deps.repo.add(pending.day, pending.ms, pending.sessions);
  }

  /** Pausa la cuenta: la siguiente respuesta empieza una sesión nueva. */
  pause(): void {
    this.#activity.reset();
  }

  // ---------- Recordatorio ----------

  /** Comprueba si toca avisar. Llamar al abrir, al volver a la pestaña y cada minuto. */
  async checkReminder(): Promise<boolean> {
    const now = this.#now();
    this.clock = now;
    const reminder = this.#deps.reminder();
    const due = reminderDue({
      enabled: reminder.enabled,
      time: reminder.time,
      goalMinutes: this.#deps.goalMinutes(),
      now,
      todayMs: this.todayMs,
      lastReminderDay: reminder.lastDay,
    });
    if (!due) return false;
    reminder.markShown(dayKey(now));
    this.reminderVisible = true;
    const minutes = this.#deps.goalMinutes();
    await (this.#deps.notify ?? showLocalNotification)(
      'Hora de tu práctica',
      `Te faltan ${this.goal.remainingMinutes} min para tu objetivo de ${minutes} min.`,
    );
    return true;
  }

  dismissReminder(): void {
    this.reminderVisible = false;
  }

  /** Activa el recordatorio y pide el permiso de notificaciones (solo aquí). */
  async enableReminder(): Promise<void> {
    await settings.setReminderEnabled(true);
    this.permission = await requestNotificationPermission();
  }

  async disableReminder(): Promise<void> {
    await settings.setReminderEnabled(false);
    this.reminderVisible = false;
  }
}

export const progress = new ProgressState({
  repo: createDaysRepo(db),
  goalMinutes: () => settings.dailyGoalMinutes,
  reminder: () => ({
    enabled: settings.reminderEnabled,
    time: settings.reminderTime,
    lastDay: settings.lastReminderDay,
    markShown: (day) => void settings.setLastReminderDay(day),
  }),
});
