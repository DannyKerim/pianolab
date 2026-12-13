import type { BandStyle, BarPattern } from '../core/song';

/** Auxiliar para escribir patrones: golpes de bajo, batería y pad en pulsos desde el inicio del compás. */
const pattern = (bass: BarPattern['bass'], drums: BarPattern['drums'], pad: BarPattern['pad']) => ({
  bass,
  drums,
  pad,
});

/** Hi-hat a corcheas: pulsos enteros más fuertes que los contratiempos. */
const eighths = (beats: number, strong: number, weak: number): BarPattern['drums'] =>
  Array.from({ length: beats * 2 }, (_, step) => ({
    at: step / 2,
    piece: 'hat' as const,
    velocity: step % 2 === 0 ? strong : weak,
  }));

/** Hi-hat a tresillos, para el compás compuesto (6/8: dos pulsos de tres corcheas). */
const triplets = (beats: number, strong: number, weak: number): BarPattern['drums'] =>
  Array.from({ length: beats * 3 }, (_, step) => ({
    at: step / 3,
    piece: 'hat' as const,
    velocity: step % 3 === 0 ? strong : weak,
  }));

const BALADA: BandStyle = {
  id: 'balada',
  label: 'Balada',
  description: 'Lenta y abierta: bajo largo, caja suave en 2 y 4 y un pad que sostiene el acorde.',
  tempo: 70,
  sound: { bass: 'contrabass', pad: 'violin' },
  patterns: {
    '4/4': pattern(
      [
        { at: 0, note: 'root', beats: 2, velocity: 0.8 },
        { at: 2, note: 'fifth', beats: 1.5, velocity: 0.6 },
      ],
      [
        { at: 0, piece: 'kick', velocity: 0.8 },
        { at: 2, piece: 'kick', velocity: 0.65 },
        { at: 1, piece: 'snare', velocity: 0.45 },
        { at: 3, piece: 'snare', velocity: 0.45 },
        ...eighths(4, 0.3, 0.2),
      ],
      [{ at: 0, beats: 4, velocity: 0.35 }],
    ),
    '3/4': pattern(
      [
        { at: 0, note: 'root', beats: 2, velocity: 0.8 },
        { at: 2, note: 'fifth', beats: 1, velocity: 0.55 },
      ],
      [
        { at: 0, piece: 'kick', velocity: 0.8 },
        { at: 1.5, piece: 'snare', velocity: 0.4 },
        ...eighths(3, 0.28, 0.18),
      ],
      [{ at: 0, beats: 3, velocity: 0.35 }],
    ),
    '2/4': pattern(
      [{ at: 0, note: 'root', beats: 1.8, velocity: 0.8 }],
      [
        { at: 0, piece: 'kick', velocity: 0.8 },
        { at: 1, piece: 'snare', velocity: 0.45 },
        ...eighths(2, 0.28, 0.18),
      ],
      [{ at: 0, beats: 2, velocity: 0.35 }],
    ),
    '6/8': pattern(
      [
        { at: 0, note: 'root', beats: 1, velocity: 0.8 },
        { at: 1, note: 'fifth', beats: 1, velocity: 0.6 },
      ],
      [
        { at: 0, piece: 'kick', velocity: 0.8 },
        { at: 1, piece: 'snare', velocity: 0.4 },
        ...triplets(2, 0.28, 0.16),
      ],
      [{ at: 0, beats: 2, velocity: 0.35 }],
    ),
  },
};

