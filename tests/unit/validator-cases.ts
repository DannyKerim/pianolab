/*
 * Tabla de especificación del validador (issue #21). Los valores están escritos a mano a partir de
 * la teoría, no calculados con el código que se prueba: así la tabla es un oráculo independiente.
 * Las pruebas de validator-battery.test.ts la recorren; para añadir un caso se edita solo esta tabla.
 */
import type { ChordQuality } from '../../src/core/theory';
import type { ValidationOptions, VerdictStatus } from '../../src/core/practice';

/** Una calidad con la raíz en Do: sus clases de nota y cada inversión colocada en el teclado. */
export interface ChordSpec {
  quality: ChordQuality;
  /** Clases de nota del acorde sobre Do, de grave a aguda en estado fundamental. */
  pitchClasses: number[];
  /** `inversions[k]` son las notas MIDI de la inversión k, de grave a aguda. */
  inversions: number[][];
  /** Una nota que no pertenece al acorde y suena mal con él, para los casos de nota extra. */
  foreign: number;
}

export const CHORD_SPECS: readonly ChordSpec[] = [
  {
    quality: 'major',
    pitchClasses: [0, 4, 7],
    inversions: [
      [60, 64, 67],
      [64, 67, 72],
      [67, 72, 76],
    ],
    foreign: 62,
  },
  {
    quality: 'minor',
    pitchClasses: [0, 3, 7],
    inversions: [
      [60, 63, 67],
      [63, 67, 72],
      [67, 72, 75],
    ],
    foreign: 62,
  },
  {
    quality: 'diminished',
    pitchClasses: [0, 3, 6],
    inversions: [
      [60, 63, 66],
      [63, 66, 72],
      [66, 72, 75],
    ],
    foreign: 62,
  },
  {
    quality: 'augmented',
    pitchClasses: [0, 4, 8],
    inversions: [
      [60, 64, 68],
      [64, 68, 72],
      [68, 72, 76],
    ],
    foreign: 62,
  },
  {
    quality: 'sus2',
    pitchClasses: [0, 2, 7],
    inversions: [
      [60, 62, 67],
      [62, 67, 72],
      [67, 72, 74],
    ],
    foreign: 63,
  },
  {
    quality: 'sus4',
    pitchClasses: [0, 5, 7],
    inversions: [
      [60, 65, 67],
      [65, 67, 72],
      [67, 72, 77],
    ],
    foreign: 63,
  },
  {
    quality: 'dominant7',
    pitchClasses: [0, 4, 7, 10],
    inversions: [
      [60, 64, 67, 70],
      [64, 67, 70, 72],
      [67, 70, 72, 76],
      [70, 72, 76, 79],
    ],
    foreign: 62,
  },
  {
    quality: 'major7',
    pitchClasses: [0, 4, 7, 11],
    inversions: [
      [60, 64, 67, 71],
      [64, 67, 71, 72],
      [67, 71, 72, 76],
      [71, 72, 76, 79],
    ],
    foreign: 62,
  },
  {
    quality: 'minor7',
    pitchClasses: [0, 3, 7, 10],
    inversions: [
      [60, 63, 67, 70],
      [63, 67, 70, 72],
      [67, 70, 72, 75],
      [70, 72, 75, 79],
    ],
    foreign: 62,
  },
  {
    quality: 'halfDiminished7',
    pitchClasses: [0, 3, 6, 10],
    inversions: [
      [60, 63, 66, 70],
      [63, 66, 70, 72],
      [66, 70, 72, 75],
      [70, 72, 75, 78],
    ],
    foreign: 62,
  },
  {
    quality: 'diminished7',
    pitchClasses: [0, 3, 6, 9],
    inversions: [
      [60, 63, 66, 69],
      [63, 66, 69, 72],
      [66, 69, 72, 75],
      [69, 72, 75, 78],
    ],
    foreign: 62,
  },
  {
    quality: 'add9',
    pitchClasses: [0, 4, 7, 2],
    inversions: [
      [60, 64, 67, 74],
      [64, 67, 72, 74],
      [67, 72, 74, 76],
    ],
    foreign: 70,
  },
];

/** Escenario concreto con la configuración y el resultado esperados. Siempre sobre Do mayor. */
export interface Scenario {
  id: string;
  /** Notas tocadas. */
  played: number[];
  /** Inversión pedida, si el caso la usa. */
  inversion?: number;
  options?: Partial<ValidationOptions>;
  expect: {
    status: VerdictStatus;
    /** Clases de nota que faltan. */
    missing?: number[];
    /** Notas MIDI que sobran. */
    extra?: number[];
    bass?: 'ok' | 'wrong' | 'none';
  };
}

