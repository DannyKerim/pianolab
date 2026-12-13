import { qualityChip, qualityLabel, type ChordQuality, type Degree } from '../core/theory';
import {
  degreeItemId,
  numeralsFor,
  qualityItemId,
  type EarOption,
  type RootScope,
} from '../core/practice';

/** Ejercicio auditivo: qué elementos se preguntan y entre qué opciones se responde. */
export interface EarPool {
  id: string;
  label: string;
  kind: 'quality' | 'degree';
  prompt: string;
  /** Elementos de ChordMastery que se preguntan, con su calidad o grado. */
  items: readonly string[];
  options: EarOption[];
}

function qualityOptions(qualities: readonly ChordQuality[], detail = false): EarOption[] {
  return qualities.map((quality) => ({
    value: quality,
    label: qualityChip(quality),
    detail: detail ? qualityLabel(quality) : undefined,
  }));
}

function qualityItems(qualities: readonly ChordQuality[], scope: RootScope): string[] {
  return qualities.map((quality) => qualityItemId(quality, scope));
}

function degreeItems(mode: 'major' | 'minor', degrees: readonly Degree[]): string[] {
  return degrees.map((degree) => degreeItemId(mode, degree));
}

function degreeOptions(mode: 'major' | 'minor', degrees: readonly Degree[]): EarOption[] {
  const numerals = numeralsFor(mode);
  return degrees.map((degree) => ({
    value: String(degree),
    label: numerals[degree - 1] as string,
  }));
}

const ALL_DEGREES: readonly Degree[] = [1, 2, 3, 4, 5, 6, 7];
const BASIC_DEGREES: readonly Degree[] = [1, 4, 5, 6];
const TRIADS: readonly ChordQuality[] = ['major', 'minor'];
const ALL_TRIADS: readonly ChordQuality[] = ['major', 'minor', 'diminished', 'augmented'];
const EXTENDED: readonly ChordQuality[] = [
  'dominant7',
  'major7',
  'minor7',
  'halfDiminished7',
  'diminished7',
  'sus2',
  'sus4',
  'add9',
];

export const EAR_POOLS: readonly EarPool[] = [
  {
    id: 'triads-white',
    label: 'Nivel 1: mayor o menor, raíces blancas',
    kind: 'quality',
    prompt: '¿Qué calidad tiene este acorde?',
    items: qualityItems(TRIADS, 'white'),
    options: qualityOptions(TRIADS),
  },
  {
    id: 'triads-all',
    label: 'Nivel 2: mayor o menor, las 12 raíces',
    kind: 'quality',
    prompt: '¿Qué calidad tiene este acorde?',
    items: qualityItems(TRIADS, 'all'),
    options: qualityOptions(TRIADS),
  },
  {
    id: 'triads-extra',
    label: 'Nivel 3: mayor, menor, disminuido o aumentado',
    kind: 'quality',
    prompt: '¿Qué calidad tiene este acorde?',
    items: qualityItems(ALL_TRIADS, 'all'),
    options: qualityOptions(ALL_TRIADS),
  },
  {
    id: 'degrees-major-basic',
    label: 'Nivel 5: I, IV, V y vi en mayor',
    kind: 'degree',
    prompt: 'Tras la cadencia, ¿qué grado es el último acorde?',
    items: degreeItems('major', BASIC_DEGREES),
    options: degreeOptions('major', BASIC_DEGREES),
  },
  {
    id: 'degrees-major',
    label: 'Nivel 6: los siete grados en mayor',
    kind: 'degree',
    prompt: 'Tras la cadencia, ¿qué grado es el último acorde?',
    items: degreeItems('major', ALL_DEGREES),
    options: degreeOptions('major', ALL_DEGREES),
  },
  {
    id: 'degrees-minor',
    label: 'Nivel 7: los siete grados en menor',
    kind: 'degree',
    prompt: 'Tras la cadencia, ¿qué grado es el último acorde?',
    items: degreeItems('minor', ALL_DEGREES),
    options: degreeOptions('minor', ALL_DEGREES),
  },
  {
    id: 'extended',
    label: 'Nivel 4: séptimas, suspendidos y add9',
    kind: 'quality',
    prompt: '¿Qué calidad tiene este acorde?',
    items: qualityItems(EXTENDED, 'all'),
    options: qualityOptions(EXTENDED, true),
  },
];

export function poolById(id: string): EarPool | undefined {
  return EAR_POOLS.find((pool) => pool.id === id);
}
