import type { CalibrationProfile, LabelledTake, TakeEvent } from '../core/listen';
import { db } from '../data/db';
import { createTakesRepo, type TakesRepo } from '../data/takes-repo';
import type { MicInput, NoteEvent } from '../engines/input';
import { mic } from './mic.svelte';
import { midi } from './midi.svelte';
import { profiles } from './profiles.svelte';

/** Silencio del MIDI tras el que la toma se cierra. */
export const TAKE_IDLE_MS = 8000;
/** Una toma no pasa de esto (el Worker deja de grabar a los 60 s, ADR 0011). */
const TAKE_MAX_MS = 55_000;

export interface TakesDeps {
  mic: Pick<MicInput, 'active' | 'backend'>;
  midi: {
    readonly active: boolean;
    subscribeEvents(listener: (event: NoteEvent) => void): () => void;
    listening?: string[];
  };
  repo: TakesRepo;
  profile: () => CalibrationProfile;
  makeId?: () => string;
  wallClock?: () => number;
  now?: () => number;
  setTimer?: (callback: () => void, ms: number) => unknown;
  clearTimer?: (handle: unknown) => void;
}

/**
 * Conjunto etiquetado (ADR 0011): con el micrófono escuchando y un piano digital conectado, graba
 * a la vez la señal analizada y los eventos MIDI. Una toma empieza con la primera nota y se cierra
 * tras un silencio del MIDI o al llegar al máximo.
 */
export class TakesState {
  count = $state(0);
  /** Segundos grabados en total. */
  seconds = $state(0);
  recording = $state(false);
  enabled = $state(false);

  readonly #deps: TakesDeps;
  readonly #now: () => number;
  readonly #setTimer: (callback: () => void, ms: number) => unknown;
  readonly #clearTimer: (handle: unknown) => void;
  #events: NoteEvent[] = [];
  #startedAt = 0;
  #idle: unknown = null;
  #max: unknown = null;
  #off: (() => void) | null = null;

  constructor(deps: TakesDeps) {
    this.#deps = deps;
    this.#now = deps.now ?? (() => performance.now());
    this.#setTimer = deps.setTimer ?? ((callback, ms) => setTimeout(callback, ms));
    this.#clearTimer =
      deps.clearTimer ?? ((handle) => clearTimeout(handle as ReturnType<typeof setTimeout>));
  }

  /** Pone la grabación en línea con el ajuste. */
  sync(enabled: boolean): void {
    this.enabled = enabled;
    if (enabled && !this.#off) {
      this.#off = this.#deps.midi.subscribeEvents((event) => this.#onEvent(event));
    } else if (!enabled && this.#off) {
      this.#off();
      this.#off = null;
      void this.flush();
    }
  }

  #onEvent(event: NoteEvent): void {
    if (!this.recording) {
      if (event.kind !== 'on' || !this.#deps.mic.active || !this.#deps.mic.backend) return;
      this.#deps.mic.backend.startRecording();
      this.recording = true;
      this.#events = [];
      this.#startedAt = this.#now();
      this.#max = this.#setTimer(() => void this.flush(), TAKE_MAX_MS);
    }
    this.#events.push(event);
    if (this.#idle !== null) this.#clearTimer(this.#idle);
    this.#idle = this.#setTimer(() => void this.flush(), TAKE_IDLE_MS);
  }

  /** Cierra la toma en curso y la guarda. */
  async flush(): Promise<void> {
    if (!this.recording) return;
    this.recording = false;
    for (const handle of [this.#idle, this.#max]) if (handle !== null) this.#clearTimer(handle);
    this.#idle = null;
    this.#max = null;
    const events = this.#events;
    this.#events = [];
    const audio = await this.#deps.mic.backend?.stopRecording();
    if (!audio || audio.samples.length === 0) return;
    const shifted: TakeEvent[] = events
      .map((event) => ({ ...event, t: Math.round(event.t - audio.startMs) }))
      .filter((event) => event.t >= 0);
    if (!shifted.some((event) => event.kind === 'on')) return;
    const profile = this.#deps.profile();
    const take: LabelledTake = {
      id: this.#deps.makeId?.() ?? crypto.randomUUID(),
      createdAt: this.#deps.wallClock?.() ?? Date.now(),
      device: [profile.deviceLabel || 'Micrófono', ...(this.#deps.midi.listening ?? [])].join(
        ' + ',
      ),
      sampleRate: audio.sampleRate,
      audio: audio.samples.buffer.slice(
        audio.samples.byteOffset,
        audio.samples.byteOffset + audio.samples.byteLength,
      ) as ArrayBuffer,
      events: shifted,
      durationMs: Math.round((audio.samples.length / audio.sampleRate) * 1000),
      profile: { a4Hz: profile.a4Hz, gain: profile.gain, latencyMs: profile.latencyMs },
    };
    await this.#deps.repo.save(take);
    await this.refresh();
  }

  /** Milisegundos que lleva la toma en curso. */
  get elapsedMs(): number {
    return this.recording ? this.#now() - this.#startedAt : 0;
  }

  async refresh(): Promise<void> {
    const list = await this.#deps.repo.list();
    this.count = list.length;
    this.seconds = Math.round(list.reduce((sum, take) => sum + take.durationMs, 0) / 1000);
  }

  async exportJson(): Promise<string> {
    return this.#deps.repo.exportJson();
  }

  async clear(): Promise<void> {
    await this.#deps.repo.clear();
    await this.refresh();
  }
}

export const takes = new TakesState({
  mic: mic.source,
  midi: midi.source,
  repo: createTakesRepo(db),
  profile: () => profiles.active,
});
