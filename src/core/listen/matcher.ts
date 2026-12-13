import { buildChord, CHORD_QUALITIES } from '../theory/chords';
import type { Chord, ChordQuality } from '../theory/types';
import { chordTemplate, cosine, DEFAULT_HARMONICS } from './templates';

/** Una hipótesis: un acorde completo o un acorde incompleto (le falta una nota). */
export interface Hypothesis {
  /** Clases de nota que suenan en la hipótesis. */
  pitchClasses: number[];
  /** Acorde del que sale. */
  chord: Chord;
  /** Sus notas están todas en el acorde esperado: es ese acorde con alguna nota de menos. */
  partial: boolean;
}

export interface MatchParams {
  /** Similitud coseno mínima con la plantilla esperada. */
  threshold: number;
  /** Ventaja mínima sobre el mejor rival completo. */
  margin: number;
  /**
   * Ventaja mínima sobre el propio acorde con una nota de menos. Es mayor que `margin` porque la
   * quinta y la tercera ya suenan como armónicos de la raíz: sin ella se daría por bueno un
   * acorde incompleto.
   */
  partialMargin: number;
  harmonics: readonly number[];
}

export const DEFAULT_MATCH: MatchParams = {
  threshold: 0.8,
  margin: 0.01,
  partialMargin: 0.04,
  harmonics: DEFAULT_HARMONICS,
};

export interface MatchResult {
  accepted: boolean;
  similarity: number;
  /** Similitud del esperado menos la del mejor rival (negativa si gana un rival). */
  margin: number;
  /** La hipótesis que mejor encaja (el esperado u otra). */
  best: Hypothesis;
  bestSimilarity: number;
  /** El mejor rival del esperado. */
  rival: Hypothesis | null;
  rivalSimilarity: number;
}

const key = (pcs: readonly number[]) => [...pcs].sort((a, b) => a - b).join(',');

export function pitchClassesOf(chord: Chord): number[] {
  const set = new Set(chord.notes.map((note) => note.pitchClass));
  if (chord.bass) set.add(chord.bass.pitchClass);
  return [...set].sort((a, b) => a - b);
}

let allChords: Chord[] | null = null;
/** Todos los acordes de la app: 12 raíces por calidad. */
function catalogue(): Chord[] {
  allChords ??= CHORD_QUALITIES.flatMap((quality: ChordQuality) =>
    Array.from({ length: 12 }, (_, root) => buildChord(root, quality)),
  );
  return allChords;
}

/**
 * Rivales de un acorde (apartado 5.2): misma raíz con otra calidad, acordes que comparten al menos
 * dos notas (el relativo entre ellos) y el propio acorde con una nota de menos, para no dar por
 * bueno un acorde incompleto.
 */
export function rivalsOf(target: Chord): Hypothesis[] {
  const own = pitchClassesOf(target);
  const ownKey = key(own);
  const seen = new Set<string>([ownKey]);
  const rivals: Hypothesis[] = [];
  for (const chord of catalogue()) {
    const pcs = pitchClassesOf(chord);
    const k = key(pcs);
    if (seen.has(k)) continue;
    const shared = pcs.filter((pc) => own.includes(pc)).length;
    if (chord.rootPitchClass === target.rootPitchClass || shared >= 2) {
      seen.add(k);
      // Un rival contenido en el acorde (Mi disminuido dentro de Do7) es el acorde incompleto.
      rivals.push({ pitchClasses: pcs, chord, partial: shared === pcs.length });
    }
  }
  if (own.length >= 3) {
    for (const dropped of own) {
      const pcs = own.filter((pc) => pc !== dropped);
      const k = key(pcs);
      if (seen.has(k)) continue;
      seen.add(k);
      rivals.push({ pitchClasses: pcs, chord: target, partial: true });
    }
  }
  return rivals;
}

/** Plantillas en caché por conjunto de clases y pesos de armónicos. */
class TemplateCache {
  #harmonics: readonly number[] = [];
  #cache = new Map<string, Float32Array>();

