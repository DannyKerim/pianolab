import type { Chord } from '../../core/theory/types';

/** Origen de un fotograma. */
export type InputSourceKind = 'touch' | 'pc-keyboard' | 'midi' | 'mic';

/**
 * Estado de lo que suena en un instante (apartado 4.3 del plan). Lo emiten todas las entradas,
 * de modo que el motor de práctica no sabe de dónde viene el sonido.
 */
export interface ChordFrame {
  /** Milisegundos en la línea de tiempo de `performance.now()` (ADR 0008). */
  t: number;
  source: InputSourceKind;
  /** Notas MIDI que suenan, de grave a aguda. Exactas salvo en el micrófono. */
  notes: readonly number[];
  /** 12 energías por clase de nota. Solo el micrófono la rellena. */
  chroma: readonly number[] | null;
  /** De 0 a 1. Siempre 1 con MIDI, toque y teclado. */
  confidence: number;
  /** El fotograma contiene un ataque nuevo. */
  onset: boolean;
  /** La nota que se acaba de atacar, si `onset` es verdadero y la fuente lo sabe. */
  attack?: number;
  /** Velocidad de cada nota que suena (0 a 1), solo en fuentes que la conocen. */
  velocities?: Readonly<Record<number, number>>;
  /** Pedal de sustain pisado. */
  sustain?: boolean;
}

/** Evento bruto de una entrada de teclas. Es también el formato de las sesiones grabadas. */
export type NoteEvent =
  | { t: number; kind: 'on'; midi: number; velocity: number }
  | { t: number; kind: 'off'; midi: number }
  | { t: number; kind: 'sustain'; down: boolean };

export type FrameListener = (frame: ChordFrame) => void;
export type EventListener = (event: NoteEvent) => void;

/** Interfaz común de toque, teclado del ordenador, MIDI y micrófono. */
export interface InputSource {
  readonly kind: InputSourceKind;
  /** Hay un dispositivo o una escucha en marcha. Un MIDI activo tiene prioridad sobre el micrófono. */
  readonly active: boolean;
  /** Empieza a emitir. Puede pedir permisos. */
  start(): Promise<void>;
  /** Deja de emitir y suelta las notas que quedaran sonando. */
  stop(): void;
  /** Avisa de cada cambio. Devuelve la función para cancelar. */
  subscribe(listener: FrameListener): () => void;
  /** Acordes que se esperan ahora. Solo lo usan las fuentes que estiman (el micrófono). */
  expect?(chords: readonly Chord[] | null): void;
}
