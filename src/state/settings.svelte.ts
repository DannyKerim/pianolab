import {
  DEFAULT_VALIDATION,
  clampGoal,
  normalizeTime,
  type ValidationOptions,
} from '../core/practice';
import { db } from '../data/db';
import { createSettingsRepo, DEFAULT_SETTINGS, type SettingsRepo } from '../data/settings-repo';
import type { Notation, StagePracticePrefs } from '../data/types';
import {
  cachePreference,
  readCachedPreference,
  resolveTheme,
  type ThemePreference,
} from '../ui/theme/theme';

const DARK_QUERY = '(prefers-color-scheme: dark)';
const WELCOME_KEY = 'pianolab:welcome';

function readWelcomeCache(storage: Storage | undefined): boolean {
  try {
    return storage?.getItem(WELCOME_KEY) === 'done';
  } catch {
    return false;
  }
}

function cacheWelcome(storage: Storage | undefined): void {
  try {
    storage?.setItem(WELCOME_KEY, 'done');
  } catch {
    // Sin almacenamiento: vale lo guardado en IndexedDB.
  }
}

export class SettingsState {
  theme = $state<ThemePreference>(DEFAULT_SETTINGS.theme);
  notation = $state<Notation>(DEFAULT_SETTINGS.notation);
  showAltNotation = $state(DEFAULT_SETTINGS.showAltNotation);
  midiDeviceId = $state(DEFAULT_SETTINGS.midiDeviceId);
  midiSound = $state(DEFAULT_SETTINGS.midiSound);
  strictOctave = $state(DEFAULT_SETTINGS.strictOctave);
  strictDuplicates = $state(DEFAULT_SETTINGS.strictDuplicates);
  strictInversion = $state(DEFAULT_SETTINGS.strictInversion);
  recordMidi = $state(DEFAULT_SETTINGS.recordMidi);
  activeProfileId = $state<string | null>(DEFAULT_SETTINGS.activeProfileId);
  headphones = $state(DEFAULT_SETTINGS.headphones);
  timingWindowMs = $state(DEFAULT_SETTINGS.timingWindowMs);
  recordTakes = $state(DEFAULT_SETTINGS.recordTakes);
  keepAudioAwake = $state(DEFAULT_SETTINGS.keepAudioAwake);
  keepAudioAwakeLevel = $state(DEFAULT_SETTINGS.keepAudioAwakeLevel);
  seenExamples = $state<string[]>([...DEFAULT_SETTINGS.seenExamples]);
  examplesRevision = $state(DEFAULT_SETTINGS.examplesRevision);
  lastSongId = $state<string | null>(DEFAULT_SETTINGS.lastSongId);
  stageBand = $state(DEFAULT_SETTINGS.stageBand);
  stageMetronome = $state(DEFAULT_SETTINGS.stageMetronome);
  bandStyleId = $state(DEFAULT_SETTINGS.bandStyleId);
  countInBars = $state(DEFAULT_SETTINGS.countInBars);
  trackVolumes = $state({ ...DEFAULT_SETTINGS.trackVolumes });
  stagePractice = $state<StagePracticePrefs>(structuredClone(DEFAULT_SETTINGS.stagePractice));
  staffView = $state(DEFAULT_SETTINGS.staffView);
  staffNoteNames = $state(DEFAULT_SETTINGS.staffNoteNames);
  keyStickers = $state(DEFAULT_SETTINGS.keyStickers);
  onboardingDone = $state(DEFAULT_SETTINGS.onboardingDone);
  hasMidi = $state(DEFAULT_SETTINGS.hasMidi);
  dailyGoalMinutes = $state(DEFAULT_SETTINGS.dailyGoalMinutes);
  reminderEnabled = $state(DEFAULT_SETTINGS.reminderEnabled);
  reminderTime = $state(DEFAULT_SETTINGS.reminderTime);
  lastReminderDay = $state<string | null>(DEFAULT_SETTINGS.lastReminderDay);
  /** Tolerancias del validador según los ajustes. */
  validation = $derived<ValidationOptions>({
    ...DEFAULT_VALIDATION,
    octave: this.strictOctave ? 'exact' : 'any',
    duplicates: this.strictDuplicates ? 'strict' : 'allow',
    inversion: this.strictInversion ? 'exact' : 'any',
  });
  /** Los ajustes guardados ya se han leído de IndexedDB. */
  loaded = $state(false);
  /** La notación que no está activa, o null si el ajuste está apagado. */
  altNotation = $derived<Notation | null>(
    this.showAltNotation ? (this.notation === 'americana' ? 'latina' : 'americana') : null,
  );
  systemPrefersDark = $state(false);
  resolvedTheme = $derived(resolveTheme(this.theme, this.systemPrefersDark));

