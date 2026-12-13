import { Note } from 'tonal';
import { buildChordFromName } from './chords';
import { formatNote, pitchClassOf, spokenNote } from './notes';
import type { Chord, ChordQuality, Notation } from './types';

export type KeyMode = 'major' | 'minor';
export type Degree = 1 | 2 | 3 | 4 | 5 | 6 | 7;
export type HarmonicFunction = 'tonic' | 'subdominant' | 'dominant';
/**
 * Familia visual de un acorde dentro de la tonalidad. Añade a las tres funciones los
 * relativos (sustitutos de la tónica: iii y vi) y los acordes prestados o alterados.
 */
export type FunctionTone = HarmonicFunction | 'relative' | 'borrowed';

export interface Key {
  tonicPitchClass: number;
  /** Tónica con la enarmonía correcta: "Bb", "F#". */
  tonic: string;
  mode: KeyMode;
  /** Las siete notas de la escala (mayor o menor natural) con su ortografía. */
  scale: readonly string[];
}

export interface KeyChord {
  degree: Degree;
  /** -1 si la raíz es un semitono más baja que el grado de la escala, 1 si es más alta. */
  shift: -1 | 0 | 1;
  /** Número romano con mayúscula o minúscula según la calidad: "V7", "ii", "vii°", "bIII". */
  numeral: string;
  chord: Chord;
  function: HarmonicFunction;
  tone: FunctionTone;
  /** Verdadero si el acorde pertenece a la escala de la tonalidad con su calidad natural. */
  diatonic: boolean;
}

export interface DegreeSpec {
  degree: Degree;
  quality: ChordQuality;
  shift?: -1 | 0 | 1;
  bass?: string | null;
}

const MAJOR_TONICS = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'] as const;
const MINOR_TONICS = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'Bb', 'B'] as const;

const SCALE_INTERVALS: Record<KeyMode, readonly string[]> = {
  major: ['1P', '2M', '3M', '4P', '5P', '6M', '7M'],
  minor: ['1P', '2M', '3m', '4P', '5P', '6m', '7m'],
};

const SCALE_OFFSETS: Record<KeyMode, readonly number[]> = {
  major: [0, 2, 4, 5, 7, 9, 11],
  minor: [0, 2, 3, 5, 7, 8, 10],
};

const DEGREES: readonly Degree[] = [1, 2, 3, 4, 5, 6, 7];
const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'] as const;

const TRIADS_BY_DEGREE: Record<KeyMode, readonly ChordQuality[]> = {
  major: ['major', 'minor', 'minor', 'major', 'major', 'minor', 'diminished'],
  minor: ['minor', 'diminished', 'major', 'minor', 'minor', 'major', 'major'],
};

/**
 * Función de cada grado. En mayor: I tónica; ii y IV subdominante; V y vii° dominante;
 * iii y vi sustituyen a la tónica. En menor natural: i tónica; ii° y iv subdominante;
 * III relativo de la tónica; v y VII dominante; VI subdominante.
 */
const SEVENTHS_BY_DEGREE: Record<KeyMode, readonly ChordQuality[]> = {
  major: ['major7', 'minor7', 'minor7', 'major7', 'dominant7', 'minor7', 'halfDiminished7'],
  minor: ['minor7', 'halfDiminished7', 'major7', 'minor7', 'minor7', 'major7', 'dominant7'],
};

const FUNCTIONS: Record<KeyMode, readonly { function: HarmonicFunction; tone: FunctionTone }[]> = {
  major: [
    { function: 'tonic', tone: 'tonic' },
    { function: 'subdominant', tone: 'subdominant' },
    { function: 'tonic', tone: 'relative' },
    { function: 'subdominant', tone: 'subdominant' },
    { function: 'dominant', tone: 'dominant' },
    { function: 'tonic', tone: 'relative' },
    { function: 'dominant', tone: 'dominant' },
  ],
  minor: [
    { function: 'tonic', tone: 'tonic' },
    { function: 'subdominant', tone: 'subdominant' },
    { function: 'tonic', tone: 'relative' },
    { function: 'subdominant', tone: 'subdominant' },
    { function: 'dominant', tone: 'dominant' },
    { function: 'subdominant', tone: 'subdominant' },
    { function: 'dominant', tone: 'dominant' },
  ],
};

/** Raíces fuera de la escala: [grado, alteración]. Se nombran como acordes prestados. */
const CHROMATIC_ROOTS: Record<KeyMode, Readonly<Record<number, readonly [Degree, -1 | 1]>>> = {
  major: { 1: [2, -1], 3: [3, -1], 6: [4, 1], 8: [6, -1], 10: [7, -1] },
  minor: { 1: [2, -1], 4: [3, 1], 6: [4, 1], 9: [6, 1], 11: [7, 1] },
};

function normalizePitchClass(value: number): number {
  return ((Math.trunc(value) % 12) + 12) % 12;
}

