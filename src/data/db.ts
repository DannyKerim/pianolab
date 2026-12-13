import Dexie, { type EntityTable } from 'dexie';
import type { CalibrationProfile, LabelledTake } from '../core/listen';
import type { MasteryRecord } from '../core/practice';
import type { MidiSession } from '../engines/input';
import type { PracticeDay } from './days-repo';
import type { AttemptRecord, PracticeSessionRecord } from './practice-repo';
import type { StoredSong } from './songs-repo';
import type { AppSettings } from './types';

/**
 * Base de datos local de PianoLab.
 *
 * Migraciones: cada cambio de esquema añade un nuevo `this.version(n)` con su `.upgrade()`
 * si hace falta transformar datos. Nunca se edita una versión ya publicada.
 */
export class PianoLabDB extends Dexie {
  settings!: EntityTable<AppSettings, 'id'>;
  /** Repetición espaciada (Fase 2): un registro por elemento que se practica. */
  chordMastery!: EntityTable<MasteryRecord, 'id'>;
  /** Sesiones MIDI grabadas (Fase 3), opcionales, para usarlas como datos de prueba. */
  midiSessions!: EntityTable<MidiSession, 'id'>;
  /** Perfiles de calibración del micrófono (Fase 4). */
  calibrationProfiles!: EntityTable<CalibrationProfile, 'id'>;
  /** Tomas de audio con su MIDI para la regresión del detector (Fase 4, ADR 0011). */
  labelledTakes!: EntityTable<LabelledTake, 'id'>;
  /** Biblioteca de canciones (Fase 5, ADR 0014): el texto original y sus datos de búsqueda. */
  songs!: EntityTable<StoredSong, 'id'>;
  /** Sesiones de práctica del Escenario (Fase 6, ADR 0028): una por cada vez que se pulsa Empezar. */
  practiceSessions!: EntityTable<PracticeSessionRecord, 'id'>;
  /** Intentos de cada sesión: un acorde de la canción en una vuelta. */
  practiceAttempts!: EntityTable<AttemptRecord, 'id'>;
  /** Práctica acumulada por día natural, para el objetivo y la racha (Fase 7, ADR 0032). */
  practiceDays!: EntityTable<PracticeDay, 'day'>;

  constructor(name = 'pianolab') {
    super(name);
    this.version(1).stores({
      settings: 'id',
    });
    this.version(2).stores({
      chordMastery: 'id, kind, dueAt',
    });
    this.version(3).stores({
      midiSessions: 'id, startedAt',
    });
    this.version(4).stores({
      calibrationProfiles: 'id, updatedAt',
      labelledTakes: 'id, createdAt',
    });
    this.version(5).stores({
      songs: 'id, title, artist, updatedAt',
    });
    this.version(6).stores({
      practiceSessions: 'id, songId, startedAt, [songId+startedAt]',
      practiceAttempts: '++id, sessionId',
    });
    this.version(7)
      .stores({
        practiceDays: 'day',
      })
      .upgrade((tx) =>
        // Quien ya usaba la app no vuelve a ver la bienvenida de primer uso.
        tx.table('settings').toCollection().modify({ onboardingDone: true }),
      );
  }
}

export const db = new PianoLabDB();