const POP: BandStyle = {
  id: 'pop',
  label: 'Pop',
  description:
    'Pulso firme: bajo a corcheas, bombo en 1 y 3, caja en 2 y 4 y acordes en dos golpes.',
  tempo: 110,
  sound: { bass: 'electric', pad: 'organ' },
  patterns: {
    '4/4': pattern(
      [
        { at: 0, note: 'root', beats: 0.9, velocity: 0.85 },
        { at: 1, note: 'root', beats: 0.4, velocity: 0.6 },
        { at: 1.5, note: 'octave', beats: 0.4, velocity: 0.55 },
        { at: 2, note: 'root', beats: 0.9, velocity: 0.8 },
        { at: 3, note: 'fifth', beats: 0.4, velocity: 0.6 },
        { at: 3.5, note: 'third', beats: 0.4, velocity: 0.5 },
      ],
      [
        { at: 0, piece: 'kick', velocity: 0.95 },
        { at: 2, piece: 'kick', velocity: 0.85 },
        { at: 2.5, piece: 'kick', velocity: 0.6 },
        { at: 1, piece: 'snare', velocity: 0.75 },
        { at: 3, piece: 'snare', velocity: 0.75 },
        ...eighths(4, 0.4, 0.25),
      ],
      [
        { at: 0, beats: 2, velocity: 0.32 },
        { at: 2, beats: 2, velocity: 0.3 },
      ],
    ),
    '3/4': pattern(
      [
        { at: 0, note: 'root', beats: 1, velocity: 0.85 },
        { at: 1, note: 'fifth', beats: 0.8, velocity: 0.6 },
        { at: 2, note: 'octave', beats: 0.8, velocity: 0.6 },
      ],
      [
        { at: 0, piece: 'kick', velocity: 0.9 },
        { at: 1, piece: 'snare', velocity: 0.6 },
        { at: 2, piece: 'snare', velocity: 0.6 },
        ...eighths(3, 0.35, 0.22),
      ],
      [{ at: 0, beats: 3, velocity: 0.33 }],
    ),
    '2/4': pattern(
      [
        { at: 0, note: 'root', beats: 0.9, velocity: 0.85 },
        { at: 1, note: 'fifth', beats: 0.9, velocity: 0.65 },
      ],
      [
        { at: 0, piece: 'kick', velocity: 0.9 },
        { at: 1, piece: 'snare', velocity: 0.75 },
        ...eighths(2, 0.4, 0.25),
      ],
      [{ at: 0, beats: 2, velocity: 0.32 }],
    ),
    '6/8': pattern(
      [
        { at: 0, note: 'root', beats: 0.9, velocity: 0.85 },
        { at: 1, note: 'fifth', beats: 0.9, velocity: 0.65 },
      ],
      [
        { at: 0, piece: 'kick', velocity: 0.9 },
        { at: 1, piece: 'snare', velocity: 0.7 },
        ...triplets(2, 0.38, 0.2),
      ],
      [{ at: 0, beats: 2, velocity: 0.32 }],
    ),
  },
};

const VALS: BandStyle = {
  id: 'vals',
  label: 'Vals',
  description: 'En tres: el bajo marca el 1 y el acorde responde en 2 y 3 (pum, pa, pa).',
  tempo: 150,
  sound: { bass: 'contrabass', pad: 'guitar' },
  patterns: {
    '3/4': pattern(
      [{ at: 0, note: 'root', beats: 1.5, velocity: 0.85 }],
      [
        { at: 0, piece: 'kick', velocity: 0.85 },
        { at: 1, piece: 'hat', velocity: 0.4 },
        { at: 2, piece: 'hat', velocity: 0.4 },
      ],
      [
        { at: 1, beats: 0.9, velocity: 0.4 },
        { at: 2, beats: 0.9, velocity: 0.4 },
      ],
    ),
    '6/8': pattern(
      [{ at: 0, note: 'root', beats: 1.5, velocity: 0.85 }],
      [
        { at: 0, piece: 'kick', velocity: 0.8 },
        { at: 1, piece: 'hat', velocity: 0.4 },
      ],
      [{ at: 1, beats: 0.9, velocity: 0.4 }],
    ),
  },
};

const REGGAETON: BandStyle = {
  id: 'reggaeton',
  label: 'Reggaetón',
  description: 'Dembow: bombo en cada pulso, caja a contratiempo y un bajo sincopado en 3+3+2.',
  tempo: 95,
  sound: { bass: 'sub', pad: 'stab' },
  patterns: {
    '4/4': pattern(
      [
        { at: 0, note: 'root', beats: 0.7, velocity: 0.9 },
        { at: 0.75, note: 'root', beats: 0.7, velocity: 0.75 },
        { at: 1.5, note: 'fifth', beats: 0.45, velocity: 0.7 },
        { at: 2, note: 'root', beats: 0.7, velocity: 0.85 },
        { at: 2.75, note: 'root', beats: 0.7, velocity: 0.75 },
        { at: 3.5, note: 'fifth', beats: 0.45, velocity: 0.7 },
      ],
      [
        { at: 0, piece: 'kick', velocity: 0.95 },
        { at: 1, piece: 'kick', velocity: 0.85 },
        { at: 2, piece: 'kick', velocity: 0.9 },
        { at: 3, piece: 'kick', velocity: 0.85 },
        { at: 0.75, piece: 'snare', velocity: 0.7 },
        { at: 1.5, piece: 'snare', velocity: 0.75 },
        { at: 2.75, piece: 'snare', velocity: 0.7 },
        { at: 3.5, piece: 'snare', velocity: 0.75 },
        ...eighths(4, 0.3, 0.2),
      ],
      [
        { at: 0, beats: 0.6, velocity: 0.3 },
        { at: 0.75, beats: 0.6, velocity: 0.34 },
        { at: 1.5, beats: 0.6, velocity: 0.3 },
        { at: 2.75, beats: 0.6, velocity: 0.34 },
        { at: 3.5, beats: 0.45, velocity: 0.3 },
      ],
    ),
  },
};

