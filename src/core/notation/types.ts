import type { TimeSignature } from '../song/types';
import type { Key } from '../theory/keys';

/** Clave del pentagrama. */
export type Clef = 'treble' | 'bass';

/** Mano a la que pertenece un pentagrama; `single` es el de una mano (el acorde entero). */
export type StaffId = 'right' | 'left' | 'single';

/** Nota con su ortografía americana sin octava ("F#"), que decide su línea y su alteración. */
export interface ScoreNote {
  midi: number;
  name: string;
}

/** Un golpe de un pentagrama: notas que empiezan juntas (vacío es un silencio). En pulsos. */
export interface ScoreEvent {
  start: number;
  beats: number;
  notes: ScoreNote[];
  /** Posición del acorde de origen (en la lista de la mano o de la canción). */
  ref: number;
}

export interface ScoreStaff {
  id: StaffId;
  clef: Clef;
  events: ScoreEvent[];
}

/** Cifrado sobre el pentagrama: la raíz grande y el resto pequeño, como en una partitura de acordes. */
export interface ScoreChord {
  start: number;
  /** Posición del acorde en la canción o en la progresión. */
  ref: number;
  root: string;
  suffix: string;
  /** Nombre completo para lectores de pantalla. */
  label: string;
}

export interface ScoreLyric {
  start: number;
  text: string;
}

export interface ScoreBar {
  start: number;
  beats: number;
  /** Nombre de la sección si el compás la abre, o null. */
  section: string | null;
}

/** Todo lo que se dibuja: compases, pentagramas, cifrado y letra (los tiempos, en pulsos). */
export interface ScoreInput {
  time: TimeSignature;
  key: Key | null;
  bars: ScoreBar[];
  staves: ScoreStaff[];
  chords: ScoreChord[];
  lyrics: ScoreLyric[];
  /** Nombre de cada nota dentro de su cabeza (la "pista" de nota). */
  labels: boolean;
  /** Cómo se escribe el nombre de cada cabeza ("sol", "G"). */
  labelOf: (name: string) => string;
}
