import { DEFAULT_VALIDATION, type ValidationOptions } from './validator';

/**
 * Modos de validación del Escenario (apartado 7, Fase 6): dos ejes y dos preajustes. Núcleo puro.
 *
 * - Avance (rigor temporal): `wait` espera en cada acorde hasta que se toca bien; `follow` sigue
 *   al tempo pase lo que pase y acepta el acorde dentro de una ventana alrededor de su inicio.
 * - Notas (rigor armónico): `exact` pide las notas del acorde sin duplicar ninguna (el bajo
 *   escrito, como siempre); `loose` admite cualquier inversión, octava y duplicación.
 */
export type Advance = 'wait' | 'follow';
export type Harmony = 'exact' | 'loose';
export type ModePreset = 'strict' | 'fluid' | 'custom';

export interface PracticeMode {
  preset: ModePreset;
  advance: Advance;
  harmony: Harmony;
  /** Ventana de aceptación en ms a cada lado del inicio del acorde (solo con `follow`). */
  windowMs: number;
}

export const DEFAULT_WINDOW_MS = 150;
export const MIN_WINDOW_MS = 50;
export const MAX_WINDOW_MS = 400;

export const STRICT_MODE: PracticeMode = {
  preset: 'strict',
  advance: 'wait',
  harmony: 'exact',
  windowMs: DEFAULT_WINDOW_MS,
};

export const FLUID_MODE: PracticeMode = {
  preset: 'fluid',
  advance: 'follow',
  harmony: 'loose',
  windowMs: DEFAULT_WINDOW_MS,
};

export function clampWindow(ms: number): number {
  if (!Number.isFinite(ms)) return DEFAULT_WINDOW_MS;
  return Math.min(MAX_WINDOW_MS, Math.max(MIN_WINDOW_MS, Math.round(ms)));
}

/**
 * El modo de un preajuste. El personalizado toma los ejes de `custom` (o los del modo fluido si
 * faltan); la ventana se conserva en todos, porque es del usuario.
 */
export function modeOf(preset: ModePreset, custom: Partial<PracticeMode> = {}): PracticeMode {
  const windowMs = clampWindow(custom.windowMs ?? DEFAULT_WINDOW_MS);
  if (preset === 'strict') return { ...STRICT_MODE, windowMs };
  if (preset === 'fluid') return { ...FLUID_MODE, windowMs };
  return {
    preset: 'custom',
    advance: custom.advance ?? FLUID_MODE.advance,
    harmony: custom.harmony ?? FLUID_MODE.harmony,
    windowMs,
  };
}

/**
 * Tolerancias del validador para un rigor armónico. El exacto parte de las de Ajustes (octava e
 * inversión) y no admite duplicar notas; el flexible las abre todas.
 */
export function harmonyOptions(
  harmony: Harmony,
  base: ValidationOptions = DEFAULT_VALIDATION,
): ValidationOptions {
  return harmony === 'exact' ? { ...base, duplicates: 'strict' } : { ...DEFAULT_VALIDATION };
}
