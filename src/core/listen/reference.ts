import { HARMONIC_OFFSETS, midiToHz } from './pitch-spectrum';

/** Una nota que la app hace sonar por el altavoz, en el reloj de la captura (segundos). */
export interface ReferenceNote {
  midi: number;
  /** Instante en que empieza a sonar. */
  start: number;
  /** Instante en que se suelta (para un clic, casi el mismo que `start`). */
  end: number;
  /** 0 a 1. */
  velocity: number;
  /** Segundos en que la energía cae a 1/e: largo para el piano, corto para el clic. */
  decay: number;
}

/** Cuánto pesa cada armónico de una nota de referencia frente a su fundamental. */
const REFERENCE_HARMONICS = [1, 0.7, 0.4, 0.3, 0.2, 0.15];
/** Tras soltar, la nota se apaga en este tiempo. */
const RELEASE = 0.25;
/** Ventana tras el inicio de una nota en la que se mide cuánto llega del altavoz al micrófono. */
const LEARN_FROM = 0.02;
const LEARN_TO = 0.07;
/** Medidas de acoplamiento que se recuerdan; se usa su mediana. */
const LEARN_HISTORY = 9;
/** Por debajo de esta frecuencia, el altavoz de un móvil o un portátil apenas da energía. */
const SPEAKER_LOW_HZ = 300;
/**
 * Se resta algo menos de lo previsto: restar de más borra las notas del usuario cuando toca lo
 * mismo que la banda, y restar de menos solo deja un poco de banda en el cromagrama.
 */
const STRENGTH = 1;

/** Respuesta aproximada de un altavoz pequeño: cae 12 dB por octava por debajo de 300 Hz. */
function speakerResponse(midi: number): number {
  return Math.min(1, (midiToHz(midi) / SPEAKER_LOW_HZ) ** 2);
}

/** Registros (octavas desde Do2) en los que se mide el acoplamiento por separado. */
const REGISTERS = 7;
function registerOf(midi: number): number {
  return Math.min(REGISTERS - 1, Math.max(0, Math.floor((midi - 36) / 12)));
}

/**
 * Cancelación simple por referencia (apartado 5.5): la app sabe qué notas hace sonar y cuándo, así
 * que resta del espectro por semitonos la energía que esas notas aportan. La ganancia entre el
 * altavoz y el micrófono (`coupling`) se mide en la primera ventana de cada nota, antes de que
 * nadie pueda reaccionar a ella, y se usa la mediana de las últimas medidas: los clics del compás
 * de entrada la fijan antes de que el usuario toque.
 */
export class ReferenceCanceller {
  #notes: ReferenceNote[] = [];
  /** Energía del semitono justo antes de que empiece cada nota. */
  #baseline = new Map<ReferenceNote, number>();
  #learned = new Set<ReferenceNote>();
  /** Medidas por registro: el altavoz no responde igual en los graves que en los agudos. */
  #estimates: number[][] = Array.from({ length: REGISTERS }, () => []);
  #couplings: (number | null)[] = Array.from({ length: REGISTERS }, () => null);
  #previous: Float32Array | null = null;

  /** Ganancia del altavoz al micrófono (mediana de todos los registros), o null sin medir. */
  get coupling(): number | null {
    const known = this.#couplings.filter((value): value is number => value !== null);
    if (known.length === 0) return null;
    return known.sort((a, b) => a - b)[Math.floor(known.length / 2)] as number;
  }

  /**
   * Acoplamiento para una nota: el de su registro o, si aún no se ha medido, el del registro medido
   * más cercano corregido con la respuesta típica de un altavoz pequeño.
   */
  #couplingAt(midi: number): number {
    const register = registerOf(midi);
    const own = this.#couplings[register];
    if (own !== null && own !== undefined) return own;
    let best: { value: number; distance: number; register: number } | null = null;
    this.#couplings.forEach((value, index) => {
      if (value === null) return;
      const distance = Math.abs(index - register);
      if (!best || distance < best.distance) best = { value, distance, register: index };
    });
    if (!best) return 0;
    const { value, register: from } = best as { value: number; register: number };
    const center = (index: number) => 36 + index * 12 + 6;
    return (value * speakerResponse(center(register))) / speakerResponse(center(from));
  }

  get notes(): readonly ReferenceNote[] {
    return this.#notes;
  }

  add(notes: readonly ReferenceNote[]): void {
    this.#notes.push(...notes);
  }

  clear(): void {
    this.#notes = [];
    this.#baseline.clear();
    this.#learned.clear();
  }

  #envelope(note: ReferenceNote, time: number): number {
    if (time < note.start - 0.01) return 0;
    const age = Math.max(0, time - note.start);
    let level = note.velocity * Math.exp(-age / note.decay);
    if (time > note.end) level *= Math.max(0, 1 - (time - note.end) / RELEASE);
    return level;
  }

  #learn(note: ReferenceNote, pitches: Float32Array, envelope: number): void {
    this.#learned.add(note);
    const before = this.#baseline.get(note) ?? this.#previous?.[note.midi] ?? 0;
    const added = Math.max(0, (pitches[note.midi] ?? 0) - before);
    const register = registerOf(note.midi);
    const estimates = this.#estimates[register] as number[];
    estimates.push(added / envelope);
    if (estimates.length > LEARN_HISTORY) estimates.shift();
    const sorted = [...estimates].sort((a, b) => a - b);
    this.#couplings[register] = sorted[Math.floor(sorted.length / 2)] as number;
  }

  /**
   * Resta la referencia de `pitches` (energía lineal por nota MIDI) en el instante `time`. Devuelve
   * true si había alguna nota de referencia sonando.
   */
  apply(pitches: Float32Array, time: number): boolean {
    this.#notes = this.#notes.filter((note) => time <= note.end + RELEASE + 0.05);
    for (const note of [...this.#baseline.keys()])
      if (!this.#notes.includes(note)) this.#baseline.delete(note);
    for (const note of [...this.#learned])
      if (!this.#notes.includes(note)) this.#learned.delete(note);
    let active = false;
    for (const note of this.#notes) {
      if (time < note.start - 0.01) {
        // Aún no suena: se guarda el nivel del semitono para comparar después.
        this.#baseline.set(note, pitches[note.midi] ?? 0);
        continue;
      }
      const envelope = this.#envelope(note, time);
      if (envelope <= 0) continue;
      active = true;
      const age = time - note.start;
      if (age >= LEARN_FROM && age <= LEARN_TO && !this.#learned.has(note))
        this.#learn(note, pitches, envelope);
      const level = envelope * STRENGTH;
      REFERENCE_HARMONICS.forEach((weight, h) => {
        const index = note.midi + (HARMONIC_OFFSETS[h] ?? 0);
        if (index > 127) return;
        const predicted = this.#couplingAt(index) * level * weight;
        pitches[index] = Math.max(0, (pitches[index] as number) - predicted);
      });
    }
    this.#previous = Float32Array.from(pitches);
    return active;
  }
}
