import { quarterPerBeat } from '../song/figures';
import type { TimeSignature } from '../song/types';
import { keySignature, type KeySignature } from '../theory/keys';
import { beamUnit, onGrid, splitDuration, tupletValue, type NoteValue } from './durations';
import type { Clef, ScoreInput, ScoreNote, StaffId } from './types';

/**
 * Disposición del pentagrama (ADR 0029): de los golpes de cada mano a figuras con su posición en
 * unidades de dibujo. Una unidad es la décima parte del espacio entre dos líneas; cada paso
 * diatónico (de línea a espacio) son 5. Núcleo puro: el componente solo pinta lo que sale de aquí.
 */

const SPACE = 10;
const STEP = SPACE / 2;
export const STAFF_HEIGHT = SPACE * 4;
/** Ancho de una cabeza normal y de la pastilla con el nombre de la nota. */
const HEAD_WIDTH = 11;
export const PILL_HEIGHT = 9.6;
const STEM = 33;
const MIN_STEM = 26;
/** Unidades por negra: el compás mide lo que duran sus figuras, con un mínimo por golpe. */
const QUARTER = 34;
const PAD_START = 14;
const PAD_END = 12;

const LETTERS = 'CDEFGAB';
const NATURALS = [0, 2, 4, 5, 7, 9, 11];
const SHARP_ORDER = 'FCGDAEB';
const FLAT_ORDER = 'BEADGCF';
/** Pasos de la línea inferior y superior de cada clave (Mi4 y Fa5; Sol2 y La3). */
const CLEF_STEPS: Record<Clef, { bottom: number; top: number }> = {
  treble: { bottom: 30, top: 38 },
  bass: { bottom: 18, top: 26 },
};
/** Paso donde va cada alteración de la armadura en clave de sol (en fa, dos octavas más abajo). */
const SHARP_STEPS = [38, 35, 39, 36, 33, 37, 34];
const FLAT_STEPS = [34, 37, 33, 36, 32, 35, 31];

export interface LaidHead {
  midi: number;
  step: number;
  y: number;
  /** Desplazamiento horizontal de la cabeza (segundas en un acorde). */
  dx: number;
  label: string;
  /** Ancho de la pastilla con el nombre. */
  width: number;
  accidental: string | null;
  accDx: number;
  ledgers: number[];
  /** Ligada a la misma nota del golpe siguiente. */
  tie: boolean;
  dotY: number;
}

export interface LaidNote {
  id: number;
  staff: number;
  x: number;
  /** Tramo que suena, en pulsos de la canción. */
  start: number;
  end: number;
  rest: boolean;
  /** Silencio de compás entero (se centra). */
  wholeBar: boolean;
  value: NoteValue;
  dots: 0 | 1;
  heads: LaidHead[];
  up: boolean;
  stem: { x: number; y1: number; y2: number } | null;
  flags: number;
  restY: number;
  ref: number;
  tuplet: boolean;
}

/** Corchete de tresillo con su "3". */
export interface LaidTuplet {
  staff: number;
  x1: number;
  x2: number;
  y: number;
  up: boolean;
}

export interface LaidBeam {
  staff: number;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  up: boolean;
}

export interface LaidTie {
  staff: number;
  x1: number;
  x2: number;
  y: number;
  up: boolean;
}

export interface LaidBar {
  index: number;
  x: number;
  width: number;
  start: number;
  beats: number;
  section: string | null;
}

export interface LaidChord {
  x: number;
  start: number;
  ref: number;
  root: string;
  suffix: string;
  label: string;
}

export interface LaidLyric {
  x: number;
  start: number;
  text: string;
}

export interface LaidStaff {
  id: StaffId;
  clef: Clef;
  top: number;
}

export interface KeyAccidental {
  staff: number;
  y: number;
  glyph: '♯' | '♭';
  x: number;
}

