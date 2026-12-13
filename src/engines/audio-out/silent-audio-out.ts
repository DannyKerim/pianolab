import type { BandSound } from '../../core/song';
import type { AudioOut, AudioStatus, BandTrack, ChordMode, ScheduledEvent } from './types';

export type AudioCall =
  | { type: 'prepare' }
  | { type: 'load' }
  | { type: 'noteOn'; midi: number }
  | { type: 'noteOff'; midi: number }
  | { type: 'playNote'; midi: number }
  | { type: 'playChord'; midis: number[]; mode: ChordMode }
  | { type: 'click'; accent: boolean }
  | { type: 'duck'; on: boolean }
  | { type: 'cancelScheduled' }
  | { type: 'keepAwake'; enabled: boolean; level: 'normal' | 'alto' }
  | { type: 'setBandSound'; sound: BandSound }
  | { type: 'stop' };

/** Implementación sin sonido que registra las llamadas. Para pruebas y para entornos sin audio. */
export class SilentAudioOut implements AudioOut {
  status: AudioStatus = 'idle';
  calls: AudioCall[] = [];
  /** Reloj de audio de mentira, en segundos; las pruebas lo avanzan a mano. `null` simula sin contexto. */
  time: number | null = 0;
  /** Todo lo programado, en el orden en que llegó. */
  scheduled: ScheduledEvent[] = [];
  volumes: Partial<Record<BandTrack, number>> = {};
  #listeners = new Set<(status: AudioStatus) => void>();

  subscribe(listener: (status: AudioStatus) => void): () => void {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  async prepare(): Promise<void> {
    this.calls.push({ type: 'prepare' });
  }

  async load(): Promise<void> {
    this.calls.push({ type: 'load' });
    this.status = 'ready';
    for (const listener of this.#listeners) listener(this.status);
  }

  noteOn(midi: number): void {
    this.calls.push({ type: 'noteOn', midi });
  }

  noteOff(midi: number): void {
    this.calls.push({ type: 'noteOff', midi });
  }

  playNote(midi: number): void {
    this.calls.push({ type: 'playNote', midi });
  }

  playChord(midis: readonly number[], mode: ChordMode = 'block'): void {
    this.calls.push({ type: 'playChord', midis: [...midis], mode });
  }

  click(accent = false): void {
    this.calls.push({ type: 'click', accent });
  }

  duck(on: boolean): void {
    this.calls.push({ type: 'duck', on });
  }

  audioTime(): number | null {
    return this.time;
  }

  schedule(events: readonly ScheduledEvent[]): void {
    this.scheduled.push(...events);
  }

  setTrackVolume(track: BandTrack, db: number): void {
    this.volumes[track] = db;
  }

  keepAwake(enabled: boolean, level: 'normal' | 'alto' = 'normal'): void {
    this.calls.push({ type: 'keepAwake', enabled, level });
  }

  setBandSound(sound: BandSound): void {
    this.calls.push({ type: 'setBandSound', sound });
  }

  cancelScheduled(): void {
    this.calls.push({ type: 'cancelScheduled' });
  }

  stop(): void {
    this.calls.push({ type: 'stop' });
  }
}
