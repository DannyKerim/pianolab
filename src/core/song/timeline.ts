/** Rampa lineal de tempo en pulsos: de `bpm` al inicio hasta `toBpm` tras `beats` pulsos. */
export interface TempoRamp {
  toBpm: number;
  beats: number;
}

const FLAT = 1e-9;

/**
 * Relación entre pulsos y segundos desde un punto de anclaje (ADR 0013). Con tempo constante es
 * una recta; con rampa, el tempo crece linealmente con el pulso y el tiempo sale de integrar
 * `60 / bpm(b)`, que tiene forma cerrada: no hay saltos de tempo. Después de la rampa sigue
 * constante en `toBpm`. Es inmutable: cambiar el tempo en marcha crea otra con `retempo`.
 */
export class Timeline {
  readonly anchorBeat: number;
  readonly anchorTime: number;
  readonly bpm: number;
  readonly ramp: TempoRamp | null;

  constructor(anchorBeat: number, anchorTime: number, bpm: number, ramp: TempoRamp | null = null) {
    this.anchorBeat = anchorBeat;
    this.anchorTime = anchorTime;
    this.bpm = bpm;
    this.ramp = ramp && ramp.beats > 0 && ramp.toBpm !== bpm ? ramp : null;
  }

  /** Pendiente de la rampa en BPM por pulso. */
  get #slope(): number {
    return this.ramp ? (this.ramp.toBpm - this.bpm) / this.ramp.beats : 0;
  }

  /** Segundos que dura la rampa entera. */
  get rampSeconds(): number {
    const ramp = this.ramp;
    if (!ramp) return 0;
    return (60 * Math.log(ramp.toBpm / this.bpm)) / this.#slope;
  }

  /** Tempo en BPM en un pulso. */
  bpmAt(beat: number): number {
    const ramp = this.ramp;
    const local = beat - this.anchorBeat;
    if (!ramp || local <= 0) return this.bpm;
    return local >= ramp.beats ? ramp.toBpm : this.bpm + this.#slope * local;
  }

  /** Instante, en segundos, en que cae un pulso. */
  timeAt(beat: number): number {
    const local = beat - this.anchorBeat;
    const ramp = this.ramp;
    if (!ramp || local <= 0) return this.anchorTime + (local * 60) / this.bpm;
    if (local >= ramp.beats) {
      return this.anchorTime + this.rampSeconds + ((local - ramp.beats) * 60) / ramp.toBpm;
    }
    return this.anchorTime + (60 * Math.log(this.bpmAt(beat) / this.bpm)) / this.#slope;
  }

  /** Pulso (con fracción) que suena en un instante: la inversa de `timeAt`. */
  beatAt(time: number): number {
    const local = time - this.anchorTime;
    const ramp = this.ramp;
    if (!ramp || local <= 0) return this.anchorBeat + (local * this.bpm) / 60;
    const rampSeconds = this.rampSeconds;
    if (local >= rampSeconds) {
      return this.anchorBeat + ramp.beats + ((local - rampSeconds) * ramp.toBpm) / 60;
    }
    const slope = this.#slope;
    if (Math.abs(slope) < FLAT) return this.anchorBeat + (local * this.bpm) / 60;
    return this.anchorBeat + (this.bpm * (Math.exp((slope * local) / 60) - 1)) / slope;
  }

  /** Otra línea con tempo constante desde `beat`, sin hueco ni solape con esta. */
  retempo(beat: number, bpm: number): Timeline {
    return new Timeline(beat, this.timeAt(beat), bpm);
  }

  /** Otra línea que arranca una rampa en `beat` desde el tempo que había allí. */
  rampFrom(beat: number, ramp: TempoRamp): Timeline {
    return new Timeline(beat, this.timeAt(beat), this.bpmAt(beat), ramp);
  }
}