export interface ScoreLayout {
  width: number;
  height: number;
  staves: LaidStaff[];
  bars: LaidBar[];
  notes: LaidNote[];
  beams: LaidBeam[];
  ties: LaidTie[];
  tuplets: LaidTuplet[];
  chords: LaidChord[];
  lyrics: LaidLyric[];
  /** Posición horizontal de cada golpe, para colocar la barra que avanza con la canción. */
  timeline: { beat: number; x: number }[];
  lyricY: number;
  chordY: number;
  sectionY: number;
  header: {
    width: number;
    keyAccidentals: KeyAccidental[];
    timeX: number;
    time: TimeSignature;
    signature: KeySignature;
  };
  labels: boolean;
}

const EPS = 1e-6;

/** Paso diatónico de una nota escrita (Do0 es 0, Do4 es 28) y su alteración. */
export function staffStep(note: ScoreNote): { step: number; alter: number } {
  const letter = note.name.charAt(0).toUpperCase();
  const index = Math.max(0, LETTERS.indexOf(letter));
  const marks = note.name.slice(1);
  let alter = 0;
  for (const char of marks) {
    if (char === '#' || char === '♯') alter++;
    else if (char === 'b' || char === '♭') alter--;
  }
  // Si y Do con alteración cruzan de octava: Cb4 es la nota 59 y B#3 la 60.
  const natural = NATURALS[index] as number;
  const octave = Math.round((note.midi - alter - natural) / 12) - 1;
  return { step: octave * 7 + index, alter };
}

function keyAlterations(signature: KeySignature): Map<string, number> {
  const map = new Map<string, number>();
  const order = signature.kind === 'sharps' ? SHARP_ORDER : FLAT_ORDER;
  const alter = signature.kind === 'sharps' ? 1 : -1;
  for (let index = 0; index < signature.count; index++) map.set(order[index] as string, alter);
  return map;
}

function accidentalGlyph(alter: number): string {
  if (alter === 1) return '♯';
  if (alter === -1) return '♭';
  if (alter === 0) return '♮';
  return alter > 0 ? '𝄪' : '𝄫';
}

interface Piece {
  staff: number;
  barIndex: number;
  /** Pulsos de la canción. */
  start: number;
  end: number;
  value: NoteValue;
  dots: 0 | 1;
  notes: ScoreNote[];
  wholeBar: boolean;
  tieNext: boolean;
  /** Figura de tresillo. */
  tuplet: boolean;
  ref: number;
  steps: { step: number; alter: number; note: ScoreNote; accidental: string | null }[];
}

function labelWidth(text: string): number {
  return Math.max(15, text.length * 4.5 + 7);
}

/**
 * Dispone la partitura entera en una sola línea que se desplaza. Si las plicas o los tresillos del
 * primer pentagrama suben hasta el cifrado, se baja todo lo necesario y se vuelve a disponer.
 */
export function layoutScore(input: ScoreInput): ScoreLayout {
  const first = layoutPass(input, 0);
  const tops = first.notes
    .filter((note) => note.staff === 0)
    .flatMap((note) => [
      ...note.heads.map((head) => head.y - PILL_HEIGHT / 2),
      ...(note.stem ? [Math.min(note.stem.y1, note.stem.y2)] : []),
    ]);
  for (const tuplet of first.tuplets) if (tuplet.staff === 0) tops.push(tuplet.y - 10);
  for (const beam of first.beams) if (beam.staff === 0) tops.push(Math.min(beam.y1, beam.y2) - 5);
  const highest = Math.min(Infinity, ...tops);
  const room = first.chordY + 8;
  return highest < room ? layoutPass(input, room - highest) : first;
}