export const SCENARIOS: readonly Scenario[] = [
  { id: 'silencio', played: [], expect: { status: 'empty', missing: [0, 4, 7] } },
  { id: 'estado fundamental', played: [60, 64, 67], expect: { status: 'ok' } },
  { id: 'raíz sola', played: [60], expect: { status: 'partial', missing: [4, 7] } },
  { id: 'sin quinta', played: [60, 64], expect: { status: 'partial', missing: [7] } },
  { id: 'sin tercera', played: [60, 67], expect: { status: 'partial', missing: [4] } },
  { id: 'sin raíz', played: [64, 67], expect: { status: 'partial', missing: [0] } },
  { id: 'nota extra', played: [60, 64, 67, 69], expect: { status: 'partial', extra: [69] } },
  {
    id: 'dos notas extra',
    played: [60, 64, 67, 69, 70],
    expect: { status: 'partial', extra: [69, 70] },
  },
  {
    id: 'más extra que aciertos',
    played: [60, 62, 66],
    expect: { status: 'error', extra: [62, 66] },
  },
  {
    id: 'ninguna correcta',
    played: [62, 65, 69],
    expect: { status: 'error', extra: [62, 65, 69] },
  },
  {
    id: 'acorde vecino (Am)',
    played: [57, 60, 64],
    expect: { status: 'partial', extra: [57], missing: [7] },
  },
  { id: 'raíz en ambas manos', played: [48, 60, 64, 67], expect: { status: 'ok' } },
  { id: 'todo duplicado una octava', played: [60, 64, 67, 72, 76, 79], expect: { status: 'ok' } },
  { id: 'voicing abierto', played: [48, 64, 79], expect: { status: 'ok' } },
  {
    id: 'duplicado estricto',
    played: [48, 60, 64, 67],
    options: { duplicates: 'strict' },
    expect: { status: 'partial', extra: [60] },
  },
  {
    id: 'sin duplicados estricto',
    played: [60, 64, 67],
    options: { duplicates: 'strict' },
    expect: { status: 'ok' },
  },
  {
    id: 'octava exacta, disposición esperada',
    played: [60, 64, 67],
    options: { octave: 'exact' },
    expect: { status: 'ok' },
  },
  {
    id: 'octava exacta, una nota en otra octava',
    played: [60, 64, 79],
    options: { octave: 'exact' },
    expect: { status: 'partial', extra: [79] },
  },
  {
    id: 'octava exacta, toda una octava arriba',
    played: [72, 76, 79],
    options: { octave: 'exact' },
    expect: { status: 'error', extra: [72, 76, 79] },
  },
  {
    id: 'inversión pedida, 1.ª bien',
    played: [64, 67, 72],
    inversion: 1,
    options: { inversion: 'exact' },
    expect: { status: 'ok', bass: 'ok' },
  },
  {
    id: 'inversión pedida, estado fundamental en lugar de 1.ª',
    played: [60, 64, 67],
    inversion: 1,
    options: { inversion: 'exact' },
    expect: { status: 'partial', bass: 'wrong' },
  },
  {
    id: 'inversión pedida, 2.ª bien',
    played: [67, 72, 76],
    inversion: 2,
    options: { inversion: 'exact' },
    expect: { status: 'ok', bass: 'ok' },
  },
  {
    id: 'inversión pedida pero tolerada',
    played: [60, 64, 67],
    inversion: 1,
    expect: { status: 'ok', bass: 'none' },
  },
  {
    id: 'fundamental pedida con la tercera en el bajo',
    played: [52, 60, 67],
    inversion: 0,
    options: { inversion: 'exact' },
    expect: { status: 'partial', bass: 'wrong' },
  },
];

/** Cuánto se separa cada nota de un acorde simulado, en ms. */
export interface SimulatedPass {
  id: string;
  /** Notas en el orden en que se pulsan. */
  notes: number[];
  /** Milisegundos entre pulsaciones (0 es un bloque). */
  gap: number;
  /** Instante de la primera pulsación respecto al inicio de la ventana. */
  offset: number;
  expect: { status: VerdictStatus; deviationMs?: number | null };
}

/** Ventana de 2000 ms que empieza en 1000. */
export const PASSES: readonly SimulatedPass[] = [
  {
    id: 'bloque a tiempo',
    notes: [60, 64, 67],
    gap: 0,
    offset: 0,
    expect: { status: 'ok', deviationMs: 0 },
  },
  {
    id: 'bloque adelantado 100 ms',
    notes: [60, 64, 67],
    gap: 0,
    offset: -100,
    expect: { status: 'ok', deviationMs: -100 },
  },
  {
    id: 'bloque retrasado 400 ms',
    notes: [60, 64, 67],
    gap: 0,
    offset: 400,
    expect: { status: 'ok', deviationMs: 400 },
  },
  {
    id: 'arpegio lento',
    notes: [60, 64, 67],
    gap: 120,
    offset: 0,
    expect: { status: 'ok', deviationMs: 240 },
  },
  {
    id: 'arpegio al revés',
    notes: [67, 64, 60],
    gap: 100,
    offset: 0,
    expect: { status: 'ok', deviationMs: 200 },
  },
  {
    id: 'adelantado fuera de tolerancia',
    notes: [60, 64, 67],
    gap: 0,
    offset: -400,
    expect: { status: 'empty', deviationMs: null },
  },
  {
    id: 'demasiado tarde',
    notes: [60, 64, 67],
    gap: 0,
    offset: 2500,
    expect: { status: 'empty', deviationMs: null },
  },
  {
    id: 'solo dos notas',
    notes: [60, 64],
    gap: 0,
    offset: 0,
    expect: { status: 'partial', deviationMs: null },
  },
];
