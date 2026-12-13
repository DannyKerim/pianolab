import { planChord } from './plan';
import type { BandSound } from '../../core/song';
import {
  SAMPLED_INSTRUMENTS,
  bandSamplesBaseUrl,
  foldToRange,
  instrumentUrls,
} from './band-instruments';
import { sampleUrls, samplesBaseUrl } from './samples';
import type { AudioOut, AudioStatus, BandTrack, ChordMode, ScheduledEvent } from './types';

type ToneModule = typeof import('tone');

/** Atenuación de `duck`, en dB. */
export const DUCK_DB = -12;
/** Sin tocar nada ni usar la página durante este tiempo, se deja de mantener despierta la salida. */
export const KEEP_AWAKE_IDLE_MS = 5 * 60_000;
/**
 * Tono de mantenimiento. Un nivel que solo evite el cero digital no basta: el navegador y los
 * controladores clasifican como silencio lo que queda por debajo de unos -72 dBFS de potencia, y
 * un tono ahí no mantiene la salida despierta (ADR 0018). Los niveles son de amplitud; la
 * potencia (RMS) de una sinusoide es 3 dB menor.
 */
export type KeepAwakeLevel = 'normal' | 'alto';
export const KEEP_AWAKE_DB: Readonly<Record<KeepAwakeLevel, number>> = { normal: -58, alto: -46 };
/** Infrasonido: los auriculares apenas lo reproducen, pero llena la señal digital. */
export const KEEP_AWAKE_HZ = 30;
/** Volumen de partida de cada pista, en dB. */
const DEFAULT_TRACK_DB: Readonly<Record<BandTrack, number>> = {
  bass: 0,
  drums: 0,
  pad: 0,
  click: 0,
};

interface Level {
  volume: { value: number; rampTo(value: number, seconds: number): unknown };
}

/** Voz sin altura (caja y hi-hat): `triggerAttackRelease(duración, instante, velocidad)`. */
interface NoiseVoice {
  triggerAttackRelease(duration: number, time?: number, velocity?: number): unknown;
}

/** Las voces de la banda: bajo y pad polifónicos, bombo, caja y hi-hat, con un volumen por pista. */
interface BandVoices {
  /** Sintetizadores: el sub y la nota corta son sonidos propios; los otros dos cubren a los instrumentos de muestras mientras bajan. */
  synth: { bass: Voice; sub: Voice; pad: Voice; stab: Voice };
  kick: Voice;
  snare: NoiseVoice;
  hat: NoiseVoice;
  levels: Record<'bass' | 'drums' | 'pad', Level>;
  /** Silencia de golpe lo que ya estaba programado al cancelar. */
  gate: { mute: boolean };
}

/** Un instrumento de muestras de la banda: suena en cuanto sus archivos han bajado. */
interface Sampled {
  voice: Voice;
  loaded: boolean;
}

/** Tras cancelar, lo ya programado puede sonar hasta la anticipación del transporte (150 ms). */
const CANCEL_GATE_MS = 170;

interface Keepalive {
  volume: { value: number };
  stop(): unknown;
  dispose(): unknown;
}

interface Voice {
  triggerAttack(note: string, time?: number, velocity?: number): unknown;
  triggerAttackRelease(note: string, duration: number, time?: number, velocity?: number): unknown;
  triggerRelease(note: string, time?: number): unknown;
  releaseAll(time?: number): unknown;
}

export interface ToneAudioOutOptions {
  baseUrl?: string;
  /** Carpeta de los samples de un instrumento de la banda. Se inyecta en pruebas. */
  bandBaseUrl?: (folder: string) => string;
  /** Carga del módulo de Tone. Se inyecta en pruebas. */
  importTone?: () => Promise<ToneModule>;
}

/**
 * Audio de salida con Tone.js. El módulo se importa bajo demanda para que no cuente en el
 * bundle inicial; los samples bajan la primera vez que se desbloquea el audio.
 */
export class ToneAudioOut implements AudioOut {
  #status: AudioStatus = 'idle';
  #listeners = new Set<(status: AudioStatus) => void>();
  #baseUrl: string;
  #importTone: () => Promise<ToneModule>;

