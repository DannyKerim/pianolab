/**
 * idle: sin cargar; loading: bajando samples (suena el sintetizador de reserva);
 * ready: piano cargado; fallback: la descarga falló y sigue el sintetizador.
 */
export type AudioStatus = 'idle' | 'loading' | 'ready' | 'fallback';

export type ChordMode = 'block' | 'arpeggio';

/** Pistas de la banda y del metrónomo, con volumen propio. */
export type BandTrack = 'bass' | 'drums' | 'pad' | 'click';

export type DrumPiece = 'kick' | 'snare' | 'hat';

/**
 * Sonido programado en el reloj del audio. `at` son segundos de `AudioOut.audioTime()` y las
 * duraciones también van en segundos (ADR 0013).
 */
export type ScheduledEvent =
  | { type: 'click'; at: number; accent: boolean }
  | {
      type: 'note';
      track: 'bass' | 'pad';
      at: number;
      midi: number;
      duration: number;
      velocity: number;
    }
  | { type: 'drum'; at: number; piece: DrumPiece; velocity: number };

import type { BandSound } from '../../core/song';

/** Interfaz mínima del audio de salida. Los componentes dependen de ella, no de Tone.js. */
export interface AudioOut {
  readonly status: AudioStatus;
  /** Avisa de cada cambio de estado. Devuelve la función para cancelar. */
  subscribe(listener: (status: AudioStatus) => void): () => void;
  /** Carga el motor y crea el contexto sin sonar ni descargar samples. Se puede llamar sin gesto. */
  prepare(): Promise<void>;
  /** Desbloquea el AudioContext (llamar dentro de un gesto) y descarga los samples la primera vez. */
  load(): Promise<void>;
  /** Mantiene la nota sonando hasta `noteOff`. */
  noteOn(midi: number, velocity?: number): void;
  noteOff(midi: number): void;
  /** Toca una nota con duración fija. */
  playNote(midi: number, durationSeconds?: number): void;
  playChord(midis: readonly number[], mode?: ChordMode): void;
  /** Clic corto de metrónomo; el acento marca el primer pulso del compás. */
  click(accent?: boolean): void;
  /**
   * Baja (o devuelve) el volumen de lo que toca la app, salvo el metrónomo, para que el micrófono
   * oiga mejor al usuario en la ventana de validación (apartado 5.5).
   */
  duck(on: boolean): void;
  /** Segundos del reloj del audio (el del `AudioContext`), o null mientras no hay contexto. */
  audioTime(): number | null;
  /** Programa sonidos en el reloj del audio. Lo que ya pasó suena de inmediato. */
  schedule(events: readonly ScheduledEvent[]): void;
  /** Instrumentos del bajo y del acorde de la banda; baja los samples que haga falta para que estén listos al empezar. */
  setBandSound(sound: BandSound): void;
  /** Volumen de una pista de la banda o del metrónomo, en dB (0 es el nivel de base). */
  setTrackVolume(track: BandTrack, db: number): void;
  /** Descarta lo programado que aún no ha sonado y corta las voces de la banda. */
  cancelScheduled(): void;
  /**
   * Mantiene despierta la salida de audio mientras se usa la app, con un tono inaudible, para que
   * un dispositivo que se duerme en el silencio no se coma el principio del siguiente sonido.
   */
  keepAwake(enabled: boolean, level?: 'normal' | 'alto'): void;
  /** Corta todo lo que suena y cancela los arpegios pendientes. */
  stop(): void;
}