export function buildKeyFromName(tonicName: string, mode: KeyMode): Key {
  const tonic = Note.get(tonicName).pc;
  return {
    tonicPitchClass: pitchClassOf(tonic),
    tonic,
    mode,
    scale: SCALE_INTERVALS[mode].map((interval) => Note.transpose(tonic, interval)),
  };
}

/** Tonalidad de una tónica (clase de nota 0 a 11) con la ortografía habitual. */
export function buildKey(tonicPitchClass: number, mode: KeyMode): Key {
  const table = mode === 'major' ? MAJOR_TONICS : MINOR_TONICS;
  return buildKeyFromName(table[normalizePitchClass(tonicPitchClass)] as string, mode);
}

/** Las 24 tonalidades: 12 mayores y 12 menores, ambas en orden cromático. */
export const ALL_KEYS: readonly Key[] = (['major', 'minor'] as const).flatMap((mode) =>
  Array.from({ length: 12 }, (_, pitchClass) => buildKey(pitchClass, mode)),
);

/** Identificador estable para selectores: "major-0" es Do mayor. */
export function keyId(key: Key): string {
  return `${key.mode}-${key.tonicPitchClass}`;
}

export function keyFromId(id: string): Key | null {
  const [mode, pitchClass] = id.split('-');
  if ((mode !== 'major' && mode !== 'minor') || pitchClass === undefined) return null;
  const value = Number(pitchClass);
  return Number.isInteger(value) && value >= 0 && value < 12 ? buildKey(value, mode) : null;
}

/** "C mayor" en americana, "Do mayor" en latina. */
export function keyName(key: Key, notation: Notation): string {
  return `${formatNote(key.tonic, notation)} ${key.mode === 'major' ? 'mayor' : 'menor'}`;
}

/** Nombre pensado para lectores de pantalla: "Si bemol mayor". */
export function spokenKeyName(key: Key, notation: Notation): string {
  return `${spokenNote(key.tonic, notation)} ${key.mode === 'major' ? 'mayor' : 'menor'}`;
}

/** La tonalidad relativa: Do mayor y La menor comparten notas. */
export function relativeKey(key: Key): Key {
  return key.mode === 'major'
    ? buildKey(key.tonicPitchClass + 9, 'minor')
    : buildKey(key.tonicPitchClass + 3, 'major');
}

export interface KeySignature {
  kind: 'sharps' | 'flats' | 'none';
  count: number;
}

/** Alteraciones de la armadura, contadas sobre las notas de la escala. */
export function keySignature(key: Key): KeySignature {
  const alterations = key.scale.map((note) => Note.get(note).alt);
  const sharps = alterations.filter((alt) => alt > 0).length;
  const flats = alterations.filter((alt) => alt < 0).length;
  if (sharps > 0) return { kind: 'sharps', count: sharps };
  if (flats > 0) return { kind: 'flats', count: flats };
  return { kind: 'none', count: 0 };
}

/** Nombre de la nota de la escala con esa clase de nota, o null si no pertenece a la tonalidad. */
export function spellInKey(key: Key, pitchClass: number): string | null {
  const target = normalizePitchClass(pitchClass);
  return key.scale.find((note) => pitchClassOf(note) === target) ?? null;
}

/** Familia de triada de una calidad (las séptimas y el add9 se miden por su triada), o null en los suspendidos. */
function triadFamily(quality: ChordQuality): 'major' | 'minor' | 'diminished' | 'augmented' | null {
  switch (quality) {
    case 'major':
    case 'dominant7':
    case 'major7':
    case 'add9':
      return 'major';
    case 'minor':
    case 'minor7':
      return 'minor';
    case 'diminished':
    case 'halfDiminished7':
    case 'diminished7':
      return 'diminished';
    case 'augmented':
      return 'augmented';
    default:
      return null;
  }
}

const LOWERCASE_FAMILIES = new Set(['minor', 'diminished']);

/** Número romano de un grado con la calidad del acorde: "V7", "ii", "vii°", "bIII". */
function romanNumeral(degree: Degree, quality: ChordQuality, shift: -1 | 0 | 1 = 0): string {
  const base = ROMAN[degree - 1] as string;
  const family = triadFamily(quality);
  const lower = family !== null && LOWERCASE_FAMILIES.has(family);
  const prefix = shift === -1 ? 'b' : shift === 1 ? '#' : '';
  const letters = lower ? base.toLowerCase() : base;
  return `${prefix}${letters}${NUMERAL_SUFFIX[quality] ?? ''}`;
}

const NUMERAL_SUFFIX: Partial<Record<ChordQuality, string>> = {
  diminished: '°',
  augmented: '+',
  dominant7: '7',
  major7: 'maj7',
  minor7: '7',
  halfDiminished7: 'ø7',
  diminished7: '°7',
  sus2: 'sus2',
  sus4: 'sus4',
  add9: 'add9',
};

function functionOf(key: Key, degree: Degree) {
  return FUNCTIONS[key.mode][degree - 1] as { function: HarmonicFunction; tone: FunctionTone };
}