const CLASICO: BandStyle = {
  id: 'clasico',
  label: 'Clásico',
  description:
    'Sin batería: bajo en blancas y el acorde latiendo suave en cada pulso. Para piezas barrocas y clásicas como el Canon de Pachelbel.',
  tempo: 72,
  sound: { bass: 'contrabass', pad: 'violin' },
  patterns: {
    '4/4': pattern(
      [
        { at: 0, note: 'root', beats: 2, velocity: 1 },
        { at: 2, note: 'fifth', beats: 2, velocity: 0.9 },
      ],
      [],
      [
        { at: 0, beats: 0.95, velocity: 0.54 },
        { at: 1, beats: 0.95, velocity: 0.43 },
        { at: 2, beats: 0.95, velocity: 0.5 },
        { at: 3, beats: 0.95, velocity: 0.43 },
      ],
    ),
    '3/4': pattern(
      [{ at: 0, note: 'root', beats: 3, velocity: 1 }],
      [],
      [
        { at: 1, beats: 0.95, velocity: 0.5 },
        { at: 2, beats: 0.95, velocity: 0.45 },
      ],
    ),
    '2/4': pattern(
      [{ at: 0, note: 'root', beats: 2, velocity: 1 }],
      [],
      [
        { at: 0, beats: 0.95, velocity: 0.54 },
        { at: 1, beats: 0.95, velocity: 0.45 },
      ],
    ),
    '6/8': pattern(
      [
        { at: 0, note: 'root', beats: 1, velocity: 1 },
        { at: 1, note: 'fifth', beats: 1, velocity: 0.9 },
      ],
      [],
      [
        { at: 0, beats: 0.95, velocity: 0.5 },
        { at: 1, beats: 0.95, velocity: 0.45 },
      ],
    ),
  },
};

const FOLK: BandStyle = {
  id: 'folk',
  label: 'Folk',
  description:
    'Tradicional y acústico: el bajo alterna raíz y quinta y el acorde responde a contratiempo. Para canciones populares en 2, 3 o 6 tiempos.',
  tempo: 100,
  sound: { bass: 'contrabass', pad: 'guitar' },
  patterns: {
    '4/4': pattern(
      [
        { at: 0, note: 'root', beats: 0.9, velocity: 0.8 },
        { at: 2, note: 'fifth', beats: 0.9, velocity: 0.7 },
      ],
      [
        { at: 0, piece: 'kick', velocity: 0.6 },
        { at: 2, piece: 'kick', velocity: 0.5 },
        { at: 1, piece: 'snare', velocity: 0.28 },
        { at: 3, piece: 'snare', velocity: 0.28 },
      ],
      [
        { at: 1, beats: 0.9, velocity: 0.34 },
        { at: 3, beats: 0.9, velocity: 0.34 },
      ],
    ),
    '3/4': pattern(
      [{ at: 0, note: 'root', beats: 1.2, velocity: 0.8 }],
      [
        { at: 0, piece: 'kick', velocity: 0.55 },
        { at: 1, piece: 'snare', velocity: 0.25 },
        { at: 2, piece: 'snare', velocity: 0.25 },
      ],
      [
        { at: 1, beats: 0.9, velocity: 0.34 },
        { at: 2, beats: 0.9, velocity: 0.34 },
      ],
    ),
    '2/4': pattern(
      [{ at: 0, note: 'root', beats: 0.9, velocity: 0.8 }],
      [
        { at: 0, piece: 'kick', velocity: 0.6 },
        { at: 1, piece: 'snare', velocity: 0.3 },
      ],
      [{ at: 1, beats: 0.9, velocity: 0.36 }],
    ),
    '6/8': pattern(
      [
        { at: 0, note: 'root', beats: 0.95, velocity: 0.8 },
        { at: 1, note: 'fifth', beats: 0.95, velocity: 0.65 },
      ],
      [
        { at: 0, piece: 'kick', velocity: 0.55 },
        { at: 1, piece: 'snare', velocity: 0.25 },
      ],
      [
        { at: 1 / 3, beats: 0.3, velocity: 0.28 },
        { at: 2 / 3, beats: 0.3, velocity: 0.3 },
        { at: 4 / 3, beats: 0.3, velocity: 0.28 },
        { at: 5 / 3, beats: 0.3, velocity: 0.3 },
      ],
    ),
  },
};

