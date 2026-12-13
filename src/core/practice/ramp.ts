/**
 * Rampa de tempo por pasadas (Fase 6, #60). Núcleo puro. Se empieza a un porcentaje del tempo
 * elegido y, tras cada pasada con una precisión igual o mayor que el umbral, se sube un paso. Si la
 * pasada no llega, se repite al mismo tempo: nunca baja del porcentaje de partida ni pasa del 100 %.
 */

export type RampMode = 'off' | 'continuous' | 'passes';

export interface PassRamp {
  /** Porcentaje del tempo con que se empieza. */
  start: number;
  /** Puntos de porcentaje que sube tras una pasada buena. */
  step: number;
  /** Precisión mínima de la pasada para subir, de 0 a 1. */
  threshold: number;
}

export const DEFAULT_PASS_RAMP: PassRamp = { start: 60, step: 5, threshold: 0.9 };
export const PASS_START_PERCENTS = [40, 50, 60, 70, 80, 90] as const;
export const PASS_STEPS = [2, 5, 10] as const;
export const PASS_THRESHOLDS = [0.7, 0.8, 0.9, 0.95, 1] as const;

/** Lo que mide la pasada para decidir si sube: aciertos y parciales a mitad (como la precisión). */
export function passAccuracy(statuses: readonly string[]): number {
  if (statuses.length === 0) return 0;
  const credit = statuses.reduce(
    (sum, status) => sum + (status === 'ok' ? 1 : status === 'partial' ? 0.5 : 0),
    0,
  );
  return credit / statuses.length;
}

/** Porcentaje de la pasada siguiente. */
export function nextPassPercent(current: number, accuracy: number, ramp: PassRamp): number {
  const base = Math.max(ramp.start, current);
  // Un margen mínimo evita que 0,9 calculado como 0,8999… no llegue al umbral.
  if (accuracy + 1e-9 < ramp.threshold) return Math.min(100, base);
  return Math.min(100, base + ramp.step);
}

/** Tempo de una pasada en BPM, redondeado. */
export function passBpm(tempo: number, percent: number): number {
  return Math.max(1, Math.round((tempo * percent) / 100));
}
