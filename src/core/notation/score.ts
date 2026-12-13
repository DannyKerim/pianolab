import { realizeFigure } from '../song/figures';
import type { ChordEvent, Song, TimeSignature } from '../song/types';
import { chordSymbol } from '../theory/chords';
import { keySignature, spellInKey, type Key } from '../theory/keys';
import { sharpName } from '../theory/notes';
import type { Chord, Notation } from '../theory/types';
import type {
  Clef,
  ScoreBar,
  ScoreChord,
  ScoreEvent,
  ScoreInput,
  ScoreLyric,
  ScoreNote,
  ScoreStaff,
} from './types';

const FLAT_NAMES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'] as const;

/**
 * Nombre con el que se escribe una nota: el que tiene en el acorde (Mib en Do menor), el de la
 * escala de la tonalidad o, si no pertenece a ninguno, con sostenidos o bemoles según la armadura.
 */
export function spellMidi(midi: number, chord: Chord | null, key: Key | null): string {
  const pc = ((midi % 12) + 12) % 12;
  const inChord = chord?.notes.find((note) => note.pitchClass === pc)?.name;
  if (inChord) return inChord;
  if (chord?.bass && chord.bass.pitchClass === pc) return chord.bass.name;
  if (key) {
    const inKey = spellInKey(key, pc);
    if (inKey && !/^(Cb|Fb|E#|B#)$/.test(inKey)) return inKey;
    if (keySignature(key).kind === 'flats') return FLAT_NAMES[pc] as string;
  }
  return sharpName(pc);
}

/** El cifrado partido en raíz y resto ("La" y "maj7"), como lo escribe una partitura de acordes. */
export function splitSymbol(symbol: string): { root: string; suffix: string } {
  const match = /^(Do|Re|Mi|Fa|Sol|La|Si|[A-G])([#b♯♭]?)(.*)$/.exec(symbol);
  if (!match) return { root: symbol, suffix: '' };
  return { root: `${match[1]}${match[2]}`, suffix: match[3] ?? '' };
}

function chordLabel(chord: Chord, notation: Notation): Omit<ScoreChord, 'start' | 'ref'> {
  const symbol = chordSymbol(chord, notation);
  return { ...splitSymbol(symbol), label: symbol };
}

/** La clave que conviene a unas notas: fa si casi todas están por debajo del Do central. */
function clefFor(midis: readonly number[]): Clef {
  if (midis.length === 0) return 'treble';
  const sorted = [...midis].sort((a, b) => a - b);
  const median = sorted[Math.floor(sorted.length / 2)] as number;
  return median < 60 ? 'bass' : 'treble';
}

function notesOf(midis: readonly number[], chord: Chord | null, key: Key | null): ScoreNote[] {
  return [...new Set(midis)]
    .sort((a, b) => a - b)
    .map((midi) => ({ midi, name: spellMidi(midi, chord, key) }));
}

/** Golpes de una mano a partir de sus acordes, su disposición y su figura. */
function handStaffEvents(
  events: readonly ChordEvent[],
  midis: readonly (readonly number[] | null)[],
  time: TimeSignature,
  key: Key | null,
): ScoreEvent[] {
  const out: ScoreEvent[] = [];
  events.forEach((event, ref) => {
    if (event.figure?.kind === 'notes') {
      out.push({
        start: event.startBeat,
        beats: event.beats,
        notes: event.figure.notes.map((note) => ({ midi: note.midi, name: note.name })),
        ref,
      });
      return;
    }
    const voicing = midis[ref];
    if (!event.chord || !voicing || voicing.length === 0) return;
    const bassPc = event.chord.bass?.pitchClass ?? event.chord.rootPitchClass;
    for (const step of realizeFigure(event.figure, voicing, event.beats, time, bassPc)) {
      out.push({
        start: event.startBeat + step.offset,
        beats: step.beats,
        notes: notesOf(step.midis, event.chord, key),
        ref,
      });
    }
  });
  return out;
}

export interface SongScoreOptions {
  song: Song;
  /** Tonalidad para la armadura y la ortografía (la indicada o la detectada). */
  key: Key | null;
  notation: Notation;
  labels: boolean;
  labelOf: (name: string) => string;
  /** Con dos manos: los acordes de cada una y su disposición en su octava. */
  hands: {
    right: { events: readonly ChordEvent[]; midis: readonly (readonly number[] | null)[] };
    left: { events: readonly ChordEvent[]; midis: readonly (readonly number[] | null)[] };
  } | null;
  /** A una mano: la disposición de cada acorde de la canción. */
  midis: readonly (readonly number[] | null)[];
}

/** La canción como partitura: dos pentagramas a dos manos, uno a una mano. */
export function songScore(options: SongScoreOptions): ScoreInput {
  const { song, key, notation } = options;
  const bars: ScoreBar[] = song.bars.map((bar, index) => {
    const first = index === 0 || song.bars[index - 1]?.section !== bar.section;
    return {
      start: bar.startBeat,
      beats: bar.beats,
      section: first ? (song.sections[bar.section]?.name ?? null) : null,
    };
  });
  let staves: ScoreStaff[];
  if (options.hands) {
    staves = [
      {
        id: 'right',
        clef: 'treble',
        events: handStaffEvents(
          options.hands.right.events,
          options.hands.right.midis,
          song.time,
          key,
        ),
      },
      {
        id: 'left',
        clef: 'bass',
        events: handStaffEvents(
          options.hands.left.events,
          options.hands.left.midis,
          song.time,
          key,
        ),
      },
    ];
  } else {
    const events = handStaffEvents(song.events, options.midis, song.time, key);
    staves = [
      {
        id: 'single',
        clef: clefFor(events.flatMap((event) => event.notes.map((note) => note.midi))),
        events,
      },
    ];
  }
  const chords: ScoreChord[] = [];
  song.events.forEach((event, ref) => {
    if (!event.chord) return;
    chords.push({ start: event.startBeat, ref, ...chordLabel(event.chord, notation) });
  });
  const lyrics: ScoreLyric[] = [];
  for (const line of song.lines) {
    line.parts.forEach((part, index) => {
      const event = song.events[part.event];
      if (!event) return;
      let text = index === 0 && line.lead ? `${line.lead}${part.text}` : part.text;
      // Una palabra partida entre dos acordes lleva guion, como las sílabas de una partitura.
      const next = line.parts[index + 1]?.text ?? '';
      if (/\p{L}$/u.test(text) && /^\p{L}/u.test(next)) text = `${text}-`;
      if (text.trim() !== '') lyrics.push({ start: event.startBeat, text });
    });
  }
  return {
    time: song.time,
    key,
    bars,
    staves,
    chords,
    lyrics,
    labels: options.labels,
    labelOf: options.labelOf,
  };
}

export interface ProgressionStep {
  chord: Chord;
  beats: number;
  /** Disposición a una mano. */
  midis: readonly number[];
  /** Con dos manos, la de cada una. */
  right?: readonly number[];
  left?: readonly number[];
}

export interface ProgressionScoreOptions {
  steps: readonly ProgressionStep[];
  beatsPerBar: number;
  key: Key | null;
  notation: Notation;
  labels: boolean;
  labelOf: (name: string) => string;
  /** Golpes de cada mano por acorde, o null a una mano. */
  hits: { right: number; left: number } | null;
}

/** Una progresión del Laboratorio como partitura, con los golpes que pide cada mano. */
export function progressionScore(options: ProgressionScoreOptions): ScoreInput {
  const { steps, beatsPerBar, key, notation } = options;
  const time: TimeSignature = { numerator: beatsPerBar, denominator: 4 };
  const total = steps.reduce((sum, step) => sum + step.beats, 0);
  const bars: ScoreBar[] = [];
  for (let start = 0; start < total - 1e-6; start += beatsPerBar) {
    bars.push({ start, beats: Math.min(beatsPerBar, total - start), section: null });
  }
  const handEvents = (
    pick: (step: ProgressionStep) => readonly number[] | undefined,
    count: number,
  ) => {
    const events: ScoreEvent[] = [];
    let start = 0;
    steps.forEach((step, ref) => {
      const midis = pick(step) ?? [];
      const hits = Math.max(1, count);
      const each = step.beats / hits;
      for (let hit = 0; hit < hits; hit++) {
        events.push({
          start: start + hit * each,
          beats: each,
          notes: notesOf(midis, step.chord, key),
          ref,
        });
      }
      start += step.beats;
    });
    return events;
  };
  let staves: ScoreStaff[];
  if (options.hits) {
    staves = [
      { id: 'right', clef: 'treble', events: handEvents((step) => step.right, options.hits.right) },
      { id: 'left', clef: 'bass', events: handEvents((step) => step.left, options.hits.left) },
    ];
  } else {
    const events = handEvents((step) => step.midis, 1);
    staves = [
      {
        id: 'single',
        clef: clefFor(events.flatMap((event) => event.notes.map((note) => note.midi))),
        events,
      },
    ];
  }
  const chords: ScoreChord[] = [];
  let start = 0;
  steps.forEach((step, ref) => {
    chords.push({ start, ref, ...chordLabel(step.chord, notation) });
    start += step.beats;
  });
  return {
    time,
    key,
    bars,
    staves,
    chords,
    lyrics: [],
    labels: options.labels,
    labelOf: options.labelOf,
  };
}
