import { describe, expect, it } from 'vitest';
import {
  DEFAULT_VALIDATION,
  FLUID_MODE,
  MAX_WINDOW_MS,
  MIN_WINDOW_MS,
  STRICT_MODE,
  clampWindow,
  harmonyOptions,
  modeOf,
} from '../../src/core/practice';

describe('modos de validación', () => {
  it('los preajustes fijan los dos ejes y conservan la ventana del usuario', () => {
    expect(modeOf('strict')).toEqual(STRICT_MODE);
    expect(modeOf('fluid', { windowMs: 220 })).toEqual({ ...FLUID_MODE, windowMs: 220 });
    expect(modeOf('strict', { advance: 'follow' }).advance).toBe('wait');
  });

  it('a medida combina los ejes como se pida', () => {
    expect(modeOf('custom', { advance: 'wait', harmony: 'loose' })).toEqual({
      preset: 'custom',
      advance: 'wait',
      harmony: 'loose',
      windowMs: 150,
    });
    expect(modeOf('custom')).toMatchObject({ advance: 'follow', harmony: 'loose' });
  });

  it('la ventana se limita a su rango', () => {
    expect(clampWindow(10)).toBe(MIN_WINDOW_MS);
    expect(clampWindow(9999)).toBe(MAX_WINDOW_MS);
    expect(clampWindow(Number.NaN)).toBe(150);
    expect(clampWindow(173.4)).toBe(173);
  });

  it('las notas exactas no admiten duplicados y respetan las tolerancias de base', () => {
    expect(harmonyOptions('loose', { ...DEFAULT_VALIDATION, octave: 'exact' })).toEqual(
      DEFAULT_VALIDATION,
    );
    expect(harmonyOptions('exact')).toEqual({ ...DEFAULT_VALIDATION, duplicates: 'strict' });
    expect(harmonyOptions('exact', { ...DEFAULT_VALIDATION, inversion: 'exact' })).toEqual({
      octave: 'any',
      duplicates: 'strict',
      inversion: 'exact',
    });
  });
});
