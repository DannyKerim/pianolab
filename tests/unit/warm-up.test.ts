import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WARM_UP_DELAY_MS, warmUpAudio } from '../../src/state/warm-up';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

const engine = () => ({ prepare: vi.fn(async () => {}) });

describe('warmUpAudio', () => {
  it('no prepara el audio al montar', () => {
    const audio = engine();
    warmUpAudio(audio);
    expect(audio.prepare).not.toHaveBeenCalled();
  });

  it('prepara con el primer gesto del usuario y solo una vez', () => {
    const audio = engine();
    warmUpAudio(audio);
    window.dispatchEvent(new Event('pointerdown'));
    window.dispatchEvent(new Event('keydown'));
    vi.advanceTimersByTime(WARM_UP_DELAY_MS * 2);
    expect(audio.prepare).toHaveBeenCalledTimes(1);
  });

  it('si no hay gestos, prepara pasados unos segundos', () => {
    const audio = engine();
    warmUpAudio(audio);
    vi.advanceTimersByTime(WARM_UP_DELAY_MS - 1);
    expect(audio.prepare).not.toHaveBeenCalled();
    vi.advanceTimersByTime(2);
    expect(audio.prepare).toHaveBeenCalledTimes(1);
  });

  it('llamarla de nuevo con el mismo motor no repite el trabajo', () => {
    const audio = engine();
    warmUpAudio(audio);
    warmUpAudio(audio);
    window.dispatchEvent(new Event('pointerdown'));
    expect(audio.prepare).toHaveBeenCalledTimes(1);
  });

  it('un error al preparar no rompe la página', async () => {
    const audio = { prepare: vi.fn(async () => Promise.reject(new Error('sin red'))) };
    warmUpAudio(audio);
    window.dispatchEvent(new Event('keydown'));
    await vi.advanceTimersByTimeAsync(10);
    expect(audio.prepare).toHaveBeenCalledTimes(1);
  });
});
