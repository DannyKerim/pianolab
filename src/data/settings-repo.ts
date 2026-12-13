import { FLUID_MODE } from '../core/practice/modes';
import { DEFAULT_GOAL_MINUTES, DEFAULT_REMINDER_TIME } from '../core/practice/progress';
import { DEFAULT_PASS_RAMP } from '../core/practice/ramp';
import type { PianoLabDB } from './db';
import type { AppSettings } from './types';

export const DEFAULT_SETTINGS: AppSettings = {
  id: 'app',
  theme: 'system',
  notation: 'americana',
  showAltNotation: false,
  midiDeviceId: 'all',
  midiSound: false,
  strictOctave: false,
  strictDuplicates: false,
  strictInversion: false,
  recordMidi: false,
  activeProfileId: null,
  headphones: false,
  timingWindowMs: 150,
  recordTakes: false,
  keepAudioAwake: true,
  keepAudioAwakeLevel: 'normal',
  seenExamples: [],
  examplesRevision: 1,
  lastSongId: null,
  stageBand: true,
  stageMetronome: true,
  bandStyleId: 'auto',
  countInBars: 1,
  trackVolumes: { bass: 80, drums: 80, pad: 80, click: 80 },
  stagePractice: {
    mode: { ...FLUID_MODE },
    part: 'both',
    rampMode: 'off',
    passRamp: { ...DEFAULT_PASS_RAMP },
  },
  staffView: false,
  staffNoteNames: true,
  keyStickers: false,
  onboardingDone: false,
  hasMidi: false,
  dailyGoalMinutes: DEFAULT_GOAL_MINUTES,
  reminderEnabled: false,
  reminderTime: DEFAULT_REMINDER_TIME,
  lastReminderDay: null,
};

export type SettingsPatch = Partial<Omit<AppSettings, 'id'>>;

export function createSettingsRepo(database: PianoLabDB) {
  return {
    async load(): Promise<AppSettings> {
      const stored = await database.settings.get('app');
      return { ...DEFAULT_SETTINGS, ...stored };
    },

    async save(patch: SettingsPatch): Promise<AppSettings> {
      return database.transaction('rw', database.settings, async () => {
        const current = { ...DEFAULT_SETTINGS, ...(await database.settings.get('app')) };
        const next: AppSettings = { ...current, ...patch, id: 'app' };
        await database.settings.put(next);
        return next;
      });
    },
  };
}

export type SettingsRepo = ReturnType<typeof createSettingsRepo>;
