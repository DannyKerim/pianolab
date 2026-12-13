import type { CalibrationProfile } from '../core/listen';
import type { PianoLabDB } from './db';

export function createProfilesRepo(database: PianoLabDB) {
  return {
    /** Todos los perfiles, del más reciente al más antiguo. */
    async list(): Promise<CalibrationProfile[]> {
      return database.calibrationProfiles.orderBy('updatedAt').reverse().toArray();
    },

    async get(id: string): Promise<CalibrationProfile | undefined> {
      return database.calibrationProfiles.get(id);
    },

    async save(profile: CalibrationProfile): Promise<void> {
      await database.calibrationProfiles.put(profile);
    },

    async remove(id: string): Promise<void> {
      await database.calibrationProfiles.delete(id);
    },
  };
}

export type ProfilesRepo = ReturnType<typeof createProfilesRepo>;
