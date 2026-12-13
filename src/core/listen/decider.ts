import type { Chord } from '../theory/types';
import {
  DEFAULT_MATCH,
  matchChord,
  pitchClassesOf,
  recognizeChord,
  type MatchParams,
  type MatchResult,
} from './matcher';
import type { AnalysisFrame } from './types';

/** Por qué la app duda (o no) de lo que oye. Lo muestra el indicador de escucha. */
export type DoubtReason =
  /** No suena nada por encima del ruido. */
  | 'silence'
  /** Satura: demasiado cerca del micrófono o ganancia alta. */
  | 'clipping'
  /** Suena, pero no se parece lo bastante al acorde. */
  | 'weak'
  /** Se parece más (o casi igual) a otro acorde. */
  | 'rival'
  /** Acorde reconocido. */
  | 'ok'
  /** Sin acorde esperado: solo se estiman notas. */
  | 'free';

export interface DecideParams extends MatchParams {
  /** Ventanas seguidas que deben dar acierto antes de aceptarlo (suavizado temporal). */
  smoothing: number;
  /**
   * Ventanas tras un ataque (o tras empezar a sonar) en las que, si no se acepta el acorde, se
   * mantienen las notas anteriores: el golpe del macillo ensucia el espectro unos 40 ms.
   */
  attackHold: number;
  /**
   * Con la app sonando por el altavoz, lo que queda de ella tras restarla puede completar un acorde
   * que el usuario no ha tocado: el umbral sube y los márgenes se multiplican (apartado 5.5).
   */
  referenceThresholdBoost: number;
  referenceMarginFactor: number;
  referencePartialFactor: number;
  lowMidi: number;
  highMidi: number;
}

export const DEFAULT_DECIDE: DecideParams = {
  ...DEFAULT_MATCH,
  smoothing: 1,
  attackHold: 5,
  referenceThresholdBoost: 0.03,
  referenceMarginFactor: 3,
  referencePartialFactor: 1.5,
  lowMidi: 36,
  highMidi: 96,
};

export interface ListenDecision {
  /** Segundos del reloj de la captura: el del ataque si `onset`, si no el de la ventana. */
  time: number;
  /** Notas MIDI estimadas, de grave a aguda. */
  notes: number[];
  /** 0 a 1. */
  confidence: number;
  /** Primera decisión tras un ataque nuevo. */
  onset: boolean;
  /** Las notas cambiaron respecto a la decisión anterior. */
  changed: boolean;
  /** El acorde esperado se acepta (null sin acorde esperado). */
  accepted: boolean | null;
  reason: DoubtReason;
  match: MatchResult | null;
  /** Hipótesis ganadora cuando no se acepta: lo que la app cree que suena. */
  heard: Chord | null;
  dominant: number | null;
  levelDb: number;
}

const same = (a: readonly number[], b: readonly number[]) =>
  a.length === b.length && a.every((value, index) => value === b[index]);

const clamp01 = (value: number) => Math.min(1, Math.max(0, value));

/**
 * Convierte ventanas analizadas en decisiones: compara con el acorde esperado (verificación de
 * hipótesis, apartado 5.1), suaviza en el tiempo y fija las notas que se entregan al validador.
 * Las notas solo validan como acierto si el comparador acepta el acorde: si duda, entrega la
 * hipótesis rival (para decir qué falta o qué sobra) en lugar del acorde esperado.
 */
export class ChordDecider {
  #params: DecideParams;
  #expected: Chord[] = [];
  #passes = 0;
  #latched: number[] | null = null;
  #pendingOnset: number | null = null;
  #silentFrames = 2;
  /** Ventanas que quedan de la espera tras un ataque. */
  #hold = 0;
  #recentNotes: number[][] = [];
  #last: number[] = [];

  constructor(params: Partial<DecideParams> = {}) {
    this.#params = { ...DEFAULT_DECIDE, ...params };
  }

  get params(): DecideParams {
    return this.#params;
  }

  configure(patch: Partial<DecideParams>): void {
    this.#params = { ...this.#params, ...patch };
  }

