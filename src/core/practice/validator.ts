import { bassMidi } from '../theory/chords';
import { voiceChord } from '../theory/voicing';
import type { Chord, ChordRole } from '../theory/types';

/** Acorde esperado (ADR 0007). */
export interface ChordTarget {
  chord: Chord;
  /** Inversión que se pide. Solo cuenta con `inversion: 'exact'`. */
  inversion?: number;
  /** Disposición exacta esperada. Sin ella se usa la del acorde en la inversión pedida. */
  midi?: readonly number[];
}

export interface ValidationOptions {
  /** `any` compara clases de nota; `exact` compara notas MIDI contra la disposición esperada. */
  octave: 'any' | 'exact';
  /** `allow` admite la misma clase de nota en varias octavas; `strict` cuenta las repetidas como sobrantes. */
  duplicates: 'allow' | 'strict';
  /** `any` admite cualquier orden; `exact` exige el bajo de la inversión pedida. */
  inversion: 'any' | 'exact';
}

export const DEFAULT_VALIDATION: ValidationOptions = {
  octave: 'any',
  duplicates: 'allow',
  inversion: 'any',
};

export type VerdictStatus = 'empty' | 'ok' | 'partial' | 'error';

export interface MissingNote {
  pitchClass: number;
  /** Nombre con la enarmonía del acorde, sin octava. */
  name: string;
  role: ChordRole | 'bass';
  /** Tecla donde se espera en la disposición del objetivo. */
  midi: number;
}

export interface ExtraNote {
  midi: number;
  /** `foreign` no pertenece al acorde; `duplicate` es una repetición que la configuración no admite. */
  reason: 'foreign' | 'duplicate';
}

export interface Verdict {
  status: VerdictStatus;
  /** Notas tocadas que valen, de grave a aguda. */
  correct: number[];
  missing: MissingNote[];
  extra: ExtraNote[];
  /** `none` si no se exige un bajo concreto. */
  bass: 'ok' | 'wrong' | 'none';
  /** Cuántas clases de nota (o notas, en octava exacta) exige el objetivo. */
  requiredCount: number;
}

interface Required {
  pitchClass: number;
  /** Nombre con la enarmonía del acorde, sin octava. */
  name: string;
  role: ChordRole | 'bass';
  /** Tecla donde se espera en la disposición del objetivo. */
  midi: number;
}

/** Disposición que se espera: la indicada, o el acorde en su inversión con el bajo si lo hay. */
export function targetMidis(target: ChordTarget): number[] {
  if (target.midi) return [...target.midi].sort((a, b) => a - b);
  const notes = voiceChord(target.chord, target.inversion ?? 0).map((note) => note.midi);
  const lowest = Math.min(...notes);
  const bass = bassMidi(target.chord, lowest);
  return [...(bass === null ? [] : [bass]), ...notes].sort((a, b) => a - b);
}

function pc(midi: number): number {
  return ((midi % 12) + 12) % 12;
}

/** Notas que exige el objetivo, una por clase de nota, cada una con su tecla en la disposición. */
function requiredNotes(target: ChordTarget, midis: readonly number[]): Required[] {
  const { chord } = target;
  const keyOf = new Map<number, number>();
  for (const midi of midis) if (!keyOf.has(pc(midi))) keyOf.set(pc(midi), midi);
  const result: Required[] = chord.notes.map((note) => ({
    pitchClass: note.pitchClass,
    name: note.name,
    role: note.role,
    midi: keyOf.get(note.pitchClass) ?? 60 + note.pitchClass,
  }));
  // Un bajo que no es nota del acorde (C/D) también hay que tocarlo.
  if (chord.bass && !result.some((note) => note.pitchClass === chord.bass?.pitchClass)) {
    result.push({
      pitchClass: chord.bass.pitchClass,
      name: chord.bass.name,
      role: 'bass',
      midi: keyOf.get(chord.bass.pitchClass) ?? 48 + chord.bass.pitchClass,
    });
  }
  return result;
}

/** Clase de nota que debe sonar en el bajo, o null si el objetivo no lo exige. */
function expectedBass(
  target: ChordTarget,
  midis: readonly number[],
  options: ValidationOptions,
): number | null {
  if (target.chord.bass) return target.chord.bass.pitchClass;
  if (options.inversion !== 'exact' || target.inversion === undefined) return null;
  const lowest = midis[0];
  return lowest === undefined ? null : pc(lowest);
}

/**
 * Compara las notas tocadas con el acorde esperado. Es una función pura: no sabe si las notas
 * vienen de MIDI, del teclado o del micrófono.
 */
