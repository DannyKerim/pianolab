import { bassMidi, voiceLeadInWindow, type Chord } from '../theory';
import type { Hand } from './kpi';
import {
  DEFAULT_EARLY_MS,
  validate,
  validateWindow,
  type ChordTarget,
  type ValidationOptions,
  type Verdict,
  type VerdictStatus,
} from './validator';

/** La nota más grave que se pide a la mano izquierda: el Do2 de un teclado de 61 teclas. */
export const MIN_LEFT_MIDI = 36;
/** La nota más aguda que se pide: el Do7, el límite del teclado de la app. */
const MAX_HAND_MIDI = 96;

/** Octava (en notación científica: Do4 es el Do central) en que se toca cada mano. */
export interface HandOctaves {
  right: number;
  left: number;
}

export const DEFAULT_HAND_OCTAVES: HandOctaves = { right: 4, left: 3 };
export const RIGHT_OCTAVES = { min: 3, max: 6 } as const;
export const LEFT_OCTAVES = { min: 2, max: 5 } as const;

/**
 * Cambia la octava de una mano y mantiene a la izquierda por debajo de la derecha: si la nueva
 * octava choca con la de la otra mano, esta se aparta una octava.
 */
export function setHandOctave(current: HandOctaves, hand: Hand, octave: number): HandOctaves {
  const range = hand === 'right' ? RIGHT_OCTAVES : LEFT_OCTAVES;
  const wanted = Math.round(Number.isFinite(octave) ? octave : current[hand]);
  const chosen = Math.min(range.max, Math.max(range.min, wanted));
  const next = { ...current, [hand]: chosen };
  if (next.left >= next.right) {
    if (hand === 'right') next.left = next.right - 1;
    else next.right = next.left + 1;
  }
  return next;
}

/**
 * Teclas entre las que se mueve una mano. La de la octava `n` va del Do de esa octava al Si, con
 * unas notas de margen para los acordes anchos: hacia abajo la izquierda y hacia arriba la derecha.
 * Así las dos ventanas no se tocan nunca mientras la izquierda esté por debajo de la derecha.
 */
export function handWindow(hand: Hand, octave: number): { low: number; high: number } {
  const base = 12 * (octave + 1);
  return hand === 'right'
    ? { low: base, high: Math.min(MAX_HAND_MIDI, base + 14) }
    : { low: Math.max(MIN_LEFT_MIDI, base - 4), high: base + 11 };
}

/** Lo que se espera de cada mano en un momento del ejercicio a dos manos; null en un silencio. */
export interface HandPlan {
  right: ChordTarget | null;
  left: ChordTarget | null;
  /** Las notas hasta esta (incluida) son de la mano izquierda; las demás, de la derecha. */
  split: number;
}

/**
 * Coloca los acordes de una mano en su octava, conduciendo las voces dentro de su ventana. La
 * derecha toca el acorde sin el bajo escrito (`C/E` suena como `C`); la izquierda lo lleva debajo.
 */
export function voiceHand(
  chords: readonly (Chord | null)[],
  hand: Hand,
  octave: number,
  options: { rootPosition?: boolean } = {},
): (ChordTarget | null)[] {
  const { low, high } = handWindow(hand, octave);
  const voicings = voiceLeadInWindow(chords, low, high, options);
  return chords.map((chord, index) => {
    const voicing = voicings[index];
    if (!chord || !voicing) return null;
    if (hand === 'right') {
      return { chord: { ...chord, bass: null }, inversion: voicing.inversion, midi: voicing.midi };
    }
    const bass = bassMidi(chord, Math.min(...voicing.midi));
    return {
      chord,
      inversion: voicing.inversion,
      midi: bass === null ? voicing.midi : [bass, ...voicing.midi],
    };
  });
}

/** Punto de corte entre las manos cuando una de ellas calla: el hueco entre sus ventanas. */
export function defaultSplit(octaves: HandOctaves): number {
  return (handWindow('left', octaves.left).high + handWindow('right', octaves.right).low) / 2;
}

/** Reparte las notas de dos manos por un punto de corte entre la más aguda de la izquierda y la más grave de la derecha. */
export function pairHands(
  right: ChordTarget | null,
  left: ChordTarget | null,
  octaves: HandOctaves,
): HandPlan {
  const rightNotes = right?.midi ?? [];
  const leftNotes = left?.midi ?? [];
  let split = defaultSplit(octaves);
  if (rightNotes.length > 0 && leftNotes.length > 0) {
    const top = Math.max(...leftNotes);
    const bottom = Math.min(...rightNotes);
    split = top < bottom ? (top + bottom) / 2 : top;
  } else if (leftNotes.length > 0) {
    split = Math.max(split, Math.max(...leftNotes));
  } else if (rightNotes.length > 0) {
    split = Math.min(split, Math.min(...rightNotes) - 0.5);
  }
  return { right, left, split };
}

