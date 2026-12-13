import { describe, expect, it } from 'vitest';
import { DEFAULT_PASS_RAMP, nextPassPercent, passAccuracy, passBpm } from '../../src/core/practice';

describe('rampa por pasadas', () => {
  it('empieza al 60 % y sube un 5 % tras cada pasada por encima del umbral', () => {
    const ramp = DEFAULT_PASS_RAMP;
    let percent = ramp.start;
    const accuracies = [0.95, 0.9, 0.6, 1, 1];
    const path = accuracies.map((accuracy) => (percent = nextPassPercent(percent, accuracy, ramp)));
    expect(path).toEqual([65, 70, 70, 75, 80]);
  });

  it('el umbral y el paso son configurables', () => {
    const ramp = { start: 50, step: 10, threshold: 0.8 };
    expect(nextPassPercent(50, 0.8, ramp)).toBe(60);
    expect(nextPassPercent(50, 0.79, ramp)).toBe(50);
  });

  it('no baja de la base elegida ni pasa del 100 %', () => {
    const ramp = { start: 70, step: 5, threshold: 0.9 };
    expect(nextPassPercent(60, 0, ramp)).toBe(70);
    expect(nextPassPercent(98, 1, ramp)).toBe(100);
    expect(nextPassPercent(100, 1, ramp)).toBe(100);
  });

  it('la precisión de la pasada cuenta los parciales a mitad', () => {
    expect(passAccuracy(['ok', 'ok', 'partial', 'error'])).toBe(0.625);
    expect(passAccuracy([])).toBe(0);
    expect(passBpm(100, 65)).toBe(65);
    expect(passBpm(93, 60)).toBe(56);
  });
});
