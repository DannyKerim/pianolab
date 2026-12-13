import { newProfile, tuningFromProfile, type CalibrationProfile } from '../core/listen';
import { db } from '../data/db';
import { createProfilesRepo, type ProfilesRepo } from '../data/profiles-repo';
import type { MicInput } from '../engines/input';
import { mic } from './mic.svelte';
import { settings } from './settings.svelte';

const DEFAULT_PROFILE_NAME = 'Mi piano';

/**
 * Perfiles de calibración (apartado 5.4): varios con nombre (piano de casa, teclado digital, otra
 * sala), uno activo que se aplica al micrófono. Sin perfiles guardados se usa uno por defecto que
 * se guarda la primera vez que se cambia algo.
 */
export class ProfilesState {
  list = $state<CalibrationProfile[]>([]);
  loaded = $state(false);

  readonly #repo: ProfilesRepo;
  readonly #source: Pick<MicInput, 'configure' | 'setDevice'>;
  readonly #activeId: () => string | null;
  readonly #setActiveId: (id: string | null) => Promise<void>;
  readonly #makeId: () => string;
  readonly #now: () => number;
  #fallback: CalibrationProfile;

  constructor(
    repo: ProfilesRepo,
    source: Pick<MicInput, 'configure' | 'setDevice'>,
    options: {
      activeId: () => string | null;
      setActiveId: (id: string | null) => Promise<void>;
      makeId?: () => string;
      now?: () => number;
    },
  ) {
    this.#repo = repo;
    this.#source = source;
    this.#activeId = options.activeId;
    this.#setActiveId = options.setActiveId;
    this.#makeId = options.makeId ?? (() => crypto.randomUUID());
    this.#now = options.now ?? (() => Date.now());
    this.#fallback = newProfile(this.#makeId(), DEFAULT_PROFILE_NAME, this.#now());
  }

  /**
   * Perfil en uso: el elegido, el primero o uno por defecto sin guardar. Es un getter y no un
   * `$derived` porque el id activo viene de fuera (los ajustes) y no tiene por qué ser reactivo.
   */
  get active(): CalibrationProfile {
    return (
      this.list.find((profile) => profile.id === this.#activeId()) ?? this.list[0] ?? this.#fallback
    );
  }

  /** El perfil activo ya está guardado (si no, es el de por defecto). */
  get saved(): boolean {
    return this.list.some((profile) => profile.id === this.active.id);
  }

  async load(): Promise<void> {
    this.list = await this.#repo.list();
    this.loaded = true;
    this.apply();
  }

  /** Lleva el perfil activo al micrófono. */
  apply(): void {
    const profile = this.active;
    const tuning = tuningFromProfile(profile);
    this.#source.configure({
      listen: tuning.listen,
      decide: tuning.decide,
      harmonics: tuning.harmonics,
      latencyMs: tuning.latencyMs,
      outputDelayMs: tuning.outputDelayMs,
    });
    void this.#source.setDevice(profile.deviceId);
  }

  async select(id: string): Promise<void> {
    await this.#setActiveId(id);
    this.apply();
  }

  async create(name: string): Promise<CalibrationProfile> {
    const profile = newProfile(this.#makeId(), name.trim() || DEFAULT_PROFILE_NAME, this.#now());
    await this.#repo.save(profile);
    this.list = [profile, ...this.list];
    await this.select(profile.id);
    return profile;
  }

  /** Cambia campos del perfil activo y lo guarda (el de por defecto se guarda aquí la primera vez). */
  async update(patch: Partial<Omit<CalibrationProfile, 'id' | 'createdAt'>>): Promise<void> {
    const current = this.active;
    // Sin proxies de Svelte: IndexedDB no sabe clonarlos.
    const next: CalibrationProfile = $state.snapshot({
      ...current,
      ...patch,
      updatedAt: this.#now(),
    });
    await this.#repo.save(next);
    const exists = this.list.some((profile) => profile.id === next.id);
    this.list = exists
      ? this.list.map((profile) => (profile.id === next.id ? next : profile))
      : [next, ...this.list];
    if (!exists || this.#activeId() !== next.id) await this.#setActiveId(next.id);
    this.apply();
  }

  async rename(name: string): Promise<void> {
    const trimmed = name.trim();
    if (trimmed) await this.update({ name: trimmed });
  }

  async remove(id: string): Promise<void> {
    await this.#repo.remove(id);
    this.list = this.list.filter((profile) => profile.id !== id);
    if (this.#activeId() === id) await this.#setActiveId(this.list[0]?.id ?? null);
    if (this.list.length === 0)
      this.#fallback = newProfile(this.#makeId(), DEFAULT_PROFILE_NAME, this.#now());
    this.apply();
  }

  /** Vuelve la calibración del perfil activo a los valores de partida, conservando el nombre. */
  async resetCalibration(): Promise<void> {
    const base = newProfile(this.active.id, this.active.name, this.active.createdAt);
    const { sensitivity, lowMidi, highMidi, latencyOffsetMs, windowMs } = this.active;
    await this.update({
      ...base,
      sensitivity,
      lowMidi,
      highMidi,
      latencyOffsetMs,
      windowMs,
    });
  }
}

export const profiles = new ProfilesState(createProfilesRepo(db), mic.source, {
  activeId: () => settings.activeProfileId,
  setActiveId: (id) => settings.setActiveProfileId(id),
});