  #tone: ToneModule | null = null;
  #prepared: Promise<ToneModule> | null = null;
  #loading: Promise<void> | null = null;
  #synth: Voice | null = null;
  #sampler: Voice | null = null;
  #clicker: Voice | null = null;
  /** Bus del piano y el sintetizador: lo que baja `duck`. El metrónomo va aparte. */
  #bus: { volume: { rampTo(value: number, seconds: number): unknown } } | null = null;
  /** Tono inaudible que impide que el dispositivo de salida se duerma en los silencios. */
  #awake: Keepalive | null = null;
  #awakeTimer: ReturnType<typeof setTimeout> | null = null;
  #awakeEnabled = true;
  #awakeLevel: KeepAwakeLevel = 'normal';
  #watching = false;
  #clickLevel: Level | null = null;
  #band: BandVoices | null = null;
  /** Instrumentos de muestras de la banda, creados al pedirlos y aparte del piano del usuario. */
  #sampled = new Map<string, Sampled>();
  #bandSound: BandSound = { bass: 'sub', pad: 'stab' };
  #bandBaseUrl: ((folder: string) => string) | undefined;
  #gateTimer: ReturnType<typeof setTimeout> | null = null;
  #volumes: Record<BandTrack, number> = { ...DEFAULT_TRACK_DB };
  #held = new Map<number, Voice>();
  #timers = new Set<ReturnType<typeof setTimeout>>();

  constructor(options: ToneAudioOutOptions = {}) {
    this.#baseUrl = options.baseUrl ?? samplesBaseUrl();
    this.#bandBaseUrl = options.bandBaseUrl;
    this.#importTone = options.importTone ?? (() => import('tone'));
  }

  get status(): AudioStatus {
    return this.#status;
  }

