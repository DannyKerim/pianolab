import { describe, expect, it } from 'vitest';
import {
  BLACK_KEY_WIDTH,
  buildKeys,
  centeredStart,
  includeRange,
  countWhiteKeys,
  isBlackKey,
  visibleWhiteKeys,
} from '../../src/ui/components/keyboard-layout';

describe('keyboard-layout', () => {
  it('reconoce las teclas negras', () => {
    const blacks = [60, 61, 62, 63, 64, 65, 66, 67, 68, 69, 70, 71].filter(isBlackKey);
    expect(blacks).toEqual([61, 63, 66, 68, 70]);
  });

  it('cuenta 7 teclas blancas por octava', () => {
    expect(countWhiteKeys(60, 71)).toBe(7);
    expect(countWhiteKeys(36, 84)).toBe(29);
  });

  it('coloca las negras entre sus blancas vecinas', () => {
    const keys = buildKeys(60, 72);
    const cSharp = keys.find((key) => key.midi === 61)!;
    expect(cSharp.left).toBeCloseTo(1 - BLACK_KEY_WIDTH / 2);
    expect(cSharp.whiteIndex).toBe(0);
    expect(keys.find((key) => key.midi === 64)!.left).toBe(2);
    expect(keys.find((key) => key.midi === 72)!.left).toBe(7);
  });

  it('elige cuántas teclas blancas se ven según el ancho', () => {
    expect(visibleWhiteKeys(360, 29)).toBe(11);
    expect(visibleWhiteKeys(800, 29)).toBe(24);
    expect(visibleWhiteKeys(2000, 29)).toBe(29);
    expect(visibleWhiteKeys(0, 29)).toBe(11);
  });

  it('centra la ventana en las notas y respeta los bordes', () => {
    const keys = buildKeys(36, 84);
    const start = centeredStart(keys, [60, 64, 67], 11, 29);
    const middle = (keys.find((k) => k.midi === 64)!.left + 0.5) as number;
    expect(Math.abs(start + 5.5 - middle)).toBeLessThanOrEqual(1);
    expect(centeredStart(keys, [36], 11, 29)).toBe(0);
    expect(centeredStart(keys, [84], 11, 29)).toBe(18);
    expect(centeredStart(keys, [], 11, 29)).toBe(9);
  });
});

describe('includeRange', () => {
  const keys = buildKeys(36, 96);
  const total = countWhiteKeys(36, 96);

  it('deja la ventana como está si las notas ya se ven', () => {
    const start = centeredStart(keys, [60], 11, total);
    expect(includeRange(start, keys, [58, 60, 62], 11, total)).toBe(start);
  });

  it('la mueve lo justo si las notas quedan fuera, a un lado o a otro', () => {
    expect(includeRange(0, keys, [84], 11, total)).toBeGreaterThan(0);
    const moved = includeRange(20, keys, [48], 11, total);
    expect(moved).toBeLessThan(20);
    const key = keys.find((item) => item.midi === 48)!;
    expect(key.left).toBeGreaterThanOrEqual(moved);
  });

  it('si no caben todas a la vez, no la mueve; sin notas tampoco', () => {
    expect(includeRange(10, keys, [36, 96], 11, total)).toBe(10);
    expect(includeRange(10, keys, [], 11, total)).toBe(10);
  });
});
