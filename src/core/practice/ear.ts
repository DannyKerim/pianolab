import {
  buildChord,
  buildChordFromName,
  buildKey,
  diatonicChords,
  type Chord,
  type ChordQuality,
  type Degree,
  type Key,
  type KeyMode,
} from '../theory';
import type { MasteryKind } from './mastery';

/** Raíces en teclas blancas, para el nivel 1 de la ruta. */
export const WHITE_ROOTS: readonly number[] = [0, 2, 4, 5, 7, 9, 11];

export type RootScope = 'white' | 'all';

export interface EarOption {
  value: string;
  label: string;
  /** Explicación corta que acompaña a la etiqueta ("mayor con séptima mayor"). */
  detail?: string;
}

export interface EarQuestion {
  /** Identificador del elemento de ChordMastery al que cuenta la respuesta. */
  itemId: string;
  kind: Extract<MasteryKind, 'quality' | 'degree'>;
  options: EarOption[];
  /** `value` de la opción correcta. */
  correct: string;
  /** Acordes que suenan en orden; el último es el que hay que reconocer. */
  chords: Chord[];
  /** Tonalidad de la pregunta de grado. */
  key: Key | null;
}

export function qualityItemId(quality: ChordQuality, scope: RootScope): string {
  return `quality:${quality}:${scope}`;
}

export function degreeItemId(mode: KeyMode, degree: Degree): string {
  return `degree:${mode}:${degree}`;
}

export interface ParsedItem {
  kind: 'quality' | 'degree';
  quality?: ChordQuality;
  scope?: RootScope;
  mode?: KeyMode;
  degree?: Degree;
}

export function parseItemId(id: string): ParsedItem | null {
  const [kind, a, b] = id.split(':');
  if (kind === 'quality' && a && (b === 'white' || b === 'all')) {
    return { kind, quality: a as ChordQuality, scope: b };
  }
  if (kind === 'degree' && (a === 'major' || a === 'minor') && b) {
    const degree = Number(b);
    if (Number.isInteger(degree) && degree >= 1 && degree <= 7) {
      return { kind, mode: a, degree: degree as Degree };
    }
  }
  return null;
}

/** Los siete acordes de la tonalidad; en menor el quinto es mayor, como pide la cadencia. */
export function degreeChords(key: Key): Chord[] {
  return diatonicChords(key).map((entry) =>
    key.mode === 'minor' && entry.degree === 5
      ? buildChordFromName(key.scale[4] as string, 'major')
      : entry.chord,
  );
}

/** La cadencia I-IV-V-I que fija la tonalidad antes de preguntar. */
export function cadenceFor(key: Key): Chord[] {
  const chords = degreeChords(key);
  return [0, 3, 4, 0].map((index) => chords[index] as Chord);
}

export function numeralsFor(mode: KeyMode): string[] {
  return diatonicChords(buildKey(0, mode)).map((entry) =>
    mode === 'minor' && entry.degree === 5 ? 'V' : entry.numeral,
  );
}

/** Pregunta de calidad: suena un acorde de raíz al azar y se responde con su calidad. */
export function buildQualityQuestion(
  quality: ChordQuality,
  scope: RootScope,
  options: EarOption[],
  rng: () => number,
): EarQuestion {
  const roots = scope === 'white' ? WHITE_ROOTS : Array.from({ length: 12 }, (_, pc) => pc);
  const root = roots[Math.floor(rng() * roots.length)] as number;
  return {
    itemId: qualityItemId(quality, scope),
    kind: 'quality',
    options,
    correct: quality,
    chords: [buildChord(root, quality)],
    key: null,
  };
}

/** Pregunta de grado: suena la cadencia de una tonalidad al azar y después un acorde de ella. */
export function buildDegreeQuestion(
  mode: KeyMode,
  degree: Degree,
  options: EarOption[],
  rng: () => number,
): EarQuestion {
  const key = buildKey(Math.floor(rng() * 12), mode);
  const target = degreeChords(key)[degree - 1] as Chord;
  return {
    itemId: degreeItemId(mode, degree),
    kind: 'degree',
    options,
    correct: String(degree),
    chords: [...cadenceFor(key), target],
    key,
  };
}
