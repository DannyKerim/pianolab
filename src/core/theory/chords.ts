import { Interval, Note } from 'tonal';
import { formatNote, pitchClassOf, spokenNote } from './notes';
import type {
  Chord,
  ChordMidiNote,
  ChordNote,
  ChordQuality,
  ChordRole,
  Notation,
  TriadQuality,
} from './types';

export const TRIAD_QUALITIES: readonly TriadQuality[] = [
  'major',
  'minor',
  'diminished',
  'augmented',
];

/** Todas las calidades, en el orden en que se ofrecen en los selectores. */
export const CHORD_QUALITIES: readonly ChordQuality[] = [
  ...TRIAD_QUALITIES,
  'sus2',
  'sus4',
  'dominant7',
  'major7',
  'minor7',
  'halfDiminished7',
  'diminished7',
  'add9',
];

interface QualityInfo {
  /** Intervalos de Tonal desde la raíz, sin contar el unísono, en orden de apilado. */
  intervals: readonly string[];
  roles: readonly ChordRole[];
  /** Fórmula didáctica respecto a la escala mayor de la raíz. */
  formula: string;
  /** Sufijo del símbolo de acorde. */
  suffix: string;
  /** Etiqueta corta para chips y selectores. */
  chip: string;
  /** Complemento del nombre largo: "Do mayor", "Sol séptima de dominante". */
  label: string;
  /** Qué tabla de ortografía de la raíz usa. */
  spelling: SpellingFamily;
}

type SpellingFamily = 'major' | 'major7' | 'minor' | 'diminished' | 'augmented';

/**
 * Ortografía de la raíz por familia y clase de nota. Se elige la que deja menos alteraciones
 * y, si dos empatan, la de uso más común (Fa# mayor, Mib menor, Sol# menor). Evita Fab o
 * dobles sostenidos en la raíz cuando existe una opción limpia. Una heurística automática
 * daba Re#m en lugar de Mib m y Fa#aug con doble sostenido, por eso la tabla es explícita.
 */
const ROOT_SPELLINGS: Record<SpellingFamily, readonly string[]> = {
  major: ['C', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'],
  major7: ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'],
  minor: ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'G#', 'A', 'Bb', 'B'],
  diminished: ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'],
  augmented: ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'],
};

const QUALITY_INFO: Record<ChordQuality, QualityInfo> = {
  major: {
    intervals: ['3M', '5P'],
    roles: ['third', 'fifth'],
    formula: '1-3-5',
    suffix: '',
    chip: 'Mayor',
    label: 'mayor',
    spelling: 'major',
  },
  minor: {
    intervals: ['3m', '5P'],
    roles: ['third', 'fifth'],
    formula: '1-b3-5',
    suffix: 'm',
    chip: 'Menor',
    label: 'menor',
    spelling: 'minor',
  },
  diminished: {
    intervals: ['3m', '5d'],
    roles: ['third', 'fifth'],
    formula: '1-b3-b5',
    suffix: 'dim',
    chip: 'Disminuida',
    label: 'disminuida',
    spelling: 'diminished',
  },
  augmented: {
    intervals: ['3M', '5A'],
    roles: ['third', 'fifth'],
    formula: '1-3-#5',
    suffix: 'aug',
    chip: 'Aumentada',
    label: 'aumentada',
    spelling: 'augmented',
  },
  sus2: {
    intervals: ['2M', '5P'],
    roles: ['ext', 'fifth'],
    formula: '1-2-5',
    suffix: 'sus2',
    chip: 'sus2',
    label: 'suspendida de segunda',
    spelling: 'major',
  },
  sus4: {
    intervals: ['4P', '5P'],
    roles: ['ext', 'fifth'],
    formula: '1-4-5',
    suffix: 'sus4',
    chip: 'sus4',
    label: 'suspendida de cuarta',
    spelling: 'major',
  },
  dominant7: {
    intervals: ['3M', '5P', '7m'],
    roles: ['third', 'fifth', 'seventh'],
    formula: '1-3-5-b7',
    suffix: '7',
    chip: '7',
    label: 'séptima de dominante',
    spelling: 'major',
  },
  major7: {
    intervals: ['3M', '5P', '7M'],
    roles: ['third', 'fifth', 'seventh'],
    formula: '1-3-5-7',
    suffix: 'maj7',
    chip: 'maj7',
    label: 'mayor con séptima mayor',
    spelling: 'major7',
  },
  minor7: {
    intervals: ['3m', '5P', '7m'],
    roles: ['third', 'fifth', 'seventh'],
    formula: '1-b3-5-b7',
    suffix: 'm7',
    chip: 'm7',
    label: 'menor con séptima',
    spelling: 'minor',
  },
  halfDiminished7: {
    intervals: ['3m', '5d', '7m'],
    roles: ['third', 'fifth', 'seventh'],
    formula: '1-b3-b5-b7',
    suffix: 'm7b5',
    chip: 'm7b5',
    label: 'semidisminuida',
    spelling: 'diminished',
  },
  diminished7: {
    intervals: ['3m', '5d', '7d'],
    roles: ['third', 'fifth', 'seventh'],
    formula: '1-b3-b5-bb7',
    suffix: 'dim7',
    chip: 'dim7',
    label: 'disminuida con séptima disminuida',
    spelling: 'diminished',
  },
  add9: {
    intervals: ['3M', '5P', '9M'],
    roles: ['third', 'fifth', 'ext'],
    formula: '1-3-5-9',
    suffix: 'add9',
    chip: 'add9',
    label: 'mayor con novena añadida',
    spelling: 'major',
  },
};