function layoutPass(input: ScoreInput, extraTop: number): ScoreLayout {
  const qpb = quarterPerBeat(input.time);
  const beatQuarters = qpb;
  const signature: KeySignature = input.key ? keySignature(input.key) : { kind: 'none', count: 0 };
  const keyAlter = keyAlterations(signature);

  // 1. Figuras de cada pentagrama, compás a compás, con silencios en los huecos.
  const pieces: Piece[] = [];
  input.staves.forEach((staff, staffIndex) => {
    const events = [...staff.events].sort((a, b) => a.start - b.start);
    let cursor = 0;
    input.bars.forEach((bar, barIndex) => {
      const barEnd = bar.start + bar.beats;
      const barQuarters = bar.beats * qpb;
      const accidentals = new Map<number, number>();
      let at = bar.start;
      const push = (from: number, to: number, notes: ScoreNote[], ref: number) => {
        const split = splitDuration(
          (from - bar.start) * qpb,
          (to - from) * qpb,
          beatQuarters,
          barQuarters,
        );
        const wholeBar =
          notes.length === 0 && Math.abs(from - bar.start) < EPS && Math.abs(to - barEnd) < EPS;
        if (wholeBar) {
          pieces.push({
            staff: staffIndex,
            barIndex,
            start: from,
            end: to,
            value: 1,
            dots: 0,
            notes: [],
            wholeBar: true,
            tieNext: false,
            tuplet: false,
            ref,
            steps: [],
          });
          return;
        }
        const posQ = (from - bar.start) * qpb;
        const lenQ = (to - from) * qpb;
        const triplet = !onGrid(posQ) || !onGrid(lenQ) ? tupletValue(lenQ) : null;
        const parts = triplet
          ? [{ pos: posQ, len: lenQ, value: triplet, dots: 0 as const }]
          : split;
        parts.forEach((part, index) => {
          const steps = notes.map((note) => {
            const { step, alter } = staffStep(note);
            let accidental: string | null = null;
            if (index === 0) {
              const letter = note.name.charAt(0).toUpperCase();
              const current = accidentals.has(step)
                ? (accidentals.get(step) as number)
                : (keyAlter.get(letter) ?? 0);
              if (current !== alter) accidental = accidentalGlyph(alter);
              accidentals.set(step, alter);
            }
            return { step, alter, note, accidental };
          });
          pieces.push({
            staff: staffIndex,
            barIndex,
            start: bar.start + part.pos / qpb,
            end: bar.start + (part.pos + part.len) / qpb,
            value: part.value,
            dots: part.dots,
            notes,
            wholeBar: false,
            tieNext: notes.length > 0 && index < parts.length - 1,
            tuplet: triplet !== null,
            ref,
            steps,
          });
        });
      };
      while (cursor < events.length && (events[cursor]?.start ?? 0) < barEnd - EPS) {
        const event = events[cursor] as (typeof events)[number];
        const from = Math.max(event.start, bar.start, at);
        const to = Math.min(event.start + event.beats, barEnd);
        if (to - from > EPS) {
          if (from - at > EPS) push(at, from, [], -1);
          push(from, to, event.notes, event.ref);
          at = to;
        }
        if (event.start + event.beats > barEnd + EPS) break;
        cursor++;
      }
      if (barEnd - at > EPS) push(at, barEnd, [], -1);
    });
  });

  // 2. Golpes de cada compás: donde empieza una figura, un cifrado o una sílaba.
  const onsetsByBar: number[][] = input.bars.map(() => []);
  const addOnset = (barIndex: number, beat: number) => {
    const list = onsetsByBar[barIndex];
    if (!list) return;
    if (!list.some((known) => Math.abs(known - beat) < EPS)) list.push(beat);
  };
  const barOf = (beat: number) => {
    let found = 0;
    input.bars.forEach((bar, index) => {
      if (beat >= bar.start - EPS) found = index;
    });
    return found;
  };
  input.bars.forEach((bar, index) => addOnset(index, bar.start));
  for (const piece of pieces) addOnset(piece.barIndex, piece.start);
  for (const chord of input.chords) addOnset(barOf(chord.start), chord.start);
  for (const lyric of input.lyrics) addOnset(barOf(lyric.start), lyric.start);
  for (const list of onsetsByBar) list.sort((a, b) => a - b);

  const headWidth = (piece: Piece) =>
    input.labels
      ? Math.max(...piece.steps.map((entry) => labelWidth(input.labelOf(entry.note.name))), 15)
      : HEAD_WIDTH;
  const hasSeconds = (piece: Piece) => {
    const steps = piece.steps.map((entry) => entry.step).sort((a, b) => a - b);
    return steps.some((step, index) => index > 0 && step - (steps[index - 1] as number) === 1);
  };

  // Ancho que necesita lo que empieza en cada golpe, y lo que pide a su izquierda.
  const rightNeed = new Map<string, number>();
  const leftNeed = new Map<string, number>();
  const keyOf = (beat: number) => beat.toFixed(5);
  const need = (map: Map<string, number>, beat: number, value: number) => {
    const key = keyOf(beat);
    map.set(key, Math.max(map.get(key) ?? 0, value));
  };
  for (const piece of pieces) {
    if (piece.wholeBar) continue;
    const width = piece.notes.length === 0 ? 12 : headWidth(piece) * (hasSeconds(piece) ? 2 : 1);
    need(rightNeed, piece.start, width + (piece.dots ? 6 : 0) + 6);
    const accidentalCount = piece.steps.filter((entry) => entry.accidental).length;
    if (accidentalCount > 0) need(leftNeed, piece.start, 9 + Math.min(2, accidentalCount - 1) * 7);
  }
  const chordWidth = (root: string, suffix: string) => root.length * 8.6 + suffix.length * 5.6 + 8;
  const lyricWidth = (text: string) => text.length * 4.4 + 5;

  // 3. Posición horizontal de cada golpe.
  const xOf = new Map<string, number>();
  const bars: LaidBar[] = [];
  let x = 0;
  let lastChordEnd = -Infinity;
  let lastLyricEnd = -Infinity;
  const chordAt = new Map(input.chords.map((chord) => [keyOf(chord.start), chord]));
  const lyricAt = new Map<string, string>();
  for (const lyric of input.lyrics) {
    const key = keyOf(lyric.start);
    lyricAt.set(key, `${lyricAt.get(key) ?? ''}${lyric.text}`);
  }
  input.bars.forEach((bar, barIndex) => {
    const onsets = onsetsByBar[barIndex] as number[];
    const barX = x;
    let cursor = barX + PAD_START + (input.labels ? 5 : 0);
    onsets.forEach((beat, index) => {
      const key = keyOf(beat);
      cursor = Math.max(cursor, cursor + (index === 0 ? (leftNeed.get(key) ?? 0) : 0));
      const chord = chordAt.get(key);
      if (chord) cursor = Math.max(cursor, lastChordEnd);
      const lyric = lyricAt.get(key);
      if (lyric) cursor = Math.max(cursor, lastLyricEnd);
      xOf.set(key, cursor);
      if (chord) lastChordEnd = cursor + chordWidth(chord.root, chord.suffix) + 4;
      if (lyric) lastLyricEnd = cursor + lyricWidth(lyric.trim()) + 3;
      const next = onsets[index + 1] ?? bar.start + bar.beats;
      const nextKey = keyOf(next);
      const span = (next - beat) * qpb * QUARTER;
      const minimum =
        (rightNeed.get(key) ?? 14) + (index + 1 < onsets.length ? (leftNeed.get(nextKey) ?? 0) : 0);
      cursor += Math.max(span, minimum);
    });
    const width = cursor + PAD_END - barX;
    bars.push({
      index: barIndex,
      x: barX,
      width,
      start: bar.start,
      beats: bar.beats,
      section: bar.section,
    });
    x = barX + width;
  });
  const totalWidth = x;

  // 4. Altura: cada pentagrama deja sitio a las líneas adicionales de sus notas.
  const extents = input.staves.map(() => ({ above: 0, below: 0 }));
  for (const piece of pieces) {
    const staff = input.staves[piece.staff];
    if (!staff) continue;
    const { bottom, top } = CLEF_STEPS[staff.clef];
    const extent = extents[piece.staff] as { above: number; below: number };
    for (const entry of piece.steps) {
      extent.above = Math.max(extent.above, (entry.step - top) * STEP + 6);
      extent.below = Math.max(extent.below, (bottom - entry.step) * STEP + 6);
    }
  }
  const sectionY = 11;
  const chordY = 36;
  const hasLyrics = input.lyrics.some((lyric) => lyric.text.trim() !== '');
  const staves: LaidStaff[] = [];
  let top = 52 + extraTop + (extents[0]?.above ?? 0);
  let lyricY = 0;
  input.staves.forEach((staff, index) => {
    staves.push({ id: staff.id, clef: staff.clef, top });
    const below = extents[index]?.below ?? 0;
    if (index === 0) lyricY = top + STAFF_HEIGHT + below + 15;
    const nextAbove = extents[index + 1]?.above ?? 0;
    top += STAFF_HEIGHT + below + (hasLyrics ? 30 : 22) + nextAbove + 8;
  });
  if (input.staves.length === 1 && hasLyrics)
    lyricY = (staves[0]?.top ?? 0) + STAFF_HEIGHT + (extents[0]?.below ?? 0) + 16;
  const lastStaff = staves.at(-1);
  const height =
    (lastStaff ? lastStaff.top + STAFF_HEIGHT + (extents.at(-1)?.below ?? 0) : 60) +
    (input.staves.length === 1 && hasLyrics ? 26 : 14);

  const yOf = (staffIndex: number, step: number) => {
    const staff = input.staves[staffIndex];
    const laid = staves[staffIndex];
    if (!staff || !laid) return 0;
    return laid.top + (CLEF_STEPS[staff.clef].top - step) * STEP;
  };

  // 5. Cabezas, plicas y silencios.
  const notes: LaidNote[] = pieces.map((piece, id) => {
    const staff = input.staves[piece.staff];
    const clef = staff?.clef ?? 'treble';
    const { bottom, top: topStep } = CLEF_STEPS[clef];
    const middle = (bottom + topStep) / 2;
    const bar = bars[piece.barIndex] as LaidBar;
    const pieceX = piece.wholeBar ? bar.x + bar.width / 2 : (xOf.get(keyOf(piece.start)) ?? bar.x);
    const laidTop = staves[piece.staff]?.top ?? 0;
    const sorted = [...piece.steps].sort((a, b) => a.step - b.step);
    const average = sorted.length
      ? sorted.reduce((sum, entry) => sum + entry.step, 0) / sorted.length
      : middle;
    const up = average < middle;
    const width = headWidth(piece);
    const heads: LaidHead[] = [];
    // Segundas: con la plica arriba la de encima se aparta a la derecha; abajo, la de debajo a la izquierda.
    const order = up ? sorted : [...sorted].reverse();
    let previous: { step: number; moved: boolean } | null = null;
    let accColumn = 0;
    let lastAccStep: number | null = null;
    for (const entry of order) {
      const adjacent: boolean =
        previous !== null && Math.abs(entry.step - previous.step) === 1 && !previous.moved;
      const dx = adjacent ? (up ? width : -width) : 0;
      previous = { step: entry.step, moved: adjacent };
      const y = yOf(piece.staff, entry.step);
      const ledgers: number[] = [];
      for (let step = topStep + 2; step <= entry.step; step += 2)
        ledgers.push(yOf(piece.staff, step));
      for (let step = bottom - 2; step >= entry.step; step -= 2)
        ledgers.push(yOf(piece.staff, step));
      let accDx = 0;
      if (entry.accidental) {
        if (lastAccStep !== null && Math.abs(lastAccStep - entry.step) < 6) accColumn++;
        else accColumn = 0;
        lastAccStep = entry.step;
        accDx = -width / 2 - 6 - accColumn * 7 - (dx < 0 ? width : 0);
      }
      const onLine = (entry.step - bottom) % 2 === 0;
      heads.push({
        midi: entry.note.midi,
        step: entry.step,
        y,
        dx,
        label: input.labelOf(entry.note.name),
        width: input.labels ? labelWidth(input.labelOf(entry.note.name)) : HEAD_WIDTH,
        accidental: entry.accidental,
        accDx,
        ledgers,
        tie: piece.tieNext,
        dotY: onLine ? y - STEP : y,
      });
    }
    heads.sort((a, b) => a.step - b.step);
    let stem: LaidNote['stem'] = null;
    if (heads.length > 0 && piece.value >= 2) {
      const low = heads[0] as LaidHead;
      const high = heads.at(-1) as LaidHead;
      const half = width / 2 - 0.6;
      if (up) {
        const tip = Math.min(high.y - STEM, laidTop + STAFF_HEIGHT / 2);
        stem = { x: pieceX + half, y1: low.y, y2: tip };
      } else {
        const tip = Math.max(low.y + STEM, laidTop + STAFF_HEIGHT / 2);
        stem = { x: pieceX - half, y1: high.y, y2: tip };
      }
    }
    return {
      id,
      staff: piece.staff,
      x: pieceX,
      start: piece.start,
      end: piece.end,
      rest: piece.notes.length === 0,
      wholeBar: piece.wholeBar,
      value: piece.value,
      dots: piece.dots,
      heads,
      up,
      stem,
      flags: piece.value === 8 ? 1 : piece.value === 16 ? 2 : 0,
      restY: laidTop + STAFF_HEIGHT / 2,
      ref: piece.ref,
      tuplet: piece.tuplet,
    };
  });

  // 6. Barras de corcheas y semicorcheas dentro de cada pulso.
  const beams: LaidBeam[] = [];
  const unit = beamUnit(beatQuarters) / qpb;
  const groups = new Map<string, LaidNote[]>();
  notes.forEach((note, index) => {
    const piece = pieces[index] as Piece;
    if (note.rest || note.value < 8 || !note.stem) return;
    const bar = input.bars[piece.barIndex];
    if (!bar) return;
    const slot = Math.floor((piece.start - bar.start) / unit + EPS);
    const key = `${piece.staff}:${piece.barIndex}:${slot}`;
    const list = groups.get(key) ?? [];
    // Un silencio en medio corta la barra: solo se unen figuras seguidas.
    const last = list.at(-1);
    if (last && Math.abs(last.end - note.start) > EPS) {
      groups.set(`${key}:${note.id}`, [note]);
      return;
    }
    list.push(note);
    groups.set(key, list);
  });
  for (const group of groups.values()) {
    if (group.length < 2) continue;
    const staffTop = staves[(group[0] as LaidNote).staff]?.top ?? 0;
    const staffClef = input.staves[(group[0] as LaidNote).staff]?.clef ?? 'treble';
    const middleStep = (CLEF_STEPS[staffClef].bottom + CLEF_STEPS[staffClef].top) / 2;
    const allSteps = group.flatMap((note) => note.heads.map((head) => head.step));
    const mean = allSteps.reduce((sum, step) => sum + step, 0) / allSteps.length;
    const up = mean < middleStep;
    const first = group[0] as LaidNote;
    const last = group.at(-1) as LaidNote;
    const stemX = (note: LaidNote) => {
      const half = (note.stem ? Math.abs(note.stem.x - note.x) : HEAD_WIDTH / 2) || HEAD_WIDTH / 2;
      return up ? note.x + half : note.x - half;
    };
    const tipOf = (note: LaidNote) => {
      const ys = note.heads.map((head) => head.y);
      return up ? Math.min(...ys) - STEM : Math.max(...ys) + STEM;
    };
    const x1 = stemX(first);
    const x2 = stemX(last);
    const raw = x2 - x1 > 0 ? (tipOf(last) - tipOf(first)) / (x2 - x1) : 0;
    const slope = Math.max(-0.12, Math.min(0.12, raw));
    let y1 = tipOf(first);
    for (const note of group) {
      const ys = note.heads.map((head) => head.y);
      const along = y1 + slope * (stemX(note) - x1);
      if (up) {
        const limit = Math.min(...ys) - MIN_STEM;
        if (along > limit) y1 -= along - limit;
      } else {
        const limit = Math.max(...ys) + MIN_STEM;
        if (along < limit) y1 += limit - along;
      }
    }
    // Que la barra no quede lejos del pentagrama cuando las notas están muy fuera.
    const center = staffTop + STAFF_HEIGHT / 2;
    if (up && y1 > center) y1 = Math.min(y1, center);
    if (!up && y1 < center) y1 = Math.max(y1, center);
    const yAt = (bx: number) => y1 + slope * (bx - x1);
    for (const note of group) {
      const ys = note.heads.map((head) => head.y);
      const sx = stemX(note);
      note.up = up;
      note.flags = 0;
      note.stem = { x: sx, y1: up ? Math.max(...ys) : Math.min(...ys), y2: yAt(sx) };
    }
    beams.push({ staff: first.staff, x1, y1: yAt(x1), x2, y2: yAt(x2), up });
    // Segunda barra entre semicorcheas seguidas; una sola semicorchea lleva un trozo.
    group.forEach((note, index) => {
      if (note.value < 16) return;
      const offset = up ? 6 : -6;
      const next = group[index + 1];
      const prev = group[index - 1];
      if (next && next.value >= 16) {
        const a = stemX(note);
        const b = stemX(next);
        beams.push({
          staff: note.staff,
          x1: a,
          y1: yAt(a) + offset,
          x2: b,
          y2: yAt(b) + offset,
          up,
        });
      } else if (!prev || prev.value < 16) {
        const a = stemX(note);
        const b = next ? a + 8 : a - 8;
        beams.push({
          staff: note.staff,
          x1: Math.min(a, b),
          y1: yAt(Math.min(a, b)) + offset,
          x2: Math.max(a, b),
          y2: yAt(Math.max(a, b)) + offset,
          up,
        });
      }
    });
  }

  // 7. Ligaduras entre trozos de una misma nota.
  const ties: LaidTie[] = [];
  notes.forEach((note, index) => {
    const piece = pieces[index] as Piece;
    if (!piece.tieNext) return;
    const next = notes[index + 1];
    if (!next) return;
    for (const head of note.heads) {
      const match = next.heads.find((candidate) => candidate.midi === head.midi);
      if (!match) continue;
      ties.push({
        staff: note.staff,
        x1: note.x + head.dx + head.width / 2 + 1,
        x2: next.x + match.dx - match.width / 2 - 1,
        y: head.y + (note.up ? 7 : -7),
        up: !note.up,
      });
    }
  });

  // Tresillos: cada tres figuras seguidas de tresillo llevan su corchete con un 3.
  const tuplets: LaidTuplet[] = [];
  let run: LaidNote[] = [];
  const closeRun = () => {
    for (let index = 0; index + 2 < run.length; index += 3) {
      const chunk = run.slice(index, index + 3);
      const up = (chunk[0] as LaidNote).up;
      const ys = chunk.flatMap((note) => [
        ...note.heads.map((head) => head.y),
        ...(note.stem ? [note.stem.y2] : []),
        ...(note.rest ? [note.restY - 12, note.restY + 12] : []),
      ]);
      const half = HEAD_WIDTH / 2 + 2;
      tuplets.push({
        staff: (chunk[0] as LaidNote).staff,
        x1: (chunk[0] as LaidNote).x - half,
        x2: (chunk.at(-1) as LaidNote).x + half,
        y: up ? Math.min(...ys) - 8 : Math.max(...ys) + 8,
        up,
      });
    }
    run = [];
  };
  notes.forEach((note) => {
    const last = run.at(-1);
    if (
      !note.tuplet ||
      (last && (last.staff !== note.staff || Math.abs(last.end - note.start) > EPS))
    )
      closeRun();
    if (note.tuplet) run.push(note);
  });
  closeRun();

  // 8. Cifrado, letra y línea de tiempo.
  const chords: LaidChord[] = input.chords.map((chord) => ({
    x: xOf.get(keyOf(chord.start)) ?? 0,
    start: chord.start,
    ref: chord.ref,
    root: chord.root,
    suffix: chord.suffix,
    label: chord.label,
  }));
  const lyrics: LaidLyric[] = [...lyricAt.entries()]
    .map(([key, text]) => ({ x: xOf.get(key) ?? 0, start: Number(key), text: text.trim() }))
    .filter((lyric) => lyric.text !== '')
    .sort((a, b) => a.start - b.start);
  const timeline: { beat: number; x: number }[] = [];
  bars.forEach((bar, index) => {
    for (const beat of onsetsByBar[index] as number[]) {
      timeline.push({ beat, x: xOf.get(keyOf(beat)) ?? bar.x });
    }
  });
  const lastBar = bars.at(-1);
  if (lastBar)
    timeline.push({
      beat: lastBar.start + lastBar.beats,
      x: lastBar.x + lastBar.width - PAD_END / 2,
    });

  // 9. Cabecera: clave, armadura y compás (fija a la izquierda).
  const keyAccidentals: KeyAccidental[] = [];
  const clefWidth = 32;
  input.staves.forEach((staff, index) => {
    const steps = signature.kind === 'sharps' ? SHARP_STEPS : FLAT_STEPS;
    const shift = staff.clef === 'bass' ? -14 : 0;
    for (let count = 0; count < signature.count; count++) {
      keyAccidentals.push({
        staff: index,
        y: yOf(index, (steps[count] as number) + shift),
        glyph: signature.kind === 'sharps' ? '♯' : '♭',
        x: clefWidth + 4 + count * 7.5,
      });
    }
  });
  const timeX = clefWidth + 8 + signature.count * 7.5 + 4;

  return {
    width: totalWidth,
    height,
    staves,
    bars,
    notes,
    beams,
    ties,
    tuplets,
    chords,
    lyrics,
    timeline,
    lyricY,
    chordY,
    sectionY,
    header: { width: timeX + 22, keyAccidentals, timeX, time: input.time, signature },
    labels: input.labels,
  };
}

