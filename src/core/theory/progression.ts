import { analyzeChord, buildKey, chordOnDegree, relativeKey } from './keys';
import type { Degree, Key, KeyChord, KeyMode } from './keys';
import type { ChordQuality } from './types';

/** Un acorde de una progresión escrito como grado de la escala, sin tonalidad concreta. */
export interface ProgressionStep {
  degree: Degree;
  quality: ChordQuality;
  /** Duración en pulsos. */
  beats: number;
  /** Alteración de la raíz respecto al grado de la escala (acordes prestados). */
  shift?: -1 | 0 | 1;
}

/** Lo mínimo que hace falta para sacar una progresión de la biblioteca a una tonalidad. */
export interface ProgressionShape {
  /** Modo en el que está escrita: sus grados se miden contra esa escala. */
  mode: KeyMode;
  steps: readonly ProgressionStep[];
}

export interface ProgressionChord extends KeyChord {
  beats: number;
}

/**
 * Traslada la progresión a una tonalidad. Si la tonalidad tiene el mismo modo en el que está
 * escrita, los grados caen donde dicen. Si no, se usan las mismas notas de la relativa (la de la
 * misma armadura), de modo que "I-V-vi-IV" en La menor suena Do-Sol-Lam-Fa. Los números romanos
 * del resultado se miden siempre contra la tonalidad pedida.
 */
export function realizeProgression(shape: ProgressionShape, key: Key): ProgressionChord[] {
  const source = key.mode === shape.mode ? key : relativeKey(key);
  return shape.steps.map((step) => {
    const { chord } = chordOnDegree(source, step);
    return { ...analyzeChord(key, chord), beats: step.beats };
  });
}

/** Pulso en el que empieza cada paso. */
export function stepStartBeats(steps: readonly { beats: number }[]): number[] {
  let beat = 0;
  return steps.map((step) => {
    const start = beat;
    beat += step.beats;
    return start;
  });
}

export function totalBeats(steps: readonly { beats: number }[]): number {
  return steps.reduce((sum, step) => sum + step.beats, 0);
}

/** La progresión con números romanos, medidos contra su propio modo: "I - vi - IV - V". */
export function progressionNumerals(shape: ProgressionShape): string {
  const key = shape.mode === 'major' ? buildKey(0, 'major') : buildKey(9, 'minor');
  return shape.steps.map((step) => chordOnDegree(key, step).numeral).join(' - ');
}
