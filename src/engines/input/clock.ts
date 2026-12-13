/** Reloj de las entradas: milisegundos en la línea de tiempo de `performance.now()` (ADR 0008). */
export interface InputClock {
  now(): number;
}

export const performanceClock: InputClock = { now: () => performance.now() };

/** Par de instantes simultáneos, como el que devuelve `AudioContext.getOutputTimestamp()`. */
export interface ClockPair {
  /** Segundos del contexto de audio. */
  contextTime: number;
  /** Milisegundos de `performance.now()`. */
  performanceTime: number;
}

/** Convierte un instante del contexto de audio a milisegundos de `performance.now()`. */
export function audioToPerformanceMs(contextTime: number, base: ClockPair): number {
  return base.performanceTime + (contextTime - base.contextTime) * 1000;
}

/** Operación inversa: de `performance.now()` a segundos del contexto de audio. */
export function performanceToAudioTime(performanceMs: number, base: ClockPair): number {
  return base.contextTime + (performanceMs - base.performanceTime) / 1000;
}

interface TimestampedContext {
  getOutputTimestamp(): { contextTime?: number; performanceTime?: number };
}

/** Une los dos relojes. Se vuelve a medir con `sync()` si el contexto se suspende y se reanuda. */
export class AudioClockBridge {
  #context: TimestampedContext;
  #base: ClockPair | null = null;

  constructor(context: TimestampedContext) {
    this.#context = context;
  }

  /** Toma un par nuevo. Devuelve false si el contexto aún no lo ofrece (no ha empezado a sonar). */
  sync(): boolean {
    const { contextTime, performanceTime } = this.#context.getOutputTimestamp();
    if (!contextTime || !performanceTime) return false;
    this.#base = { contextTime, performanceTime };
    return true;
  }

  toPerformanceMs(contextTime: number): number | null {
    return this.#base ? audioToPerformanceMs(contextTime, this.#base) : null;
  }

  toAudioTime(performanceMs: number): number | null {
    return this.#base ? performanceToAudioTime(performanceMs, this.#base) : null;
  }
}