/** Corcheas con swing: la segunda de cada pulso cae a dos tercios. */
const shuffle = (beats: number, strong: number, weak: number): BarPattern['drums'] =>
  Array.from({ length: beats }, (_, beat) => [
    { at: beat, piece: 'hat' as const, velocity: strong },
    { at: beat + 2 / 3, piece: 'hat' as const, velocity: weak },
  ]).flat();

const BLUES: BandStyle = {
  id: 'blues',
  label: 'Blues',
  description:
    'Shuffle: corcheas con swing, bajo caminando por la raíz, la tercera y la quinta, y el acorde marcado en 1 y 3. Para blues y ritmos con balanceo.',
  tempo: 100,
  sound: { bass: 'electric', pad: 'organ' },
  patterns: {
    '4/4': pattern(
      [
        { at: 0, note: 'root', beats: 0.9, velocity: 0.85 },
        { at: 1, note: 'third', beats: 0.9, velocity: 0.65 },
        { at: 2, note: 'fifth', beats: 0.9, velocity: 0.7 },
        { at: 3, note: 'third', beats: 0.9, velocity: 0.65 },
      ],
      [
        { at: 0, piece: 'kick', velocity: 0.85 },
        { at: 2, piece: 'kick', velocity: 0.75 },
        { at: 1, piece: 'snare', velocity: 0.65 },
        { at: 3, piece: 'snare', velocity: 0.65 },
        ...shuffle(4, 0.4, 0.25),
      ],
      [
        { at: 0, beats: 1.5, velocity: 0.32 },
        { at: 2, beats: 1.5, velocity: 0.3 },
      ],
    ),
  },
};

/** Los estilos de la banda fantasma (ADR 0015 y 0019). */
export const BAND_STYLES: readonly BandStyle[] = [
  BALADA,
  POP,
  VALS,
  REGGAETON,
  CLASICO,
  FOLK,
  BLUES,
];

/** `auto`: el estilo que indica la canción o, si no indica ninguno, el que pide su compás. */
export const AUTO_BAND_STYLE = 'auto';
export const DEFAULT_BAND_STYLE = 'pop';

export function bandStyleById(id: string): BandStyle {
  return BAND_STYLES.find((style) => style.id === id) ?? (BAND_STYLES[1] as BandStyle);
}

export function isBandStyle(id: string | null | undefined): id is string {
  return id !== null && id !== undefined && BAND_STYLES.some((style) => style.id === id);
}

/** Estilo por defecto de una métrica: en tres, vals; en dos, folk; en seis tiempos compuestos, balada; el resto, pop. */
export function styleForTime(time: { numerator: number; denominator: number }): string {
  const { numerator, denominator } = time;
  if (denominator === 8 && numerator >= 6 && numerator % 3 === 0) return 'balada';
  if (numerator === 3) return 'vals';
  if (numerator === 2) return 'folk';
  return 'pop';
}

export interface ResolvedBandStyle {
  style: BandStyle;
  /** `manual`: elegido por el usuario; `cancion`: lo indica la canción; `compas`: se deduce del compás. */
  origin: 'manual' | 'cancion' | 'compas';
}

/** El estilo que suena: el elegido, o con `auto` el de la canción y, a falta de él, el del compás. */
export function resolveBandStyle(
  choice: string,
  song: { style: string | null; time: { numerator: number; denominator: number } },
): ResolvedBandStyle {
  if (choice !== AUTO_BAND_STYLE && isBandStyle(choice)) {
    return { style: bandStyleById(choice), origin: 'manual' };
  }
  if (isBandStyle(song.style)) return { style: bandStyleById(song.style), origin: 'cancion' };
  return { style: bandStyleById(styleForTime(song.time)), origin: 'compas' };
}