  #repo: SettingsRepo;

  constructor(repo: SettingsRepo) {
    this.#repo = repo;
  }

  /** Arranca con la caché de localStorage y después adopta lo guardado en IndexedDB. */
  async init(): Promise<() => void> {
    this.theme = readCachedPreference(globalThis.localStorage);

    const media = globalThis.matchMedia?.(DARK_QUERY);
    const onChange = (event: MediaQueryListEvent) => {
      this.systemPrefersDark = event.matches;
    };
    if (media) {
      this.systemPrefersDark = media.matches;
      media.addEventListener('change', onChange);
    }

    const stored = await this.#repo.load();
    this.theme = stored.theme;
    this.notation = stored.notation;
    this.showAltNotation = stored.showAltNotation;
    this.staffView = stored.staffView;
    this.staffNoteNames = stored.staffNoteNames;
    this.keyStickers = stored.keyStickers;
    this.onboardingDone = stored.onboardingDone || readWelcomeCache(globalThis.localStorage);
    this.hasMidi = stored.hasMidi;
    this.dailyGoalMinutes = stored.dailyGoalMinutes;
    this.reminderEnabled = stored.reminderEnabled;
    this.reminderTime = normalizeTime(stored.reminderTime);
    this.lastReminderDay = stored.lastReminderDay;
    this.midiDeviceId = stored.midiDeviceId;
    this.midiSound = stored.midiSound;
    this.strictOctave = stored.strictOctave;
    this.strictDuplicates = stored.strictDuplicates;
    this.strictInversion = stored.strictInversion;
    this.recordMidi = stored.recordMidi;
    this.activeProfileId = stored.activeProfileId;
    this.headphones = stored.headphones;
    this.timingWindowMs = stored.timingWindowMs;
    this.recordTakes = stored.recordTakes;
    this.keepAudioAwake = stored.keepAudioAwake;
    this.keepAudioAwakeLevel = stored.keepAudioAwakeLevel;
    this.seenExamples = [...stored.seenExamples];
    this.examplesRevision = stored.examplesRevision;
    this.lastSongId = stored.lastSongId;
    this.stageBand = stored.stageBand;
    this.stageMetronome = stored.stageMetronome;
    this.bandStyleId = stored.bandStyleId;
    this.countInBars = stored.countInBars;
    this.trackVolumes = { ...DEFAULT_SETTINGS.trackVolumes, ...stored.trackVolumes };
    // Los campos nuevos de la práctica llegan con su valor por defecto.
    this.stagePractice = { ...DEFAULT_SETTINGS.stagePractice, ...stored.stagePractice };
    this.loaded = true;
    cachePreference(globalThis.localStorage, stored.theme);

    return () => media?.removeEventListener('change', onChange);
  }

  async setTheme(theme: ThemePreference): Promise<void> {
    this.theme = theme;
    cachePreference(globalThis.localStorage, theme);
    await this.#repo.save({ theme });
  }

  async setNotation(notation: Notation): Promise<void> {
    this.notation = notation;
    await this.#repo.save({ notation });
  }

  async setShowAltNotation(show: boolean): Promise<void> {
    this.showAltNotation = show;
    await this.#repo.save({ showAltNotation: show });
  }

  async setStaffView(on: boolean): Promise<void> {
    this.staffView = on;
    await this.#repo.save({ staffView: on });
  }

  async setStaffNoteNames(on: boolean): Promise<void> {
    this.staffNoteNames = on;
    await this.#repo.save({ staffNoteNames: on });
  }

  async setKeyStickers(on: boolean): Promise<void> {
    this.keyStickers = on;
    await this.#repo.save({ keyStickers: on });
  }

  /** Marca la bienvenida como vista; se recuerda también en localStorage para no esperar a IndexedDB. */
  async completeOnboarding(): Promise<void> {
    this.onboardingDone = true;
    cacheWelcome(globalThis.localStorage);
    await this.#repo.save({ onboardingDone: true });
  }

