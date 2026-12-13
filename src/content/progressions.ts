import type { KeyMode, ProgressionStep } from '../core/theory';
import type { SongReference } from './feelings';

export interface ProgressionDef {
  id: string;
  name: string;
  /** Modo en el que está escrita. En el otro modo se toca con las notas de la relativa. */
  mode: KeyMode;
  steps: readonly ProgressionStep[];
  /** Tempo sugerido en pulsos por minuto. */
  tempo: number;
  description: string;
  references: SongReference[];
}

const bar = (
  degree: ProgressionStep['degree'],
  quality: ProgressionStep['quality'],
  beats = 4,
): ProgressionStep => ({ degree, quality, beats });

/** Redacción propia. Las referencias son canciones donde la progresión se reconoce con facilidad. */
export const PROGRESSIONS: readonly ProgressionDef[] = [
  {
    id: 'cincuenta',
    name: 'La de los 50',
    mode: 'major',
    tempo: 84,
    steps: [bar(1, 'major'), bar(6, 'minor'), bar(4, 'major'), bar(5, 'major')],
    description:
      'Tónica, relativo, subdominante y dominante. Es la progresión del doo-wop de los años cincuenta: baja con calma hasta el IV y se tensa en el V para volver a empezar.',
    references: [
      { title: 'Stand by Me', artist: 'Ben E. King' },
      { title: 'Earth Angel', artist: 'The Penguins' },
    ],
  },
  {
    id: 'pop',
    name: 'Los cuatro acordes del pop',
    mode: 'major',
    tempo: 100,
    steps: [bar(1, 'major'), bar(5, 'major'), bar(6, 'minor'), bar(4, 'major')],
    description:
      'I-V-vi-IV sostiene cientos de canciones. El vi llega con una nota de melancolía y el IV la suaviza antes de volver a casa.',
    references: [
      { title: 'Let It Be', artist: 'The Beatles' },
      { title: 'No Woman, No Cry', artist: 'Bob Marley' },
      { title: 'Someone Like You', artist: 'Adele' },
    ],
  },
  {
    id: 'andaluza',
    name: 'Cadencia andaluza',
    mode: 'minor',
    tempo: 76,
    steps: [bar(1, 'minor'), bar(7, 'major'), bar(6, 'major'), bar(5, 'major')],
    description:
      'Cuatro acordes que bajan por grados en modo menor: i, VII, VI y V. El V mayor al final deja la frase en suspenso y pide volver a empezar.',
    references: [
      { title: 'Hit the Road Jack', artist: 'Ray Charles' },
      { title: 'Entre dos aguas', artist: 'Paco de Lucía' },
    ],
  },
  {
    id: 'ii-v-i',
    name: 'ii-V-I',
    mode: 'major',
    tempo: 96,
    steps: [bar(2, 'minor7'), bar(5, 'dominant7'), bar(1, 'major7', 8)],
    description:
      'La cadencia del jazz: el ii prepara, el V tensa y el I descansa. Cada acorde lleva su séptima, y el último dura el doble para que se note el reposo.',
    references: [
      { title: 'Autumn Leaves', artist: 'Nat King Cole' },
      { title: 'Fly Me to the Moon', artist: 'Frank Sinatra' },
    ],
  },
  {
    id: 'canon',
    name: 'Canon de Pachelbel',
    mode: 'major',
    tempo: 76,
    steps: [
      bar(1, 'major', 2),
      bar(5, 'major', 2),
      bar(6, 'minor', 2),
      bar(3, 'minor', 2),
      bar(4, 'major', 2),
      bar(1, 'major', 2),
      bar(4, 'major', 2),
      bar(5, 'major', 2),
    ],
    description:
      'Ocho acordes, cada uno a dos pulsos, sobre un bajo que da vueltas en bucle. La melodía cambia y la base sigue igual, por eso se oye en tantas canciones.',
    references: [
      { title: 'Canon en re mayor', artist: 'Johann Pachelbel' },
      { title: 'Basket Case', artist: 'Green Day' },
    ],
  },
  {
    id: 'blues-12',
    name: 'Blues de 12 compases',
    mode: 'major',
    tempo: 104,
    steps: [
      bar(1, 'dominant7'),
      bar(1, 'dominant7'),
      bar(1, 'dominant7'),
      bar(1, 'dominant7'),
      bar(4, 'dominant7'),
      bar(4, 'dominant7'),
      bar(1, 'dominant7'),
      bar(1, 'dominant7'),
      bar(5, 'dominant7'),
      bar(4, 'dominant7'),
      bar(1, 'dominant7'),
      bar(5, 'dominant7'),
    ],
    description:
      'Doce compases sobre I7, IV7 y V7. Todos los acordes llevan séptima de dominante, y el último V7 prepara la vuelta al principio.',
    references: [
      { title: 'Johnny B. Goode', artist: 'Chuck Berry' },
      { title: 'Sweet Home Chicago', artist: 'Robert Johnson' },
    ],
  },
];

export function progressionById(id: string): ProgressionDef | undefined {
  return PROGRESSIONS.find((progression) => progression.id === id);
}
