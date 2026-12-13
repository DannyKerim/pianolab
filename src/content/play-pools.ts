import { buildChord, type Chord, type ChordQuality } from '../core/theory';

/** Ejercicio del modo Tocar: de qué acordes pide la app uno al azar. */
export interface PlayPool {
  id: string;
  label: string;
  chords: readonly Chord[];
}

function roots(qualities: readonly ChordQuality[]): Chord[] {
  return qualities.flatMap((quality) =>
    Array.from({ length: 12 }, (_, pitchClass) => buildChord(pitchClass, quality)),
  );
}

export const PLAY_POOLS: readonly PlayPool[] = [
  {
    id: 'basic',
    label: 'Nivel 1: los acordes de Do mayor',
    chords: [
      buildChord(0, 'major'),
      buildChord(5, 'major'),
      buildChord(7, 'major'),
      buildChord(9, 'minor'),
      buildChord(2, 'minor'),
      buildChord(4, 'minor'),
    ],
  },
  { id: 'triads', label: 'Nivel 2: mayores y menores', chords: roots(['major', 'minor']) },
  {
    id: 'triads-all',
    label: 'Nivel 3: también disminuidos y aumentados',
    chords: roots(['major', 'minor', 'diminished', 'augmented']),
  },
  {
    id: 'sevenths',
    label: 'Nivel 4: acordes de séptima',
    chords: roots(['dominant7', 'major7', 'minor7', 'halfDiminished7', 'diminished7']),
  },
  { id: 'colors', label: 'Nivel 5: suspendidos y add9', chords: roots(['sus2', 'sus4', 'add9']) },
];

export function playPoolById(id: string): PlayPool | undefined {
  return PLAY_POOLS.find((pool) => pool.id === id);
}