function normalizePitchClass(value: number): number {
  return ((Math.trunc(value) % 12) + 12) % 12;
}

function makeNote(rootName: string, interval: string, role: ChordRole): ChordNote {
  const name = Note.transpose(rootName, interval);
  return {
    role,
    name,
    pitchClass: pitchClassOf(name),
    interval,
    semitones: Interval.semitones(interval),
  };
}

export interface ChordOptions {
  /** Nota del bajo (acorde con bajo, "C/E"). Sin valor o null, sin bajo. */
  bass?: string | null;
}

function bassOf(name: string | null | undefined): Chord['bass'] {
  if (!name) return null;
  const note = Note.get(name);
  if (note.empty) throw new Error(`Nota de bajo no válida: ${name}`);
  return { name: note.pc, pitchClass: note.chroma };
}

/** Ortografía de la raíz que usa la app para una clase de nota y una calidad ("Bb", "F#"). */
export function spellRoot(pitchClass: number, quality: ChordQuality): string {
  const name = ROOT_SPELLINGS[QUALITY_INFO[quality].spelling][normalizePitchClass(pitchClass)];
  if (!name) throw new Error(`Clase de nota fuera de rango: ${pitchClass}`);
  return name;
}

/** Construye el acorde desde una raíz con nombre ("Bb", "F#"), respetando esa ortografía. */
export function buildChordFromName(
  rootName: string,
  quality: ChordQuality,
  options: ChordOptions = {},
): Chord {
  const info = QUALITY_INFO[quality];
  const root = Note.get(rootName).pc;
  const notes = [
    makeNote(root, '1P', 'root'),
    ...info.intervals.map((interval, index) =>
      makeNote(root, interval, info.roles[index] as ChordRole),
    ),
  ];
  return {
    rootPitchClass: pitchClassOf(root),
    quality,
    notes,
    bass: bassOf(options.bass),
  };
}

/** Construye el acorde de una raíz (clase de nota 0 a 11) y una calidad. */
export function buildChord(
  rootPitchClass: number,
  quality: ChordQuality,
  options: ChordOptions = {},
): Chord {
  const pitchClass = normalizePitchClass(rootPitchClass);
  return buildChordFromName(spellRoot(pitchClass, quality), quality, options);
}

/** Copia del acorde con otro bajo, o sin bajo si `bass` es null. */
export function withBass(chord: Chord, bass: string | null): Chord {
  return { ...chord, bass: bassOf(bass) };
}

export function qualityLabel(quality: ChordQuality): string {
  return QUALITY_INFO[quality].label;
}

/** Etiqueta corta para chips: "Mayor", "maj7". */
export function qualityChip(quality: ChordQuality): string {
  return QUALITY_INFO[quality].chip;
}

