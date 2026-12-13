import { parseBackup, type BackupFile, type BackupTable } from '../core/backup/format';
import {
  createBackupRepo,
  reportChanges,
  type BackupRepo,
  type ImportMode,
  type ImportReport,
} from '../data/backup-repo';
import { db } from '../data/db';

/** Nombre de cada tabla en los resúmenes. */
export const TABLE_LABELS: Record<BackupTable, string> = {
  settings: 'ajustes',
  chordMastery: 'registros de dominio',
  songs: 'canciones',
  practiceSessions: 'sesiones de práctica',
  practiceAttempts: 'intentos',
  practiceDays: 'días de práctica',
  calibrationProfiles: 'perfiles de calibración',
  midiSessions: 'sesiones MIDI',
  labelledTakes: 'tomas de audio',
};

/** Exportar e importar la copia de seguridad (ADR 0031). */
export class BackupState {
  includeRecordings = $state(true);
  busy = $state(false);
  /** Error de la última operación, o null. */
  error = $state<string | null>(null);
  /** Copia leída y validada a la espera de que el usuario elija cómo importarla. */
  pending = $state.raw<BackupFile | null>(null);
  pendingName = $state('');
  mode = $state<ImportMode>('merge');
  /** Resultado de la última importación. */
  report = $state<ImportReport | null>(null);
  /** Aviso de que se descargó la copia. */
  exported = $state<string | null>(null);

  readonly #repo: BackupRepo;
  readonly #appVersion: string;

  constructor(repo: BackupRepo, appVersion: string) {
    this.#repo = repo;
    this.#appVersion = appVersion;
  }

  /** Texto JSON de la copia, listo para descargar. */
  async buildExport(): Promise<string> {
    this.error = null;
    this.exported = null;
    this.busy = true;
    try {
      return await this.#repo.export({
        appVersion: this.#appVersion,
        includeRecordings: this.includeRecordings,
      });
    } catch {
      this.error = 'No se pudo preparar la copia de seguridad.';
      throw new Error(this.error);
    } finally {
      this.busy = false;
    }
  }

  /** Lee un archivo elegido por el usuario y lo deja pendiente si es válido. */
  async load(file: { name: string; text(): Promise<string> }): Promise<boolean> {
    this.error = null;
    this.report = null;
    this.pending = null;
    let text: string;
    try {
      text = await file.text();
    } catch {
      this.error = 'No se pudo leer el archivo.';
      return false;
    }
    const result = parseBackup(text);
    if (!result.ok) {
      this.error = result.error;
      return false;
    }
    this.pending = result.backup;
    this.pendingName = file.name;
    return true;
  }

  cancel(): void {
    this.pending = null;
    this.error = null;
  }

  /** Importa la copia pendiente. Devuelve el resultado, o null si falló (la base queda intacta). */
  async apply(): Promise<ImportReport | null> {
    const backup = this.pending;
    if (!backup) return null;
    this.busy = true;
    this.error = null;
    try {
      this.report = await this.#repo.import(backup, this.mode);
      this.pending = null;
      return this.report;
    } catch {
      this.error = 'La importación falló y no se ha cambiado ningún dato.';
      return null;
    } finally {
      this.busy = false;
    }
  }

  get changes(): number {
    return this.report ? reportChanges(this.report) : 0;
  }
}

export const backup = new BackupState(createBackupRepo(db), __APP_VERSION__);
