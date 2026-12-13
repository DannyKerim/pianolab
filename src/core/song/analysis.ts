import { ALL_KEYS, analyzeChord, type Key, type KeyChord } from '../theory/keys';
import { pitchClassOf } from '../theory/notes';
import type { ChordQuality } from '../theory/types';
import type { ChordEvent, Song } from './types';

export interface KeyScore {
  key: Key;
  score: number;
}

export interface DetectedKey {
  key: Key;
  /** De 0 a 1: la ventaja de la mejor tonalidad sobre la segunda. */
  confidence: number;
}

/** Cuánto pesa un acorde dentro de una tonalidad: diatónico entero, con séptima propia o prestado. */
function fit(key: Key, entry: KeyChord): number {
  if (entry.shift !== 0) return 0;
  if (entry.chord.quality === 'dominant7' && !entry.diatonic && entry.tone === 'borrowed') {
    // Dominante secundaria (A7 en Sol mayor): resuelve a un grado de la escala.
    const target = (entry.chord.rootPitchClass + 5) % 12;
    if (key.scale.some((note) => pitchClassOf(note) === target)) return SECONDARY_DOMINANT;
  }
  if (entry.diatonic) return 1;
  // Triada de la escala con otra séptima (I7, IV7) o dominante de la armónica menor (V, vii°).
  if (entry.tone !== 'borrowed') return 0.7;
  return key.mode === 'minor' && entry.function === 'dominant' ? 0.7 : 0.2;
}

/** Desempates sobre un encaje medio de 0 a 1: el primer acorde pesa más que el último (un final en V es habitual). */
const FIRST_BONUS = 0.08;
const LAST_BONUS = 0.06;
const CADENCE_BONUS = 0.06;
const SECONDARY_DOMINANT = 0.5;

/**
 * Tonalidades ordenadas de la que mejor explica los acordes a la que peor. Cada acorde suma según
 * su encaje en la escala, ponderado por su duración; el primero y el último acorde sobre la tónica
 * y las cadencias V a I desempatan entre una tonalidad y su relativa (Do mayor y La menor).
 */
export function rankKeys(events: readonly ChordEvent[]): KeyScore[] {
  const chords = events.filter((event) => event.chord !== null);
  if (chords.length === 0) return [];
  const weights = new Map<string, { event: ChordEvent; beats: number }>();
  for (const event of chords) {
    const id = `${event.chord?.rootPitchClass}-${event.chord?.quality as ChordQuality}`;
    const entry = weights.get(id);
    if (entry) entry.beats += event.beats;
    else weights.set(id, { event, beats: event.beats });
  }
  const first = chords[0]?.chord?.rootPitchClass;
  const last = chords.at(-1)?.chord?.rootPitchClass;
  const total = chords.reduce((sum, event) => sum + event.beats, 0);

  return ALL_KEYS.map((key) => {
    let score = 0;
    for (const { event, beats } of weights.values()) {
      score +=
        fit(
          key,
          analyzeChord(key, { ...(event.chord as NonNullable<ChordEvent['chord']>), bass: null }),
        ) * beats;
    }
    score /= total;
    if (first === key.tonicPitchClass) score += FIRST_BONUS;
    if (last === key.tonicPitchClass) score += LAST_BONUS;
    let cadences = 0;
    for (let index = 0; index + 1 < chords.length; index++) {
      const from = chords[index]?.chord?.rootPitchClass as number;
      const to = chords[index + 1]?.chord?.rootPitchClass as number;
      if (to === key.tonicPitchClass && (from - to + 12) % 12 === 7) cadences++;
    }
    score += (CADENCE_BONUS * Math.min(cadences, 4)) / 4;
    return { key, score };
  }).sort((a, b) => b.score - a.score);
}

/** La tonalidad que mejor encaja con los acordes, o null si la canción no tiene ninguno. */
export function detectKey(events: readonly ChordEvent[]): DetectedKey | null {
  const ranking = rankKeys(events);
  const best = ranking[0];
  const second = ranking[1];
  if (!best) return null;
  return {
    key: best.key,
    confidence:
      second && best.score > 0 ? Math.max(0, (best.score - second.score) / best.score) : 1,
  };
}

export interface ResolvedKey {
  key: Key;
  /** Verdadero si la canción no la indicaba y se dedujo de los acordes. */
  detected: boolean;
}

/** La tonalidad escrita en la canción o, si no la hay, la que se deduce de sus acordes. */
export function resolveKey(song: Song): ResolvedKey | null {
  if (song.key) return { key: song.key, detected: false };
  const detected = detectKey(song.events);
  return detected ? { key: detected.key, detected: true } : null;
}

/** Grado, número romano y función de cada acorde de la canción en la tonalidad (null en silencios). */
export function analyzeSong(song: Song, key: Key): (KeyChord | null)[] {
  return song.events.map((event) => (event.chord ? analyzeChord(key, event.chord) : null));
}
