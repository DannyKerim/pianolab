import type { Chord } from '../theory/types';
import type { Key } from '../theory/keys';
import type { Figure } from './figures';

export interface TimeSignature {
  numerator: number;
  denominator: number;
}

export type SectionKind = 'verse' | 'chorus' | 'bridge' | 'intro' | 'outro' | 'other';

/** Unidad mínima del carril: un acorde con su inicio y duración en pulsos de la canción. */
export interface ChordEvent {
  /** Símbolo tal como está escrito ("Cmaj7", "Do", "N.C."). */
  symbol: string;
  /** El acorde que suena, o null en un silencio (`N.C.`) o en un símbolo que no se reconoce. */
  chord: Chord | null;
  /** El símbolo se simplificó a la calidad más cercana (un 9 suena como 7, ADR 0016). */
  simplified: boolean;
  /** Pulso de inicio desde el principio de la canción. */
  startBeat: number;
  /** Duración en pulsos. */
  beats: number;
  /** Compás (desde 0) y sección (índice en `Song.sections`). */
  bar: number;
  section: number;
  /** Línea del texto original (desde 1). */
  line: number;
  /**
   * Solo en la parte de una mano: cómo se toca el acorde (arpegio, patrón o notas sueltas, ADR
   * 0029). Sin ella, en bloque.
   */
  figure?: Figure;
}

export interface Bar {
  index: number;
  startBeat: number;
  beats: number;
  section: number;
  /** Posiciones en `Song.events` de los acordes de este compás. */
  events: number[];
}

export interface Section {
  name: string;
  kind: SectionKind;
  /** Primer compás y cantidad de compases. */
  startBar: number;
  barCount: number;
  startBeat: number;
  beats: number;
}

/** Línea de letra: lo que va antes del primer acorde y, tras cada acorde, su texto. */
export interface LyricLine {
  section: number;
  /** Línea del texto original (desde 1). */
  line: number;
  lead: string;
  parts: { event: number; text: string }[];
}

/** Los acordes que toca cada mano cuando la canción los define aparte (ADR 0023). */
export interface SongHands {
  right: ChordEvent[];
  left: ChordEvent[];
}

export interface Song {
  title: string;
  artist: string;
  /** Tonalidad indicada en el texto, o null si no se indicó o no se entendió. */
  key: Key | null;
  /** Estilo de la banda que indica la canción (`{style: clasico}`), sin acentos ni mayúsculas, o null. */
  style: string | null;
  /** Tempo en pulsos por minuto (el pulso es el del compás, ADR 0016). */
  tempo: number;
  time: TimeSignature;
  /** Pulsos de un compás con la métrica de la canción. */
  beatsPerBar: number;
  sections: Section[];
  bars: Bar[];
  events: ChordEvent[];
  lines: LyricLine[];
  /**
   * Acordes de cada mano, con su propio ritmo dentro del compás, o null si la canción no los
   * separa (las dos manos tocan los acordes de `events`).
   */
  hands: SongHands | null;
  totalBeats: number;
}

export interface ParseError {
  /** Línea del texto (desde 1). */
  line: number;
  message: string;
  severity: 'error' | 'warning';
}

export interface ParseResult {
  song: Song;
  errors: ParseError[];
}