  /** Acordes que se esperan ahora (null o vacío: reconocimiento libre). */
  expect(chords: readonly Chord[] | null): void {
    const next = chords ? [...chords] : [];
    const key = (list: Chord[]) => list.map((chord) => pitchClassesOf(chord).join('.')).join('|');
    if (key(next) === key(this.#expected)) return;
    this.#expected = next;
    this.#passes = 0;
    this.#latched = null;
  }

  reset(): void {
    this.#passes = 0;
    this.#latched = null;
    this.#pendingOnset = null;
    this.#silentFrames = 2;
    this.#hold = 0;
    this.#recentNotes = [];
    this.#last = [];
  }

  push(frame: AnalysisFrame): ListenDecision {
    const params = this.#params;
    if (frame.onset && frame.onsetTime !== null) {
      this.#pendingOnset = frame.onsetTime;
      this.#passes = 0;
      this.#latched = null;
      this.#recentNotes = [];
      this.#hold = params.attackHold;
    } else if (frame.sounding && this.#silentFrames >= 2) {
      // Empieza a sonar tras un silencio: también es un ataque, aunque el detector llegue después.
      this.#hold = params.attackHold;
    }

    if (!frame.sounding) {
      this.#silentFrames++;
      // Dos ventanas en silencio seguidas: se sueltan las notas.
      if (this.#silentFrames >= 2) {
        this.#passes = 0;
        this.#latched = null;
        this.#recentNotes = [];
        this.#pendingOnset = null;
        return this.#emit(frame, [], 0, null, 'silence', null, null);
      }
      return this.#emit(frame, this.#last, 0, null, 'silence', null, null);
    }
    this.#silentFrames = 0;

    const candidates = frame.notes
      .map((note) => note.midi)
      .filter((midi) => midi >= params.lowMidi && midi <= params.highMidi);
    this.#recentNotes.push(candidates);
    if (this.#recentNotes.length > 3) this.#recentNotes.shift();
    const stable = this.#stableNotes();

    if (this.#expected.length === 0) return this.#free(frame, stable);

    let best: MatchResult | null = null;
    let bestChord: Chord | null = null;
    const matchParams = frame.reference
      ? {
          ...params,
          threshold: params.threshold + params.referenceThresholdBoost,
          margin: params.margin * params.referenceMarginFactor,
          partialMargin: params.partialMargin * params.referencePartialFactor,
        }
      : params;
    for (const chord of this.#expected) {
      const result = matchChord(frame.chroma, chord, matchParams);
      if (!best || result.margin > best.margin) {
        best = result;
        bestChord = chord;
      }
    }
    const match = best as MatchResult;
    const chord = bestChord as Chord;
    if (match.accepted) this.#passes++;
    else if (!this.#latched) this.#passes = 0;

    const clipping = frame.peak > 0.98;
    const confidence =
      clamp01((match.similarity - (params.threshold - 0.25)) / 0.35) *
      clamp01((match.margin + 0.05) / (params.margin + 0.1));

    if (this.#latched || this.#passes >= params.smoothing) {
      this.#hold = 0;
      this.#latched ??= this.#snap(pitchClassesOf(chord), frame, chord);
      return this.#emit(frame, this.#latched, Math.max(confidence, 0.5), true, 'ok', match, chord);
    }

    const reason = clipping ? 'clipping' : match.similarity < params.threshold ? 'weak' : 'rival';
    if (this.#hold > 0) {
      this.#hold--;
      return this.#emit(frame, this.#last, confidence, false, reason, match, null, true);
    }
    const heard = match.best.chord;
    let notes: number[];
    if (
      match.best !== null &&
      match.bestSimilarity >= params.threshold * 0.95 &&
      match.best.pitchClasses.join() !== pitchClassesOf(chord).join()
    ) {
      notes = this.#snap(match.best.pitchClasses, frame, null);
    } else notes = stable;
    notes = this.#guard(notes, chord, frame);
    return this.#emit(frame, notes, confidence, false, reason, match, heard);
  }

  #free(frame: AnalysisFrame, stable: number[]): ListenDecision {
    const params = this.#params;
    if (this.#hold > 0) {
      this.#hold--;
      return this.#emit(frame, this.#last, 0.3, null, 'free', null, null, true);
    }
    const recognized = recognizeChord(frame.chroma, params.harmonics);
    if (
      recognized &&
      recognized.similarity >= params.threshold &&
      recognized.margin >= params.margin
    ) {
      const notes = this.#snap(pitchClassesOf(recognized.chord), frame, recognized.chord);
      return this.#emit(
        frame,
        notes,
        clamp01(recognized.similarity),
        null,
        'free',
        null,
        recognized.chord,
      );
    }
    return this.#emit(frame, stable, 0.3, null, 'free', null, null);
  }

  /** Notas presentes en al menos dos de las tres últimas ventanas. */
  #stableNotes(): number[] {
    const counts = new Map<number, number>();
    for (const list of this.#recentNotes)
      for (const midi of list) counts.set(midi, (counts.get(midi) ?? 0) + 1);
    const needed = Math.min(2, this.#recentNotes.length);
    return [...counts]
      .filter(([, count]) => count >= needed)
      .map(([midi]) => midi)
      .sort((a, b) => a - b);
  }

  /**
   * Coloca cada clase de nota en una octava: la de la nota estimada más grave de esa clase o, si
   * no la hay, la del semitono con más energía. Con bajo en el símbolo, el bajo va el primero.
   */
  #snap(pitchClasses: readonly number[], frame: AnalysisFrame, chord: Chord | null): number[] {
    const { lowMidi, highMidi } = this.#params;
    const estimated = frame.notes.map((note) => note.midi).sort((a, b) => a - b);
    const notes: number[] = [];
    for (const pc of pitchClasses) {
      const found = estimated.find((midi) => midi % 12 === pc);
      if (found !== undefined) {
        notes.push(found);
        continue;
      }
      let bestMidi = -1;
      let bestEnergy = -1;
      for (let midi = lowMidi; midi <= highMidi; midi++) {
        if (midi % 12 !== pc) continue;
        const energy = frame.pitches[midi] as number;
        if (energy > bestEnergy) {
          bestEnergy = energy;
          bestMidi = midi;
        }
      }
      if (bestMidi >= 0) notes.push(bestMidi);
    }
    const bass = chord?.bass?.pitchClass;
    if (bass !== undefined && notes.length > 0) {
      const lowest = Math.min(...notes);
      const index = notes.findIndex((midi) => midi % 12 === bass);
      if (index >= 0 && (notes[index] as number) !== lowest) {
        let midi = notes[index] as number;
        while (midi > lowest) midi -= 12;
        notes[index] = Math.max(lowMidi, midi);
      }
    }
    return [...new Set(notes)].sort((a, b) => a - b);
  }

  /** Sin aceptar, las notas entregadas nunca contienen el acorde esperado entero. */
  #guard(notes: number[], chord: Chord, frame: AnalysisFrame): number[] {
    const required = pitchClassesOf(chord);
    const present = new Set(notes.map((midi) => midi % 12));
    if (!required.every((pc) => present.has(pc))) return notes;
    let weakest = required[0] as number;
    for (const pc of required)
      if ((frame.chroma[pc] as number) < (frame.chroma[weakest] as number)) weakest = pc;
    return notes.filter((midi) => midi % 12 !== weakest);
  }

  #emit(
    frame: AnalysisFrame,
    notes: number[],
    confidence: number,
    accepted: boolean | null,
    reason: DoubtReason,
    match: MatchResult | null,
    heard: Chord | null,
    holding = false,
  ): ListenDecision {
    const changed = !holding && !same(notes, this.#last);
    this.#last = notes;
    let onset = false;
    let time = frame.time;
    if (changed && notes.length > 0 && this.#pendingOnset !== null) {
      onset = true;
      time = this.#pendingOnset;
    }
    // El ataque se consume con la primera decisión aceptada, o se mantiene mientras no se acepte.
    if (onset && accepted !== false) this.#pendingOnset = null;
    return {
      time,
      notes,
      confidence: clamp01(confidence),
      onset,
      changed,
      accepted,
      reason: frame.peak > 0.98 && reason !== 'ok' ? 'clipping' : reason,
      match,
      heard,
      dominant: frame.dominant,
      levelDb: frame.levelDb,
    };
  }
}