  get(pcs: readonly number[], harmonics: readonly number[]): Float32Array {
    if (harmonics !== this.#harmonics) {
      this.#cache.clear();
      this.#harmonics = harmonics;
    }
    const k = key(pcs);
    let template = this.#cache.get(k);
    if (!template) {
      template = chordTemplate(pcs, harmonics);
      this.#cache.set(k, template);
    }
    return template;
  }
}

const templates = new TemplateCache();
const rivalCache = new Map<string, Hypothesis[]>();

function cachedRivals(chord: Chord): Hypothesis[] {
  const k = `${chord.rootPitchClass}:${chord.quality}:${chord.bass?.pitchClass ?? ''}`;
  let rivals = rivalCache.get(k);
  if (!rivals) {
    rivals = rivalsOf(chord);
    rivalCache.set(k, rivals);
  }
  return rivals;
}

/**
 * Verifica la hipótesis: la similitud coseno del cromagrama con la plantilla esperada debe superar
 * el umbral y ganar al mejor rival por el margen (apartado 5.2).
 */
export function matchChord(
  chroma: ArrayLike<number>,
  expected: Chord,
  params: MatchParams = DEFAULT_MATCH,
): MatchResult {
  const own: Hypothesis = {
    pitchClasses: pitchClassesOf(expected),
    chord: expected,
    partial: false,
  };
  const similarity = cosine(chroma, templates.get(own.pitchClasses, params.harmonics));
  let rival: Hypothesis | null = null;
  let rivalSimilarity = -1;
  let fullBest = -1;
  let partialBest = -1;
  for (const candidate of cachedRivals(expected)) {
    const value = cosine(chroma, templates.get(candidate.pitchClasses, params.harmonics));
    if (candidate.partial) partialBest = Math.max(partialBest, value);
    else fullBest = Math.max(fullBest, value);
    if (value > rivalSimilarity) {
      rivalSimilarity = value;
      rival = candidate;
    }
  }
  const margin = similarity - Math.max(0, rivalSimilarity);
  const accepted =
    similarity >= params.threshold &&
    similarity - fullBest >= params.margin &&
    // Con cuatro notas, quitar una cambia menos el cromagrama que con tres: el margen se escala.
    similarity - partialBest >= (params.partialMargin * 3) / Math.max(3, own.pitchClasses.length);
  const rivalWins = rival !== null && rivalSimilarity > similarity;
  return {
    accepted,
    similarity,
    margin,
    best: rivalWins && rival ? rival : own,
    bestSimilarity: Math.max(similarity, rivalSimilarity),
    rival,
    rivalSimilarity,
  };
}

/** Diferencia de similitud por debajo de la cual se prefiere el acorde con menos notas. */
const PARSIMONY = 0.03;

/**
 * Reconocimiento libre (sin acorde esperado): el acorde del catálogo que mejor encaja. Si un
 * acorde contenido en el ganador (Do dentro de Do add9) queda a menos de `PARSIMONY`, gana el
 * pequeño: los armónicos de las notas tocadas inflan las plantillas con notas de más.
 */
export function recognizeChord(
  chroma: ArrayLike<number>,
  harmonics: readonly number[] = DEFAULT_HARMONICS,
): { chord: Chord; similarity: number; margin: number } | null {
  const scored = catalogue()
    .map((chord) => {
      const pcs = pitchClassesOf(chord);
      return { chord, pcs, similarity: cosine(chroma, templates.get(pcs, harmonics)) };
    })
    .sort((a, b) => b.similarity - a.similarity);
  let best = scored[0];
  if (!best) return null;
  for (const candidate of scored.slice(1)) {
    if (candidate.similarity < best.similarity - PARSIMONY) break;
    const top = best;
    if (candidate.pcs.length < top.pcs.length && candidate.pcs.every((pc) => top.pcs.includes(pc)))
      best = candidate;
  }
  const chosen = best;
  const second = scored.find(
    (entry) => entry !== chosen && !entry.pcs.every((pc) => chosen.pcs.includes(pc)),
  );
  return {
    chord: chosen.chord,
    similarity: chosen.similarity,
    margin: chosen.similarity - (second?.similarity ?? 0),
  };
}