/** Reparto de un acorde en que las dos manos tienen algo que tocar. */
export interface FullHandPlan extends HandPlan {
  right: ChordTarget;
  left: ChordTarget;
}

export interface HandedPlan {
  /** Objetivo de la mano derecha de cada acorde, ya colocado en su octava. */
  rights: ChordTarget[];
  plans: FullHandPlan[];
}

/** Las dos manos tocan los mismos acordes (el ejercicio de progresión), cada una en su octava. */
export function buildHandPlans(
  chords: readonly Chord[],
  octaves: HandOctaves = DEFAULT_HAND_OCTAVES,
  options: { rootPosition?: boolean } = {},
): HandedPlan {
  const rights = voiceHand(chords, 'right', octaves.right, options) as ChordTarget[];
  const lefts = voiceHand(chords, 'left', octaves.left, options) as ChordTarget[];
  return {
    rights,
    plans: rights.map((right, index) => ({
      ...pairHands(right, lefts[index] ?? null, octaves),
      right,
      left: lefts[index] as ChordTarget,
    })),
  };
}

export function handOf(note: number, split: number): Hand {
  return note <= split ? 'left' : 'right';
}

export function notesOfHand(notes: readonly number[], hand: Hand, split: number): number[] {
  return notes.filter((note) => handOf(note, split) === hand);
}

/** Lo que muestra una mano que no tiene nada que tocar. */
const IDLE_VERDICT: Verdict = {
  status: 'empty',
  correct: [],
  missing: [],
  extra: [],
  bass: 'none',
  requiredCount: 0,
};

/** Verdict en vivo de cada mano con las notas que suenan ahora. */
export function handVerdicts(
  plan: HandPlan,
  notes: readonly number[],
  options: ValidationOptions,
): Record<Hand, Verdict> {
  const verdictOf = (target: ChordTarget | null, hand: Hand) =>
    target ? validate(target, notesOfHand(notes, hand, plan.split), options) : IDLE_VERDICT;
  return { right: verdictOf(plan.right, 'right'), left: verdictOf(plan.left, 'left') };
}

/** Instantes (ms) en que cae cada golpe de una mano repartidos a partes iguales en el acorde. */
export function hitTimes(from: number, durationMs: number, hits: number): number[] {
  return Array.from({ length: hits }, (_, index) => from + (index * durationMs) / hits);
}

export interface HandedFrame {
  t: number;
  notes: readonly number[];
  onset?: boolean;
  /** Nota que se acaba de atacar. */
  attack?: number;
}

export interface HitOutcome {
  hand: Hand;
  /** Posición del golpe dentro del acorde (0 es el primero). */
  slot: number;
  status: VerdictStatus;
  deviationMs: number | null;
}

export interface HitCounts {
  rightHits: number;
  leftHits: number;
}

/**
 * Puntúa cada golpe de cada mano de un acorde. Un golpe necesita un ataque nuevo de esa mano dentro
 * de su hueco (con un margen de adelanto) y ese ataque debe formar el acorde con las notas de la
 * mano. Mantener pulsado lo del golpe anterior no cuenta.
 */
export function evaluateHits(
  plan: HandPlan,
  frames: readonly HandedFrame[],
  from: number,
  durationMs: number,
  counts: HitCounts,
  options: ValidationOptions,
): HitOutcome[] {
  const evaluate = (hand: Hand, hits: number): HitOutcome[] => {
    const target = hand === 'right' ? plan.right : plan.left;
    if (!target) return [];
    const own = frames
      .filter((frame) => frame.onset && frame.attack !== undefined)
      .filter((frame) => handOf(frame.attack as number, plan.split) === hand)
      .map((frame) => ({
        t: frame.t,
        notes: notesOfHand(frame.notes, hand, plan.split),
        onset: true,
      }));
    const slot = durationMs / hits;
    const early = Math.min(DEFAULT_EARLY_MS, slot * 0.4);
    return hitTimes(from, durationMs, hits).map((start, index) => {
      const result = validateWindow(
        target,
        own,
        { from: start, to: start + slot - early, early },
        options,
      );
      return {
        hand,
        slot: index,
        status: result.verdict.status,
        deviationMs: result.deviationMs,
      };
    });
  };
  return [...evaluate('right', counts.rightHits), ...evaluate('left', counts.leftHits)];
}

/** Estado del acorde entero a partir de sus golpes: acierto solo si todos lo son. */
export function combineHits(hits: readonly HitOutcome[]): VerdictStatus {
  if (hits.length > 0 && hits.every((hit) => hit.status === 'ok')) return 'ok';
  if (hits.some((hit) => hit.status === 'ok' || hit.status === 'partial')) return 'partial';
  if (hits.some((hit) => hit.status === 'error')) return 'error';
  return 'empty';
}