  subscribe(listener: (status: AudioStatus) => void): () => void {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  #setStatus(status: AudioStatus) {
    if (status === this.#status) return;
    this.#status = status;
    for (const listener of this.#listeners) listener(status);
  }

  /** Importa Tone y crea el contexto y el sintetizador, sin sonar ni descargar samples. */
  async prepare(): Promise<void> {
    await this.#prepareTone();
  }

  #prepareTone(): Promise<ToneModule> {
    this.#prepared ??= this.#importTone().then((tone) => {
      tone.setContext(new tone.Context({ latencyHint: 'interactive' }));
      const bus = new tone.Volume(0).toDestination();
      this.#bus = bus;
      this.#synth = new tone.PolySynth(tone.Synth, {
        oscillator: { type: 'triangle' },
        envelope: { attack: 0.005, decay: 0.3, sustain: 0.25, release: 0.8 },
        volume: -8,
      }).connect(bus) as unknown as Voice;
      this.#tone = tone;
      this.#watch();
      // Si ya se había elegido el sonido de la banda, ahora se puede empezar a bajar.
      this.setBandSound(this.#bandSound);
      return tone;
    });
    return this.#prepared;
  }

  #unlock() {
    const tone = this.#tone;
    if (tone && tone.getContext().state !== 'running') {
      // Con el contexto ya en marcha empieza el mantenimiento: antes no habría salida que mantener.
      void Promise.resolve(tone.start()).then(() => this.#touch());
    }
  }

  /**
   * Algunas salidas (auriculares con cable en Windows, Bluetooth, HDMI) se duermen tras unos
   * segundos de silencio digital y pierden el principio del siguiente sonido. Un tono inaudible
   * mientras se usa la página las mantiene despiertas. Cada nota o gesto renueva el plazo.
   */
  #touch(): void {
    const tone = this.#tone;
    if (!tone || !this.#awakeEnabled) return;
    if ((tone.getContext() as { state?: string }).state !== 'running') return;
    try {
      if (!this.#awake) {
        const oscillator = new tone.Oscillator({
          frequency: KEEP_AWAKE_HZ,
          type: 'sine',
          volume: KEEP_AWAKE_DB[this.#awakeLevel],
        }).toDestination();
        oscillator.start();
        this.#awake = oscillator as unknown as Keepalive;
      }
    } catch {
      // Un fallo del mantenimiento no debe impedir que suene el piano.
      this.#awake = null;
      return;
    }
    if (this.#awakeTimer !== null) clearTimeout(this.#awakeTimer);
    this.#awakeTimer = setTimeout(() => this.#sleep(), KEEP_AWAKE_IDLE_MS);
  }

  #sleep(): void {
    if (this.#awakeTimer !== null) clearTimeout(this.#awakeTimer);
    this.#awakeTimer = null;
    const oscillator = this.#awake;
    this.#awake = null;
    try {
      oscillator?.stop();
      oscillator?.dispose();
    } catch {
      // Ya estaba parado.
    }
  }

  /** Activa o desactiva el mantenimiento (ajuste del usuario). */
  keepAwake(enabled: boolean, level: KeepAwakeLevel = 'normal'): void {
    this.#awakeEnabled = enabled;
    this.#awakeLevel = level;
    if (this.#awake) this.#awake.volume.value = KEEP_AWAKE_DB[level];
    if (enabled) this.#touch();
    else this.#sleep();
  }

  /** Un gesto en la página renueva el mantenimiento; al ocultarse la pestaña se apaga. */
  #watch(): void {
    if (this.#watching || typeof document === 'undefined') return;
    this.#watching = true;
    const touch = () => this.#touch();
    document.addEventListener('pointerdown', touch, { capture: true, passive: true });
    document.addEventListener('keydown', touch, { capture: true, passive: true });
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') this.#sleep();
    });
  }

  async load(): Promise<void> {
    if (this.#tone) this.#unlock();
    this.#loading ??= this.#loadSamples();
    return this.#loading;
  }

  async #loadSamples(): Promise<void> {
    this.#setStatus('loading');
    try {
      const tone = await this.#prepareTone();
      this.#unlock();
      await new Promise<void>((resolve, reject) => {
        const sampler = new tone.Sampler({
          urls: sampleUrls(),
          baseUrl: this.#baseUrl,
          release: 1,
          onload: () => {
            this.#sampler = sampler as unknown as Voice;
            resolve();
          },
          onerror: (error) => reject(error),
        }).connect(this.#bus as unknown as InstanceType<ToneModule['Volume']>);
      });
      this.#setStatus('ready');
    } catch {
      this.#loading = null; // permite reintentar al siguiente gesto
      this.#setStatus('fallback');
    }
  }

  #voice(): Voice | null {
    return this.#sampler ?? this.#synth;
  }

  #name(midi: number): string {
    return (this.#tone as ToneModule).Frequency(midi, 'midi').toNote();
  }

  /** Antes del primer gesto no hay nada que tocar: se prepara y se ignora esa pulsación. */
  #ready(): ToneModule | null {
    if (!this.#tone) {
      void this.#prepareTone();
      return null;
    }
    this.#unlock();
    this.#touch();
    if (this.#status === 'idle') void this.load();
    return this.#tone;
  }

  noteOn(midi: number, velocity = 0.8): void {
    const tone = this.#ready();
    const voice = this.#voice();
    if (!tone || !voice) return;
    this.#held.get(midi)?.triggerRelease(this.#name(midi));
    this.#held.set(midi, voice);
    voice.triggerAttack(this.#name(midi), tone.immediate(), velocity);
  }

  noteOff(midi: number): void {
    const voice = this.#held.get(midi);
    if (!voice || !this.#tone) return;
    this.#held.delete(midi);
    voice.triggerRelease(this.#name(midi), this.#tone.immediate());
  }

  playNote(midi: number, durationSeconds = 1.2): void {
    const tone = this.#ready();
    const voice = this.#voice();
    if (!tone || !voice) return;
    voice.triggerAttackRelease(this.#name(midi), durationSeconds, tone.immediate());
  }

  playChord(midis: readonly number[], mode: ChordMode = 'block'): void {
    this.stop();
    const tone = this.#ready();
    if (!tone) {
      // Tone.js se descarga bajo demanda (ADR 0033): la primera pulsación espera a tenerlo en
      // lugar de perderse. El gesto del usuario sigue vigente unos segundos para desbloquear el audio.
      void this.#prepareTone()
        .then(() => this.playChord(midis, mode))
        .catch(() => {});
      return;
    }
    const voice = this.#voice();
    if (!voice) return;
    for (const note of planChord(midis, mode)) {
      const play = () =>
        voice.triggerAttackRelease(this.#name(note.midi), note.duration, tone.immediate(), 0.8);
      if (note.delay === 0) {
        play();
      } else {
        const timer = setTimeout(() => {
          this.#timers.delete(timer);
          play();
        }, note.delay * 1000);
        this.#timers.add(timer);
      }
    }
  }

  click(accent = false): void {
    const tone = this.#ready();
    if (!tone) return;
    this.#clickVoice(tone).triggerAttackRelease(accent ? 'C6' : 'G5', 0.03, tone.immediate(), 1);
  }

  /** El clic pasa por su propio volumen y va directo a la salida: `duck` no lo baja. */
  #clickVoice(tone: ToneModule): Voice {
    if (!this.#clicker) {
      const level = new tone.Volume(this.#volumes.click).toDestination();
      this.#clickLevel = level as unknown as Level;
      this.#clicker = new tone.Synth({
        oscillator: { type: 'square' },
        envelope: { attack: 0.001, decay: 0.04, sustain: 0, release: 0.01 },
        volume: -16,
      }).connect(level) as unknown as Voice;
    }
    return this.#clicker;
  }

  audioTime(): number | null {
    const time = (this.#tone?.getContext() as { currentTime?: number } | undefined)?.currentTime;
    return typeof time === 'number' ? time : null;
  }

  /** Crea las voces de la banda al primer uso; salen por el bus del piano, así que `duck` las atenúa. */
  #bandVoices(tone: ToneModule): BandVoices {
    if (this.#band) return this.#band;
    const bus = this.#bus as unknown as InstanceType<ToneModule['Volume']>;
    const gate = new tone.Volume(0).connect(bus);
    const level = (track: 'bass' | 'drums' | 'pad') =>
      new tone.Volume(this.#volumes[track]).connect(gate);
    const bassLevel = level('bass');
    const padLevel = level('pad');
    const drumsLevel = level('drums');
    const hatFilter = new tone.Filter(7000, 'highpass').connect(drumsLevel);
    const poly = (options: ConstructorParameters<ToneModule['Synth']>[0], target: unknown) =>
      new tone.PolySynth(tone.Synth, options).connect(
        target as InstanceType<ToneModule['Volume']>,
      ) as unknown as Voice;
    this.#band = {
      synth: {
        // Reserva de los instrumentos de muestras mientras bajan.
        bass: poly(
          {
            oscillator: { type: 'triangle' },
            envelope: { attack: 0.01, decay: 0.2, sustain: 0.6, release: 0.15 },
            volume: -4,
          },
          bassLevel,
        ),
        pad: poly(
          {
            oscillator: { type: 'triangle' },
            envelope: { attack: 0.2, decay: 0.3, sustain: 0.75, release: 0.7 },
            volume: -14,
          },
          padLevel,
        ),
        // Sonidos propios de síntesis: el sub grave del reggaetón y la nota corta de su acorde.
        sub: poly(
          {
            oscillator: { type: 'sine' },
            envelope: { attack: 0.005, decay: 0.35, sustain: 0.5, release: 0.2 },
            volume: -19,
          },
          bassLevel,
        ),
        stab: poly(
          {
            oscillator: { type: 'square' },
            envelope: { attack: 0.005, decay: 0.22, sustain: 0.1, release: 0.18 },
            volume: -28,
          },
          new tone.Filter(1800, 'lowpass').connect(padLevel),
        ),
      },
      kick: new tone.PolySynth(tone.MembraneSynth, {
        pitchDecay: 0.03,
        octaves: 5,
        envelope: { attack: 0.001, decay: 0.28, sustain: 0, release: 0.1 },
        volume: -7,
      } as never).connect(drumsLevel) as unknown as Voice,
      snare: new tone.NoiseSynth({
        noise: { type: 'white' },
        envelope: { attack: 0.001, decay: 0.14, sustain: 0, release: 0.02 },
        volume: -14,
      }).connect(drumsLevel) as unknown as NoiseVoice,
      hat: new tone.NoiseSynth({
        noise: { type: 'white' },
        envelope: { attack: 0.001, decay: 0.04, sustain: 0, release: 0.01 },
        volume: -23,
      }).connect(hatFilter) as unknown as NoiseVoice,
      levels: {
        bass: bassLevel as unknown as Level,
        pad: padLevel as unknown as Level,
        drums: drumsLevel as unknown as Level,
      },
      gate: gate as unknown as { mute: boolean },
    };
    return this.#band;
  }

  /**
   * Instrumento de muestras de la banda (contrabajo, bajo eléctrico, violín, órgano o guitarra): baja
   * sus archivos la primera vez que se pide y, hasta entonces, suena el sintetizador de reserva. Es
   * un `Sampler` propio, aparte del piano del usuario (ADR 0021).
   */
  #sampledInstrument(tone: ToneModule, slot: 'bass' | 'pad', id: string): Sampled | null {
    const definition = SAMPLED_INSTRUMENTS[id];
    if (!definition) return null;
    const known = this.#sampled.get(id);
    if (known) return known;
    const band = this.#bandVoices(tone);
    const entry: Sampled = { voice: null as unknown as Voice, loaded: false };
    try {
      const target = band.levels[slot] as unknown as InstanceType<ToneModule['Volume']>;
      entry.voice = new tone.Sampler({
        urls: instrumentUrls(definition),
        baseUrl: this.#bandBaseUrl?.(definition.folder) ?? bandSamplesBaseUrl(definition.folder),
        attack: definition.attack,
        release: definition.release,
        volume: definition.gainDb,
        onload: () => (entry.loaded = true),
        onerror: () => (entry.loaded = false),
      }).connect(target) as unknown as Voice;
    } catch {
      return null;
    }
    this.#sampled.set(id, entry);
    return entry;
  }

  /** La voz que toca el bajo o el acorde de la banda: su instrumento si ya cargó y, si no, la reserva. */
  #bandVoiceFor(
    tone: ToneModule,
    slot: 'bass' | 'pad',
  ): { voice: Voice; midi(note: number): number } {
    const band = this.#bandVoices(tone);
    const id = this.#bandSound[slot];
    const definition = SAMPLED_INSTRUMENTS[id];
    if (!definition) {
      return { voice: (band.synth as Record<string, Voice>)[id] as Voice, midi: (note) => note };
    }
    const sampled = this.#sampledInstrument(tone, slot, id);
    if (sampled?.loaded)
      return { voice: sampled.voice, midi: (note) => foldToRange(note, definition) };
    return { voice: band.synth[slot], midi: (note) => note };
  }

  /** Con qué instrumentos suena la banda: baja ya los que hacen falta, para que estén listos al empezar. */
  setBandSound(sound: BandSound): void {
    this.#bandSound = sound;
    const tone = this.#tone;
    if (!tone || !this.#bus) return;
    this.#sampledInstrument(tone, 'bass', sound.bass);
    this.#sampledInstrument(tone, 'pad', sound.pad);
  }

  schedule(events: readonly ScheduledEvent[]): void {
    const tone = this.#tone;
    if (!tone) return;
    this.#touch();
    for (const event of events) {
      try {
        if (event.type === 'click') {
          this.#clickVoice(tone).triggerAttackRelease(
            event.accent ? 'C6' : 'G5',
            0.03,
            event.at,
            1,
          );
          continue;
        }
        const band = this.#bandVoices(tone);
        if (event.type === 'note') {
          const { voice, midi } = this.#bandVoiceFor(tone, event.track);
          voice.triggerAttackRelease(
            this.#name(midi(event.midi)),
            event.duration,
            event.at,
            event.velocity,
          );
        } else if (event.piece === 'kick') {
          band.kick.triggerAttackRelease('C1', 0.2, event.at, event.velocity);
        } else {
          (event.piece === 'snare' ? band.snare : band.hat).triggerAttackRelease(
            event.piece === 'snare' ? 0.14 : 0.04,
            event.at,
            event.velocity,
          );
        }
      } catch {
        // Tone rechaza un instante anterior al último de la misma voz; un sonido perdido no para la banda.
      }
    }
  }

  setTrackVolume(track: BandTrack, db: number): void {
    this.#volumes[track] = db;
    if (track === 'click') this.#clickLevel?.volume.rampTo(db, 0.02);
    else this.#band?.levels[track].volume.rampTo(db, 0.02);
  }

  /** Corta las voces de la banda y silencia un instante lo que el transporte ya había programado. */
  cancelScheduled(): void {
    const band = this.#band;
    if (!band) return;
    for (const voice of [
      ...Object.values(band.synth),
      ...[...this.#sampled.values()].map((s) => s.voice),
    ]) {
      voice.releaseAll();
    }
    band.kick.releaseAll();
    band.gate.mute = true;
    if (this.#gateTimer !== null) clearTimeout(this.#gateTimer);
    this.#gateTimer = setTimeout(() => {
      this.#gateTimer = null;
      band.gate.mute = false;
    }, CANCEL_GATE_MS);
  }

  duck(on: boolean): void {
    this.#bus?.volume.rampTo(on ? DUCK_DB : 0, 0.03);
  }

  stop(): void {
    for (const timer of this.#timers) clearTimeout(timer);
    this.#timers.clear();
    this.#held.clear();
    this.#sampler?.releaseAll();
    this.#synth?.releaseAll();
  }
}