  async setHasMidi(on: boolean): Promise<void> {
    this.hasMidi = on;
    await this.#repo.save({ hasMidi: on });
  }

  async setDailyGoalMinutes(minutes: number): Promise<void> {
    this.dailyGoalMinutes = clampGoal(minutes);
    await this.#repo.save({ dailyGoalMinutes: this.dailyGoalMinutes });
  }

  async setReminderEnabled(on: boolean): Promise<void> {
    this.reminderEnabled = on;
    await this.#repo.save({ reminderEnabled: on });
  }

  async setReminderTime(time: string): Promise<void> {
    this.reminderTime = normalizeTime(time);
    await this.#repo.save({ reminderTime: this.reminderTime });
  }

  async setLastReminderDay(day: string | null): Promise<void> {
    this.lastReminderDay = day;
    await this.#repo.save({ lastReminderDay: day });
  }

  async setMidiDeviceId(id: string): Promise<void> {
    this.midiDeviceId = id;
    await this.#repo.save({ midiDeviceId: id });
  }

  async setMidiSound(on: boolean): Promise<void> {
    this.midiSound = on;
    await this.#repo.save({ midiSound: on });
  }

  async setRecordMidi(on: boolean): Promise<void> {
    this.recordMidi = on;
    await this.#repo.save({ recordMidi: on });
  }

  async setActiveProfileId(id: string | null): Promise<void> {
    this.activeProfileId = id;
    await this.#repo.save({ activeProfileId: id });
  }

  async setHeadphones(on: boolean): Promise<void> {
    this.headphones = on;
    await this.#repo.save({ headphones: on });
  }

  async setTimingWindowMs(ms: number): Promise<void> {
    this.timingWindowMs = ms;
    await this.#repo.save({ timingWindowMs: ms });
  }

  async setRecordTakes(on: boolean): Promise<void> {
    this.recordTakes = on;
    await this.#repo.save({ recordTakes: on });
  }

  async setKeepAudioAwake(on: boolean): Promise<void> {
    this.keepAudioAwake = on;
    await this.#repo.save({ keepAudioAwake: on });
  }

  async setKeepAudioAwakeLevel(level: 'normal' | 'alto'): Promise<void> {
    this.keepAudioAwakeLevel = level;
    await this.#repo.save({ keepAudioAwakeLevel: level });
  }

  async setSeenExamples(ids: string[], revision: number): Promise<void> {
    this.seenExamples = [...ids];
    this.examplesRevision = revision;
    await this.#repo.save({ seenExamples: [...ids], examplesRevision: revision });
  }

  async setLastSongId(id: string | null): Promise<void> {
    this.lastSongId = id;
    await this.#repo.save({ lastSongId: id });
  }

  async setStageBand(on: boolean): Promise<void> {
    this.stageBand = on;
    await this.#repo.save({ stageBand: on });
  }

  async setStageMetronome(on: boolean): Promise<void> {
    this.stageMetronome = on;
    await this.#repo.save({ stageMetronome: on });
  }

  async setBandStyle(id: string): Promise<void> {
    this.bandStyleId = id;
    await this.#repo.save({ bandStyleId: id });
  }

  async setCountInBars(bars: number): Promise<void> {
    this.countInBars = Math.min(2, Math.max(0, Math.round(bars)));
    await this.#repo.save({ countInBars: this.countInBars });
  }

  async setTrackVolume(track: keyof SettingsState['trackVolumes'], percent: number): Promise<void> {
    this.trackVolumes[track] = Math.min(100, Math.max(0, Math.round(percent)));
    await this.#repo.save({ trackVolumes: { ...$state.snapshot(this.trackVolumes) } });
  }

  async setStagePractice(prefs: StagePracticePrefs): Promise<void> {
    const plain = $state.snapshot(prefs) as StagePracticePrefs;
    this.stagePractice = plain;
    await this.#repo.save({ stagePractice: structuredClone(plain) });
  }

  async setStrictOctave(on: boolean): Promise<void> {
    this.strictOctave = on;
    await this.#repo.save({ strictOctave: on });
  }

  async setStrictDuplicates(on: boolean): Promise<void> {
    this.strictDuplicates = on;
    await this.#repo.save({ strictDuplicates: on });
  }

  async setStrictInversion(on: boolean): Promise<void> {
    this.strictInversion = on;
    await this.#repo.save({ strictInversion: on });
  }
}

export const settings = new SettingsState(createSettingsRepo(db));