export function validate(
  target: ChordTarget,
  played: readonly number[],
  options: ValidationOptions = DEFAULT_VALIDATION,
): Verdict {
  const notes = [...new Set(played)].sort((a, b) => a - b);
  const midis = targetMidis(target);
  const required = requiredNotes(target, midis);
  const bassPc = expectedBass(target, midis, options);

  const correct: number[] = [];
  const extra: ExtraNote[] = [];
  let missing: MissingNote[];
  let requiredCount: number;

  if (options.octave === 'exact') {
    const expected = new Set(midis);
    requiredCount = expected.size;
    for (const midi of notes) {
      if (expected.has(midi)) correct.push(midi);
      else extra.push({ midi, reason: 'foreign' });
    }
    const have = new Set(correct);
    missing = [...expected]
      .filter((midi) => !have.has(midi))
      .flatMap((midi) => {
        const note = required.find((candidate) => candidate.pitchClass === pc(midi));
        return note ? [{ ...note, midi }] : [];
      });
  } else {
    requiredCount = required.length;
    const wanted = new Set(required.map((note) => note.pitchClass));
    const seen = new Set<number>();
    for (const midi of notes) {
      if (!wanted.has(pc(midi))) extra.push({ midi, reason: 'foreign' });
      else if (seen.has(pc(midi)) && options.duplicates === 'strict') {
        extra.push({ midi, reason: 'duplicate' });
      } else {
        correct.push(midi);
        seen.add(pc(midi));
      }
    }
    missing = required.filter((note) => !seen.has(note.pitchClass));
  }

  const lowest = notes[0];
  const bass: Verdict['bass'] =
    bassPc === null || lowest === undefined ? 'none' : pc(lowest) === bassPc ? 'ok' : 'wrong';

  return {
    status: classify(notes.length, correct, missing, extra, bass),
    correct,
    missing,
    extra,
    bass,
    requiredCount,
  };
}

function classify(
  playedCount: number,
  correct: readonly number[],
  missing: readonly MissingNote[],
  extra: readonly ExtraNote[],
  bass: Verdict['bass'],
): VerdictStatus {
  if (playedCount === 0) return 'empty';
  if (missing.length === 0 && extra.length === 0 && bass !== 'wrong') return 'ok';
  const distinct = new Set(correct.map(pc)).size;
  if (distinct === 0 || extra.length > distinct) return 'error';
  return 'partial';
}

const RANK: Record<VerdictStatus, number> = { empty: 0, error: 1, partial: 2, ok: 3 };

/** Notas con marca de tiempo: lo mínimo que necesita la ventana, sin depender de `ChordFrame`. */
export interface TimedNotes {
  t: number;
  notes: readonly number[];
  /** El fotograma trae un ataque nuevo. Sin dato se supone que sí. */
  onset?: boolean;
}

export interface TimeWindow {
  /** Inicio del compás o del pulso donde debe sonar el acorde, en ms. */
  from: number;
  to: number;
  /** Cuánto antes de `from` se acepta una nota adelantada, en ms. Por defecto 150. */
  early?: number;
}

export interface WindowResult {
  /** El mejor veredicto visto en la ventana. */
  verdict: Verdict;
  /** Instante en que se alcanzó ese veredicto. */
  achievedAt: number | null;
  /** Diferencia con `from` en ms (negativa si se adelantó). Solo con acierto. */
  deviationMs: number | null;
}

export const DEFAULT_EARLY_MS = 150;

/**
 * Evalúa una corriente de notas dentro de una ventana y se queda con el mejor veredicto. Gana el
 * estado más alto (acierto, parcial, error) y, a igualdad, el más temprano. Se acepta una nota
 * adelantada hasta `early` ms antes de `from`. Un fotograma que solo suelta notas (`onset` falso)
 * cuenta únicamente si da acierto: al levantar el acorde anterior no se está intentando el nuevo.
 */
export function validateWindow(
  target: ChordTarget,
  frames: readonly TimedNotes[],
  span: TimeWindow,
  options: ValidationOptions = DEFAULT_VALIDATION,
): WindowResult {
  const start = span.from - (span.early ?? DEFAULT_EARLY_MS);
  let best: Verdict = validate(target, [], options);
  let achievedAt: number | null = null;
  for (const frame of frames) {
    if (frame.t < start || frame.t > span.to) continue;
    const verdict = validate(target, frame.notes, options);
    if (frame.onset === false && verdict.status !== 'ok') continue;
    if (RANK[verdict.status] > RANK[best.status]) {
      best = verdict;
      achievedAt = frame.t;
    }
  }
  return {
    verdict: best,
    achievedAt,
    // Milisegundos enteros: la marca de tiempo del navegador trae decimales que no significan nada.
    deviationMs:
      best.status === 'ok' && achievedAt !== null ? Math.round(achievedAt - span.from) : null,
  };
}
