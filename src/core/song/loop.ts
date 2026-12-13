import type { Song } from './types';

/** Rango de pulsos de la canción: [from, to). */
export interface BeatRange {
  from: number;
  to: number;
}

/** Los pulsos de una sección entera, o null si no existe. */
export function loopOfSection(song: Song, section: number): BeatRange | null {
  const found = song.sections[section];
  return found ? { from: found.startBeat, to: found.startBeat + found.beats } : null;
}

/**
 * Los pulsos de los compases `from` a `to` (ambos incluidos, desde 0). Si vienen al revés se
 * ordenan y si se salen de la canción se recortan. Null si no queda ningún compás.
 */
export function loopOfBars(song: Song, from: number, to: number): BeatRange | null {
  if (song.bars.length === 0) return null;
  const last = song.bars.length - 1;
  const first = Math.min(last, Math.max(0, Math.min(Math.trunc(from), Math.trunc(to))));
  const end = Math.min(last, Math.max(0, Math.max(Math.trunc(from), Math.trunc(to))));
  const start = song.bars[first];
  const stop = song.bars[end];
  if (!start || !stop) return null;
  return { from: start.startBeat, to: stop.startBeat + stop.beats };
}

/** Compás (desde 0) en que cae un pulso, o -1 si está fuera de la canción. */
export function barAtBeat(song: Song, beat: number): number {
  if (beat < 0 || beat >= song.totalBeats) return -1;
  let low = 0;
  let high = song.bars.length - 1;
  while (low < high) {
    const mid = (low + high + 1) >> 1;
    if ((song.bars[mid] as Song['bars'][number]).startBeat <= beat) low = mid;
    else high = mid - 1;
  }
  return low;
}

/** Posición del acorde que suena en un pulso, o -1. Los silencios cuentan: tienen su propio evento. */
export function eventAtBeat(song: Song, beat: number): number {
  if (beat < 0 || beat >= song.totalBeats || song.events.length === 0) return -1;
  let low = 0;
  let high = song.events.length - 1;
  while (low < high) {
    const mid = (low + high + 1) >> 1;
    if ((song.events[mid] as Song['events'][number]).startBeat <= beat + 1e-9) low = mid;
    else high = mid - 1;
  }
  return low;
}

/**
 * Posición del evento de una lista que suena en un pulso (la lista puede ser la de una mano), o
 * -1 si el pulso cae fuera. Los eventos están ordenados por pulso de inicio.
 */
export function eventIndexIn(
  events: readonly { startBeat: number; beats: number }[],
  beat: number,
): number {
  const first = events[0];
  const last = events.at(-1);
  if (!first || !last || beat < first.startBeat - 1e-9 || beat >= last.startBeat + last.beats) {
    return -1;
  }
  let low = 0;
  let high = events.length - 1;
  while (low < high) {
    const mid = (low + high + 1) >> 1;
    if ((events[mid] as { startBeat: number }).startBeat <= beat + 1e-9) low = mid;
    else high = mid - 1;
  }
  return low;
}
