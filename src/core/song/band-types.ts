export type DrumPiece = 'kick' | 'snare' | 'hat';

/** Un sonido de la banda en un pulso de la canción (no del reloj de reproducción). */
export type BandEvent =
  | {
      type: 'note';
      /** Pulso de la canción, con fracción. */
      beat: number;
      track: 'bass' | 'pad';
      midi: number;
      /** Duración en pulsos. */
      beats: number;
      velocity: number;
    }
  | { type: 'drum'; beat: number; piece: DrumPiece; velocity: number };

/** Instrumento del bajo de la banda: contrabajo y bajo eléctrico (muestras) o un sub de síntesis. */
export type BassSound = 'contrabass' | 'electric' | 'sub';
/** Instrumento del acorde de la banda: violín, órgano o guitarra acústica (muestras) o una nota corta sintética. */
export type PadSound = 'violin' | 'organ' | 'guitar' | 'stab';

export interface BandSound {
  bass: BassSound;
  pad: PadSound;
}

export type BassNote = 'root' | 'third' | 'fifth' | 'octave';

/** Golpe de bajo: `at` son pulsos desde el inicio del compás. */
export interface BassHit {
  at: number;
  note: BassNote;
  beats: number;
  velocity: number;
}

export interface DrumHit {
  at: number;
  piece: DrumPiece;
  velocity: number;
}

/** Ataque del pad (el acorde en estado conducido) y cuánto se sostiene. */
export interface PadHit {
  at: number;
  beats: number;
  velocity: number;
}

export interface BarPattern {
  bass: readonly BassHit[];
  drums: readonly DrumHit[];
  pad: readonly PadHit[];
}

/**
 * Estilo de la banda como datos (ADR 0015). Los patrones se indican por métrica ("4/4", "3/4",
 * "6/8"); sin patrón para la métrica de la canción se usa uno genérico.
 */
export interface BandStyle {
  id: string;
  label: string;
  description: string;
  /** Tempo con el que suena bien el estilo, para sugerirlo al elegirlo. */
  tempo: number;
  /** Con qué instrumentos suenan el bajo y el acorde (ADR 0021). */
  sound: BandSound;
  patterns: Readonly<Record<string, BarPattern>>;
}
