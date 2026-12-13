import { Timeline } from '../../core/song/timeline';
import type { BandEvent } from '../../core/song/band-types';
import type { AudioOut, ScheduledEvent } from '../audio-out';

/** Lo que el transporte necesita del audio de salida. */
export type TransportAudio = Pick<AudioOut, 'audioTime' | 'schedule' | 'cancelScheduled'>;

export interface TimerApi {
  setInterval(callback: () => void, ms: number): unknown;
  clearInterval(handle: unknown): void;
}

const browserTimers: TimerApi = {
  setInterval: (callback, ms) => setInterval(callback, ms),
  clearInterval: (handle) => clearInterval(handle as ReturnType<typeof setInterval>),
};

/** Segundos de audio que se programan por delante y cada cuánto despierta el temporizador. */
export const LOOKAHEAD_S = 0.15;
const PUMP_MS = 16;
/** Margen entre pulsar Empezar y el primer clic: deja que se vacíe lo que cancelara `cancelScheduled`. */
export const START_DELAY_S = 0.2;

export interface TransportLoop {
  /** Pulsos de la canción: [from, to). */
  from: number;
  to: number;
}

export interface TransportConfig {
  /** Tempo de destino en pulsos por minuto. */
  bpm: number;
  /** Si se indica, la canción arranca a este tempo y sube linealmente hasta `bpm` en `rampBeats`. */
  rampFromBpm?: number;
  rampBeats?: number;
  beatsPerBar: number;
  /** Pulsos de entrada antes de la canción (un número entero de compases). */
  countInBeats: number;
  /** Duración de la canción en pulsos. */
  totalBeats: number;
  /** Pulso de la canción por el que empieza. */
  from?: number;
  loop?: TransportLoop | null;
  metronome: boolean;
  /** Sonidos de la banda ordenados por pulso, o null sin banda. */
  band: readonly BandEvent[] | null;
}

export interface BeatInfo {
  /** Pulso del reloj de reproducción, desde 0 en el primer clic. */
  playBeat: number;
  /** Pulso de la canción, o null durante la cuenta previa. */
  songBeat: number | null;
  /** Pulso de la cuenta previa (desde 1), o null dentro de la canción. */
  countIn: number | null;
  /** Vueltas completas del bucle ya terminadas. */
  loops: number;
  /** El pulso repite el tramo que se está esperando (modo estricto, ADR 0026). */
  held: boolean;
  /** Segundos del reloj del audio en que suena. */
  time: number;
}

export interface TransportHandlers {
  /** Un pulso ha llegado: se avisa en cuanto el reloj del audio lo alcanza. */
  onbeat?(info: BeatInfo): void;
  /** El temporizador del transporte despertó y ya programó lo que tocaba: para seguir lo que cambia entre pulsos. */
  onpump?(): void;
  /** Terminó la canción (sin bucle) o se llamó a `stop`. */
  onstop?(reason: 'stopped' | 'ended'): void;
}

interface ScheduledBeat extends BeatInfo {
  notified: boolean;
}

const HISTORY = 128;
const MIN_TRANSPORT_BPM = 20;
const MAX_TRANSPORT_BPM = 320;

function clampBpm(bpm: number): number {
  return Math.min(MAX_TRANSPORT_BPM, Math.max(MIN_TRANSPORT_BPM, bpm));
}

/** Primer índice con `beat >= value` en una lista ordenada por pulso. */
function lowerBound(events: readonly BandEvent[], value: number): number {
  let low = 0;
  let high = events.length;
  while (low < high) {
    const mid = (low + high) >> 1;
    if ((events[mid] as BandEvent).beat < value) low = mid + 1;
    else high = mid;
  }
  return low;
}

/**
 * Reproduce una canción contra el reloj del audio (ADR 0013): cada pulso del metrónomo y cada
 * sonido de la banda se programa con su instante absoluto en segundos del `AudioContext`, unos
 * 150 ms por delante. Un retraso del temporizador solo acorta la anticipación y nunca mueve un
 * sonido, de modo que clic, banda y carril comparten una única línea de tiempo (`Timeline`).
 */
