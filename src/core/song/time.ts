import type { TimeSignature } from './types';

export const DEFAULT_TIME: TimeSignature = { numerator: 4, denominator: 4 };
export const DEFAULT_TEMPO = 100;
export const MIN_TEMPO = 30;
export const MAX_TEMPO = 300;

/** "6/8" en una métrica, o null si no es válida (numerador de 1 a 16, denominador 2, 4, 8 o 16). */
export function parseTimeSignature(text: string): TimeSignature | null {
  const match = /^\s*(\d{1,2})\s*\/\s*(\d{1,2})\s*$/.exec(text);
  if (!match) return null;
  const numerator = Number(match[1]);
  const denominator = Number(match[2]);
  if (numerator < 1 || numerator > 16 || ![2, 4, 8, 16].includes(denominator)) return null;
  return { numerator, denominator };
}

export function timeText(time: TimeSignature): string {
  return `${time.numerator}/${time.denominator}`;
}

/**
 * Pulsos de un compás. En 6/8, 9/8 y 12/8 el pulso es la negra con puntillo (2, 3 y 4 por compás);
 * en el resto, el numerador (ADR 0016).
 */
export function beatsPerBar(time: TimeSignature): number {
  const compound = time.denominator === 8 && time.numerator >= 6 && time.numerator % 3 === 0;
  return compound ? time.numerator / 3 : time.numerator;
}

/**
 * Reparte un compás entre `count` acordes. Si caben en pulsos enteros se usan, con el resto para
 * los primeros (3 acordes en 4 pulsos: 2, 1 y 1); si hay más acordes que pulsos, fracciones iguales.
 */
export function splitBeats(count: number, beats: number): number[] {
  if (count <= 0) return [];
  if (count === 1) return [beats];
  if (count > beats || !Number.isInteger(beats))
    return Array.from({ length: count }, () => beats / count);
  const base = Math.floor(beats / count);
  const extra = beats % count;
  return Array.from({ length: count }, (_, index) => base + (index < extra ? 1 : 0));
}
