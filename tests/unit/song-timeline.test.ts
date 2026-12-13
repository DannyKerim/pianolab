import { describe, expect, it } from 'vitest';
import { Timeline } from '../../src/core/song';

describe('Timeline con tempo constante', () => {
  const timeline = new Timeline(0, 10, 120);

  it('un pulso dura 60 / bpm segundos', () => {
    expect(timeline.timeAt(0)).toBe(10);
    expect(timeline.timeAt(4)).toBe(12);
    expect(timeline.timeAt(1.5)).toBeCloseTo(10.75, 12);
    expect(timeline.bpmAt(100)).toBe(120);
  });

  it('beatAt es la inversa de timeAt', () => {
    for (const beat of [0, 0.25, 1, 7.5, 321]) {
      expect(timeline.beatAt(timeline.timeAt(beat))).toBeCloseTo(beat, 9);
    }
  });

  it('extrapola antes del anclaje', () => {
    expect(timeline.timeAt(-2)).toBe(9);
    expect(timeline.beatAt(9)).toBe(-2);
  });
});

describe('Timeline con rampa', () => {
  const ramp = new Timeline(4, 2, 60, { toBpm: 120, beats: 32 });

  it('el tempo sube linealmente con el pulso y después se queda', () => {
    expect(ramp.bpmAt(4)).toBe(60);
    expect(ramp.bpmAt(20)).toBe(90);
    expect(ramp.bpmAt(36)).toBe(120);
    expect(ramp.bpmAt(500)).toBe(120);
    expect(ramp.bpmAt(0)).toBe(60);
  });

  it('el tiempo es la integral de 60 / bpm y es continuo al acabar la rampa', () => {
    // ∫ 60 / (60 + 1.875 b) db de 0 a 32 = 32 · ln 2 / 1.875
    const duration = (60 * Math.log(2)) / 1.875;
    expect(ramp.rampSeconds).toBeCloseTo(duration, 9);
    expect(ramp.timeAt(36)).toBeCloseTo(2 + duration, 9);
    expect(ramp.timeAt(37)).toBeCloseTo(2 + duration + 0.5, 9);
    const eps = 1e-6;
    expect(ramp.timeAt(36 + eps) - ramp.timeAt(36 - eps)).toBeCloseTo(2 * eps * 0.5, 9);
  });

  it('no tiene saltos: la duración de cada pulso cambia poco entre pulsos vecinos', () => {
    let previous = ramp.timeAt(5) - ramp.timeAt(4);
    for (let beat = 5; beat < 80; beat++) {
      const length = ramp.timeAt(beat + 1) - ramp.timeAt(beat);
      expect(Math.abs(length - previous)).toBeLessThan(0.03);
      expect(length).toBeGreaterThan(0.49);
      expect(length).toBeLessThan(1.01);
      previous = length;
    }
  });

  it('beatAt es la inversa de timeAt dentro y fuera de la rampa', () => {
    for (const beat of [4, 4.5, 10, 20.25, 35.9, 36, 40, 200]) {
      expect(ramp.beatAt(ramp.timeAt(beat))).toBeCloseTo(beat, 8);
    }
  });

  it('una rampa a la baja también cuadra', () => {
    const down = new Timeline(0, 0, 120, { toBpm: 60, beats: 16 });
    expect(down.bpmAt(8)).toBe(90);
    for (const beat of [1, 8, 16, 30]) expect(down.beatAt(down.timeAt(beat))).toBeCloseTo(beat, 8);
    expect(down.timeAt(1) - down.timeAt(0)).toBeGreaterThan(0.5);
  });

  it('una rampa sin cambio de tempo es constante', () => {
    const flat = new Timeline(0, 0, 100, { toBpm: 100, beats: 8 });
    expect(flat.ramp).toBeNull();
    expect(flat.timeAt(10)).toBeCloseTo(6, 12);
  });
});

describe('Timeline.retempo y rampFrom', () => {
  it('cambia el tempo sin hueco ni solape', () => {
    const before = new Timeline(0, 0, 100);
    const after = before.retempo(8, 150);
    expect(after.timeAt(8)).toBe(before.timeAt(8));
    expect(after.timeAt(9) - after.timeAt(8)).toBeCloseTo(0.4, 12);
  });

  it('arranca una rampa desde el tempo del pulso', () => {
    const base = new Timeline(0, 1, 60);
    const ramp = base.rampFrom(4, { toBpm: 90, beats: 8 });
    expect(ramp.bpm).toBe(60);
    expect(ramp.timeAt(4)).toBe(base.timeAt(4));
    expect(ramp.bpmAt(12)).toBe(90);
  });
});