/** Fórmula didáctica: "1-3-5", "1-b3-5", "1-3-5-b7"... */
export function qualityFormula(quality: ChordQuality): string {
  return QUALITY_INFO[quality].formula;
}

export function rootName(chord: Chord, notation: Notation): string {
  const root = chord.notes[0];
  if (!root) throw new Error('Acorde sin notas');
  return formatNote(root.name, notation);
}

/** Símbolo corto: "Bb", "Dm", "F#dim", "G7" y "C/E"; en latina "Sib", "Rem", "Sol7". */
export function chordSymbol(chord: Chord, notation: Notation): string {
  const bass = chord.bass ? `/${formatNote(chord.bass.name, notation)}` : '';
  return `${rootName(chord, notation)}${QUALITY_INFO[chord.quality].suffix}${bass}`;
}

/** Nombre en lenguaje natural: "Si bemol mayor", "Re menor" o "Do mayor con bajo en Mi". */
export function chordLongName(chord: Chord, notation: Notation): string {
  const root = chord.notes[0];
  if (!root) throw new Error('Acorde sin notas');
  const bass = chord.bass ? ` con bajo en ${spokenNote(chord.bass.name, notation)}` : '';
  return `${spokenNote(root.name, notation)} ${qualityLabel(chord.quality)}${bass}`;
}

const INTERVAL_LABELS: Record<string, string> = {
  '1P': 'unísono',
  '3M': 'tercera mayor',
  '3m': 'tercera menor',
  '5P': 'quinta justa',
  '5d': 'quinta disminuida',
  '5A': 'quinta aumentada',
  '2M': 'segunda mayor',
  '4P': 'cuarta justa',
  '7m': 'séptima menor',
  '7M': 'séptima mayor',
  '7d': 'séptima disminuida',
  '9M': 'novena mayor',
};

/** Nombre en español de un intervalo del acorde ("3m" es "tercera menor"). */
export function intervalLabel(interval: string): string {
  return INTERVAL_LABELS[interval] ?? interval;
}

/** Posiciona el acorde en estado fundamental con la raíz en la nota MIDI indicada. */
export function chordMidiNotes(chord: Chord, rootMidi: number): ChordMidiNote[] {
  return chord.notes.map((note) => ({ ...note, midi: rootMidi + note.semitones }));
}

/**
 * Nota MIDI de la raíz en estado fundamental: de Do4 (60) a Si4 (71), una octava más
 * abajo si la nota más aguda se saldría del teclado (Si add9).
 */
export function defaultRootMidi(chord: Chord): number {
  const rootMidi = 60 + chord.rootPitchClass;
  const top = Math.max(...chord.notes.map((note) => note.semitones));
  return rootMidi + top > MAX_DEFAULT_TOP ? rootMidi - 12 : rootMidi;
}

const MAX_DEFAULT_TOP = 81;

/** Nota MIDI del bajo: la más aguda con esa clase de nota que queda por debajo del acorde. */
export function bassMidi(chord: Chord, lowestChordMidi: number): number | null {
  if (!chord.bass) return null;
  const midi = lowestChordMidi - 1 - ((lowestChordMidi - 1 - chord.bass.pitchClass + 120) % 12);
  return midi < 36 ? midi + 12 : midi;
}

export interface ChordStep {
  from: ChordNote;
  to: ChordNote;
  semitones: number;
  /** Intervalo entre las dos notas consecutivas ("tercera mayor"). */
  label: string;
}

const STEP_LABELS: Record<number, string> = {
  1: 'segunda menor',
  2: 'segunda mayor',
  3: 'tercera menor',
  4: 'tercera mayor',
  5: 'cuarta justa',
  6: 'tritono',
  7: 'quinta justa',
};

/** Semitonos entre notas consecutivas del acorde, de la raíz hacia arriba. */
export function chordSteps(chord: Chord): ChordStep[] {
  const sorted = [...chord.notes].sort((a, b) => a.semitones - b.semitones);
  return sorted.slice(1).map((to, index) => {
    const from = sorted[index] as ChordNote;
    const semitones = to.semitones - from.semitones;
    return { from, to, semitones, label: STEP_LABELS[semitones] ?? `${semitones} semitonos` };
  });
}