/** Posición horizontal de un pulso de la canción, entre los golpes que lo rodean. */
export function xAtBeat(layout: ScoreLayout, beat: number): number | null {
  const timeline = layout.timeline;
  if (timeline.length === 0) return null;
  const first = timeline[0] as { beat: number; x: number };
  if (beat <= first.beat) return first.x;
  let low = 0;
  let high = timeline.length - 1;
  while (low < high) {
    const mid = (low + high + 1) >> 1;
    if ((timeline[mid] as { beat: number }).beat <= beat) low = mid;
    else high = mid - 1;
  }
  const a = timeline[low] as { beat: number; x: number };
  const b = timeline[low + 1];
  if (!b) return a.x;
  const ratio = (beat - a.beat) / Math.max(EPS, b.beat - a.beat);
  return a.x + (b.x - a.x) * Math.min(1, Math.max(0, ratio));
}

/** Ninguna figura sonando. */
export const NO_NOTES: ReadonlySet<number> = new Set();

/**
 * Figuras que suenan en un pulso: en cada pentagrama, la última que empezó antes y aún no acabó
 * (con las que empiezan a la vez). Los silencios no cuentan.
 */
export function soundingNotes(layout: ScoreLayout, beat: number): Set<number> {
  const ids = new Set<number>();
  layout.staves.forEach((_, staff) => {
    let found: LaidNote | null = null;
    for (const note of layout.notes) {
      if (note.staff !== staff || note.rest) continue;
      if (note.start <= beat + EPS && (!found || note.start >= found.start)) found = note;
    }
    if (!found || beat >= found.end - EPS) return;
    const start = found.start;
    for (const note of layout.notes)
      if (note.staff === staff && !note.rest && Math.abs(note.start - start) < EPS)
        ids.add(note.id);
  });
  return ids;
}
