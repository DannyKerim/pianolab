import type { PracticeMode } from '../core/practice/modes';
import type { PracticePart } from '../core/practice/parts';
import type { PassRamp, RampMode } from '../core/practice/ramp';
import type { Notation } from '../core/theory/types';
import type { ThemePreference } from '../ui/theme/theme';

export type { Notation };

export interface AppSettings {
  id: 'app';
  theme: ThemePreference;
  notation: Notation;
  /** Muestra, junto a cada nombre, el de la notación que no está activa. */
  showAltNotation: boolean;
  /** Dispositivo MIDI elegido (su id) o `all` para escuchar todos. */
  midiDeviceId: string;
  /** Hace sonar con el piano de la app las notas que llegan por MIDI. Apagado: el teclado ya suena solo. */
  midiSound: boolean;
  /** Validación de acordes (apartado 5.5 del plan): todo apagado es la configuración permisiva. */
  strictOctave: boolean;
  strictDuplicates: boolean;
  strictInversion: boolean;
  /** Graba las sesiones MIDI en el dispositivo (apagado por defecto). */
  recordMidi: boolean;
  /** Perfil de calibración del micrófono en uso, o null si no hay ninguno. */
  activeProfileId: string | null;
  /** Se practica con auriculares: la app no se oye por el micrófono (apartado 5.5). */
  headphones: boolean;
  /** Cuánto antes del pulso se acepta un acorde adelantado, en ms (ventana temporal). */
  timingWindowMs: number;
  /** Graba tomas de audio y MIDI para el conjunto etiquetado (apagado por defecto). */
  recordTakes: boolean;
  /** Mantiene despierta la salida de audio con un tono inaudible mientras se usa la app. */
  keepAudioAwake: boolean;
  /** Nivel del tono de mantenimiento: `alto` por si el normal no evita que la salida se duerma. */
  keepAudioAwakeLevel: 'normal' | 'alto';
  /** Ejemplos que la biblioteca ya recibió: los nuevos de cada versión se añaden una sola vez, aunque se borren. */
  seenExamples: string[];
  /** Revisión de los ejemplos que la biblioteca ya tiene al día (los editados por el usuario no se tocan). */
  examplesRevision: number;
  /** Última canción abierta en el Escenario, o null. */
  lastSongId: string | null;
  /** Escenario: la banda fantasma y el metrónomo suenan. */
  stageBand: boolean;
  stageMetronome: boolean;
  /** Estilo de la banda: un id de `BAND_STYLES` o `auto` (el de la canción o, a falta de él, el de su compás). */
  bandStyleId: string;
  /** Compases de cuenta previa antes de la canción (0 a 2). */
  countInBars: number;
  /** Volumen de cada pista, de 0 a 100 (80 es el nivel de base). */
  trackVolumes: Record<'bass' | 'drums' | 'pad' | 'click', number>;
  /** Escenario: cómo se practica (modo de validación, Fase 6). */
  stagePractice: StagePracticePrefs;
  /** Muestra las progresiones y canciones en pentagrama en lugar del carril de acordes (ADR 0029). */
  staffView: boolean;
  /** En el pentagrama, el nombre de cada nota dentro de su cabeza. */
  staffNoteNames: boolean;
  /** Pegatinas con el nombre de la nota en las teclas blancas del piano. */
  keyStickers: boolean;
  /** La bienvenida de primer uso ya se vio (o se saltó) y no vuelve a salir. */
  onboardingDone: boolean;
  /** Respuesta a «¿tienes un teclado MIDI?» de la bienvenida. */
  hasMidi: boolean;
  /** Objetivo diario de práctica en minutos (0 lo desactiva), ADR 0032. */
  dailyGoalMinutes: number;
  /** Aviso al abrir la app pasada la hora si el objetivo del día no está cumplido. */
  reminderEnabled: boolean;
  /** Hora del aviso, `HH:MM`. */
  reminderTime: string;
  /** Día (`AAAA-MM-DD`) en que ya se avisó, para no repetirlo. */
  lastReminderDay: string | null;
}

/** Preferencias de práctica del Escenario. */
export interface StagePracticePrefs {
  mode: PracticeMode;
  /** Qué se valida: ambas manos, solo el acorde o solo el bajo. */
  part: PracticePart;
  /** Rampa de tempo y, por pasadas, su partida, paso y umbral. */
  rampMode: RampMode;
  passRamp: PassRamp;
}
