export type Notation = 'americana' | 'latina';

export type TriadQuality = 'major' | 'minor' | 'diminished' | 'augmented';

/** Papel de una nota dentro de la triada. */
export type TriadRole = 'root' | 'third' | 'fifth';

export interface TriadNote {
  role: TriadRole;
  /** Nombre con la enarmonía correcta y sin octava, en notación americana interna ("Bb", "F#", "Cb"). */
  name: string;
  /** Clase de nota, de 0 (Do) a 11 (Si). */
  pitchClass: number;
  /** Intervalo desde la raíz en forma abreviada de Tonal ("1P", "3m", "5A"). */
  interval: string;
  /** Semitonos desde la raíz. */
  semitones: number;
}

export interface Triad {
  /** Clase de nota de la raíz, de 0 a 11. */
  rootPitchClass: number;
  quality: TriadQuality;
  /** Raíz, tercera y quinta, en ese orden. */
  notes: [TriadNote, TriadNote, TriadNote];
}

export interface TriadMidiNote extends TriadNote {
  midi: number;
}

/** Cambio de una nota al pasar de un acorde a otro. */
export interface TriadChange {
  role: TriadRole;
  from: TriadNote;
  to: TriadNote;
  /** Movimiento de la voz en semitonos por el camino más corto (positivo sube). */
  movement: number;
}

export interface TriadDiff {
  from: Triad;
  to: Triad;
  sameRoot: boolean;
  /** Solo las voces que se mueven; vacío si los acordes son idénticos. */
  changes: TriadChange[];
}

/** Calidades de acorde. Las cuatro primeras son las triadas de la Fase 1. */
export type ChordQuality =
  | TriadQuality
  | 'dominant7'
  | 'major7'
  | 'minor7'
  | 'halfDiminished7'
  | 'diminished7'
  | 'sus2'
  | 'sus4'
  | 'add9';

/** Papel de una nota dentro del acorde. `ext` agrupa la segunda, la cuarta y la novena. */
export type ChordRole = TriadRole | 'seventh' | 'ext';

export type ChordNote = Omit<TriadNote, 'role'> & { role: ChordRole };

/** Nota grave añadida por la mano izquierda (acorde con bajo, "C/E"). */
export interface ChordBass {
  /** Nombre con la enarmonía correcta y sin octava. */
  name: string;
  pitchClass: number;
}

/**
 * Acorde general. Un `Triad` es un `Chord` válido: la Fase 1 sigue funcionando sin cambios.
 */
export interface Chord {
  rootPitchClass: number;
  quality: ChordQuality;
  /** Notas en orden de apilado: raíz, tercera (o su sustituta), quinta y la nota extra. */
  notes: readonly ChordNote[];
  bass?: ChordBass | null;
}

export interface ChordMidiNote extends ChordNote {
  midi: number;
}

/**
 * Cambio de una voz entre dos acordes. Con `from` y `to` es un movimiento; solo `to` es una
 * nota que entra y solo `from` una que desaparece.
 */
export interface ChordChange {
  role: ChordRole;
  from: ChordNote | null;
  to: ChordNote | null;
  /** Movimiento de la voz en semitonos por el camino más corto (positivo sube). 0 si entra o sale. */
  movement: number;
}

export interface ChordDiff {
  from: Chord;
  to: Chord;
  sameRoot: boolean;
  changes: ChordChange[];
}