export class SongTransport {
  readonly #audio: TransportAudio;
  readonly #handlers: TransportHandlers;
  readonly #timers: TimerApi;
  #timer: unknown = null;
  #playing = false;
  #config: TransportConfig | null = null;
  #timelines: Timeline[] = [];
  #metronome = true;
  #band: readonly BandEvent[] | null = null;
  #loop: TransportLoop | null = null;
  #hold: TransportLoop | null = null;
  #heldNext = false;
  #nextBeat = 0;
  #songBeat = 0;
  #loops = 0;
  #finished = false;
  #endTime = 0;
  #history: ScheduledBeat[] = [];

  constructor(
    audio: TransportAudio,
    handlers: TransportHandlers = {},
    timers: TimerApi = browserTimers,
  ) {
    this.#audio = audio;
    this.#handlers = handlers;
    this.#timers = timers;
  }

  get playing(): boolean {
    return this.#playing;
  }

  /** Tempo en pulsos por minuto en el siguiente pulso por programar. */
  get bpm(): number {
    return this.#timeline(this.#nextBeat).bpmAt(this.#nextBeat);
  }

  start(config: TransportConfig): void {
    this.stop();
    const now = this.#audio.audioTime();
    if (now === null) return;
    const bpm = clampBpm(config.bpm);
    const beatsPerBar = Math.max(1, config.beatsPerBar);
    const countIn = Math.max(0, Math.round(config.countInBeats));
    const total = Math.max(1, config.totalBeats);
    const loop = normalizeLoop(config.loop ?? null, total);
    const from = Math.min(Math.max(0, Math.floor(config.from ?? 0)), total - 1);
    this.#config = { ...config, bpm, beatsPerBar, countInBeats: countIn, totalBeats: total };
    this.#metronome = config.metronome;
    this.#band = config.band;
    this.#loop = loop;
    const startAt = now + START_DELAY_S;
    const first = new Timeline(0, startAt, clampBpm(config.rampFromBpm ?? bpm));
    this.#timelines = [first];
    if (config.rampFromBpm !== undefined && config.rampBeats && config.rampBeats > 0) {
      this.#timelines.push(first.rampFrom(countIn, { toBpm: bpm, beats: config.rampBeats }));
    } else if (config.rampFromBpm !== undefined) {
      this.#timelines.push(first.retempo(countIn, bpm));
    }
    this.#nextBeat = 0;
    this.#songBeat = loop && (from < loop.from || from >= loop.to) ? loop.from : from;
    this.#loops = 0;
    this.#hold = null;
    this.#heldNext = false;
    this.#finished = false;
    this.#history = [];
    this.#playing = true;
    this.#pump();
    this.#timer = this.#timers.setInterval(() => this.#pump(), PUMP_MS);
  }