/** La triada del acorde coincide con la triada diatónica del grado. Los suspendidos siempre. */
function isNaturalFor(key: Key, degree: Degree, quality: ChordQuality): boolean {
  const family = triadFamily(quality);
  if (family === null) return true;
  return family === triadFamily(TRIADS_BY_DEGREE[key.mode][degree - 1] as ChordQuality);
}

/** Las cuatriadas deben coincidir con la séptima diatónica; el resto no tiene séptima propia. */
function hasNaturalSeventh(key: Key, degree: Degree, quality: ChordQuality): boolean {
  if (!SEVENTH_QUALITIES.has(quality)) return true;
  return quality === SEVENTHS_BY_DEGREE[key.mode][degree - 1];
}

const SEVENTH_QUALITIES = new Set<ChordQuality>([
  'dominant7',
  'major7',
  'minor7',
  'halfDiminished7',
  'diminished7',
]);

/** Acordes que la armonía menor toma de la escala armónica: V mayor y sensible disminuida. */
function isHarmonicMinorChord(key: Key, offset: number, quality: ChordQuality): boolean {
  if (key.mode !== 'minor') return false;
  const family = triadFamily(quality);
  if (offset === 7) return family === 'major';
  if (offset === 11) return family === 'diminished';
  return false;
}

/** Construye el acorde de un grado de la tonalidad, con la raíz escrita según la escala. */
export function chordOnDegree(key: Key, spec: DegreeSpec): KeyChord {
  const shift = spec.shift ?? 0;
  const scaleNote = key.scale[spec.degree - 1] as string;
  const root = shift === 0 ? scaleNote : Note.transpose(scaleNote, shift === 1 ? '1A' : '1d');
  const chord = buildChordFromName(root, spec.quality, { bass: spec.bass });
  return analyzeChord(key, chord);
}

/** Los siete acordes de la tonalidad, en triadas o en cuatriadas, sobre cada grado de la escala. */
export function diatonicChords(key: Key, options: { sevenths?: boolean } = {}): KeyChord[] {
  const table = options.sevenths ? SEVENTHS_BY_DEGREE : TRIADS_BY_DEGREE;
  return DEGREES.map((degree) =>
    chordOnDegree(key, { degree, quality: table[key.mode][degree - 1] as ChordQuality }),
  );
}

/**
 * Sitúa cualquier acorde en la tonalidad: grado, número romano, función y si es diatónico.
 * Un acorde fuera de la escala se nombra respecto al grado más próximo y se marca como prestado.
 */
export function analyzeChord(key: Key, chord: Chord): KeyChord {
  const offset = normalizePitchClass(chord.rootPitchClass - key.tonicPitchClass);
  const exact = SCALE_OFFSETS[key.mode].indexOf(offset);
  const chromatic = CHROMATIC_ROOTS[key.mode][offset];
  const leadingTone = isHarmonicMinorChord(key, offset, chord.quality) && offset === 11;

  let degree: Degree;
  let shift: -1 | 0 | 1;
  if (leadingTone) {
    degree = 7;
    shift = 0;
  } else if (exact >= 0) {
    degree = DEGREES[exact] as Degree;
    shift = 0;
  } else {
    [degree, shift] = chromatic as readonly [Degree, -1 | 1];
  }

  const triadNatural = shift === 0 && !leadingTone && isNaturalFor(key, degree, chord.quality);
  const natural = triadNatural && hasNaturalSeventh(key, degree, chord.quality);
  const harmonic = shift === 0 && isHarmonicMinorChord(key, offset, chord.quality);
  const fn = functionOf(key, degree);
  const tone: FunctionTone =
    shift !== 0
      ? 'borrowed'
      : triadNatural
        ? fn.tone
        : harmonic || leadingTone
          ? 'dominant'
          : 'borrowed';
  return {
    degree,
    shift,
    numeral: romanNumeral(degree, chord.quality, shift),
    chord,
    function: leadingTone ? 'dominant' : fn.function,
    tone,
    diatonic: natural,
  };
}

export interface CirclePosition {
  major: Key;
  /** La menor relativa de `major`, en el anillo interior. */
  minor: Key;
}

/** Las doce posiciones del círculo de quintas, de Do en el sentido de las agujas del reloj. */
export function circleOfFifths(): CirclePosition[] {
  return Array.from({ length: 12 }, (_, index) => {
    const major = buildKey(index * 7, 'major');
    return { major, minor: relativeKey(major) };
  });
}

export interface KeyMatch {
  key: Key;
  entry: KeyChord;
}

/**
 * Tonalidades en las que el acorde es diatónico, de la armadura más sencilla a la más cargada.
 * Sirve para proponer "Am como vi en Do mayor" a quien explora un acorde sin tonalidad.
 */
export function diatonicKeysOf(chord: Chord): KeyMatch[] {
  const plain = { ...chord, bass: null };
  return ALL_KEYS.map((key) => ({ key, entry: analyzeChord(key, plain) }))
    .filter((match) => match.entry.diatonic)
    .sort(
      (a, b) =>
        keySignature(a.key).count - keySignature(b.key).count ||
        Number(a.key.mode === 'minor') - Number(b.key.mode === 'minor'),
    );
}