  stop(): void {
    if (!this.#playing) return;
    this.#end('stopped');
  }

  setBpm(bpm: number): void {
    if (!this.#playing) return;
    const timeline = this.#timeline(this.#nextBeat);
    // El nuevo tempo vale desde el siguiente pulso por programar y cancela una rampa en curso.
    this.#timelines.push(timeline.retempo(this.#nextBeat, clampBpm(bpm)));
  }

  setMetronome(on: boolean): void {
    this.#metronome = on;
  }

  /** Cambia (o quita) la banda: lo que ya está programado suena, lo siguiente sale de la nueva. */
  setBand(events: readonly BandEvent[] | null): void {
    this.#band = events;
  }

  setLoop(loop: TransportLoop | null): void {
    const total = this.#config?.totalBeats ?? 0;
    this.#loop = normalizeLoop(loop, total);
  }

  /**
   * Espera en un tramo de la canción (modo estricto, ADR 0026): al llegar a su final vuelve a su
   * principio sin cortar el reloj, como un bucle que no cuenta vueltas. Con null sigue adelante.
   * La decisión se toma al programar el pulso, unos 150 ms antes de que suene.
   */
  setHold(range: TransportLoop | null): void {
    const total = this.#config?.totalBeats ?? 0;
    this.#hold = normalizeLoop(range, total);
  }

  /** Tramo en espera, o null. */
  get hold(): TransportLoop | null {
    return this.#hold;
  }

  /** Pulso de la canción (con fracción) que suena ahora según el reloj del audio, o null en la cuenta previa. */
  position(): number | null {
    const now = this.#audio.audioTime();
    if (!this.#playing || now === null) return null;
    let found: ScheduledBeat | undefined;
    for (let index = this.#history.length - 1; index >= 0; index--) {
      const entry = this.#history[index] as ScheduledBeat;
      if (entry.time <= now) {
        found = entry;
        break;
      }
    }
    if (!found || found.songBeat === null) return null;
    const timeline = this.#timeline(found.playBeat);
    const fraction = Math.min(1, Math.max(0, timeline.beatAt(now) - found.playBeat));
    return found.songBeat + fraction;
  }

  /** Línea de tiempo vigente en un pulso de reproducción. */
  #timeline(playBeat: number): Timeline {
    for (let index = this.#timelines.length - 1; index >= 0; index--) {
      const timeline = this.#timelines[index] as Timeline;
      if (timeline.anchorBeat <= playBeat) return timeline;
    }
    return this.#timelines[0] as Timeline;
  }

  #timeAt(playBeat: number): number {
    return this.#timeline(playBeat).timeAt(playBeat);
  }

  #pump(): void {
    if (!this.#playing) return;
    const now = this.#audio.audioTime();
    if (now === null) return;
    const horizon = now + LOOKAHEAD_S;
    while (!this.#finished && this.#timeAt(this.#nextBeat) <= horizon) this.#scheduleBeat();
    for (const beat of this.#history) {
      if (!beat.notified && beat.time <= now) {
        beat.notified = true;
        this.#handlers.onbeat?.({
          playBeat: beat.playBeat,
          songBeat: beat.songBeat,
          countIn: beat.countIn,
          loops: beat.loops,
          held: beat.held,
          time: beat.time,
        });
        if (!this.#playing) return;
      }
    }
    if (this.#finished && now >= this.#endTime) {
      this.#end('ended');
      return;
    }
    this.#handlers.onpump?.();
  }

  #scheduleBeat(): void {
    const config = this.#config as TransportConfig;
    const n = this.#nextBeat;
    const time = this.#timeAt(n);
    const next = this.#timeAt(n + 1);
    const inCount = n < config.countInBeats;
    const songBeat = inCount ? null : this.#songBeat;
    const events: ScheduledEvent[] = [];

    if (this.#metronome) {
      const inBar = (inCount ? n : (songBeat as number)) % config.beatsPerBar;
      events.push({ type: 'click', at: time, accent: inBar === 0 });
    }
    if (songBeat !== null && this.#band) {
      const span = next - time;
      const band = this.#band;
      for (let index = lowerBound(band, songBeat); index < band.length; index++) {
        const event = band[index] as BandEvent;
        if (event.beat >= songBeat + 1) break;
        const at = time + (event.beat - songBeat) * span;
        if (event.type === 'note') {
          events.push({
            type: 'note',
            track: event.track,
            at,
            midi: event.midi,
            duration: event.beats * span,
            velocity: event.velocity,
          });
        } else {
          events.push({ type: 'drum', at, piece: event.piece, velocity: event.velocity });
        }
      }
    }
    if (events.length > 0) this.#audio.schedule(events);

    this.#history.push({
      playBeat: n,
      songBeat,
      countIn: inCount ? n + 1 : null,
      loops: this.#loops,
      held: !inCount && this.#heldNext,
      time,
      notified: false,
    });
    if (!inCount) this.#heldNext = false;
    if (this.#history.length > HISTORY) this.#history.shift();

    this.#nextBeat = n + 1;
    if (!inCount) {
      this.#songBeat += 1;
      const loop = this.#loop;
      const hold = this.#hold;
      if (hold && this.#songBeat >= hold.to && this.#songBeat - 1 >= hold.from) {
        // Se espera: el tramo vuelve a empezar y la banda lo repite sin hueco.
        this.#songBeat = hold.from;
        this.#heldNext = true;
      } else if (loop && this.#songBeat >= loop.to) {
        this.#songBeat = loop.from;
        this.#loops++;
      } else if (!loop && this.#songBeat >= config.totalBeats) {
        this.#finished = true;
        this.#endTime = next;
      }
    }
  }

  #end(reason: 'stopped' | 'ended'): void {
    if (this.#timer !== null) this.#timers.clearInterval(this.#timer);
    this.#timer = null;
    this.#playing = false;
    this.#audio.cancelScheduled();
    this.#handlers.onstop?.(reason);
  }
}

function normalizeLoop(loop: TransportLoop | null, total: number): TransportLoop | null {
  if (!loop) return null;
  const from = Math.max(0, Math.floor(loop.from));
  const to = Math.min(total, Math.ceil(loop.to));
  return to > from ? { from, to } : null;
}
