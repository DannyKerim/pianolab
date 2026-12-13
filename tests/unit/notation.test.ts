import { describe, expect, it } from 'vitest';
import {
  layoutScore,
  progressionScore,
  songScore,
  spellMidi,
  splitDuration,
  splitSymbol,
  staffStep,
  tupletValue,
  xAtBeat,
  type ScoreInput,
} from '../../src/core/notation';
import { parseSong } from '../../src/core/song';
import { buildChordFromName, buildKey, formatNote } from '../../src/core/theory';

const pieces = (pos: number, len: number, beat = 1, bar = 4) =>
  splitDuration(pos, len, beat, bar).map((piece) => `${piece.value}${piece.dots ? '.' : ''}`);

const latin = (name: string) => formatNote(name, 'latina').toLowerCase();

function input(overrides: Partial<ScoreInput>): ScoreInput {
  return {
    time: { numerator: 4, denominator: 4 },
    key: null,
    bars: [{ start: 0, beats: 4, section: null }],
    staves: [],
    chords: [],
    lyrics: [],
    labels: true,
    labelOf: latin,
    ...overrides,
  };
}

describe('notación: duraciones', () => {
  it('escribe cada duración con la figura mayor que cabe en su sitio', () => {
    expect(pieces(0, 4)).toEqual(['1']);
    expect(pieces(0, 3)).toEqual(['2.']);
    expect(pieces(0, 1.5)).toEqual(['4.']);
    expect(pieces(0, 0.75)).toEqual(['8.']);
    expect(pieces(0, 0.25)).toEqual(['16']);
  });

  it('liga lo que no cabe en una figura y no cruza el pulso con las cortas', () => {
    expect(pieces(0, 2.5)).toEqual(['2', '8']);
    expect(pieces(1.5, 1.5)).toEqual(['8', '4']);
    expect(pieces(0.5, 3.5)).toEqual(['8', '2', '4']);
    // En 6/8 una negra puede empezar el pulso de negra con puntillo.
    expect(pieces(1.5, 1, 1.5, 3)).toEqual(['4']);
    expect(pieces(0, 3, 1.5, 3)).toEqual(['2.']);
  });

  it('reconoce los tresillos simples', () => {
    expect(tupletValue(4 / 3)).toBe(2);
    expect(tupletValue(2 / 3)).toBe(4);
    expect(tupletValue(1 / 3)).toBe(8);
    expect(tupletValue(0.8)).toBeNull();
  });
});

describe('notación: ortografía y posición', () => {
  it('cada nota va en su línea según su nombre, también con alteraciones que cruzan octava', () => {
    expect(staffStep({ midi: 60, name: 'C' }).step).toBe(28);
    expect(staffStep({ midi: 59, name: 'Cb' })).toEqual({ step: 28, alter: -1 });
    expect(staffStep({ midi: 60, name: 'B#' })).toEqual({ step: 27, alter: 1 });
    expect(staffStep({ midi: 43, name: 'G' }).step).toBe(18);
  });

  it('nombra las notas como el acorde, la escala o la armadura', () => {
    const cm = buildChordFromName('C', 'minor');
    expect(spellMidi(63, cm, null)).toBe('Eb');
    expect(spellMidi(66, null, buildKey(7, 'major'))).toBe('F#');
    expect(spellMidi(70, null, buildKey(5, 'major'))).toBe('Bb');
    expect(spellMidi(61, null, buildKey(5, 'major'))).toBe('Db');
    expect(spellMidi(61, null, null)).toBe('C#');
  });

  it('parte el cifrado en raíz y resto', () => {
    expect(splitSymbol('Lamaj7')).toEqual({ root: 'La', suffix: 'maj7' });
    expect(splitSymbol('F#m7')).toEqual({ root: 'F#', suffix: 'm7' });
    expect(splitSymbol('Sol')).toEqual({ root: 'Sol', suffix: '' });
  });
});

describe('notación: disposición', () => {
  it('rellena los huecos con silencios y el compás vacío con uno de compás entero', () => {
    const layout = layoutScore(
      input({
        bars: [
          { start: 0, beats: 4, section: 'Intro' },
          { start: 4, beats: 4, section: null },
        ],
        staves: [
          {
            id: 'single',
            clef: 'treble',
            events: [{ start: 1, beats: 2, notes: [{ midi: 67, name: 'G' }], ref: 0 }],
          },
        ],
      }),
    );
    const kinds = layout.notes.map((note) =>
      note.rest ? `r${note.value}${note.wholeBar ? 'w' : ''}` : `n${note.value}`,
    );
    expect(kinds).toEqual(['r4', 'n2', 'r4', 'r1w']);
    expect(layout.bars[0]?.section).toBe('Intro');
    expect(layout.notes[1]?.heads[0]?.label).toBe('sol');
  });

  it('pone alteraciones según la armadura y las recuerda dentro del compás', () => {
    const notes = [
      { midi: 65, name: 'F' },
      { midi: 66, name: 'F#' },
      { midi: 66, name: 'F#' },
      { midi: 72, name: 'C' },
    ];
    const layout = layoutScore(
      input({
        key: buildKey(7, 'major'),
        staves: [
          {
            id: 'single',
            clef: 'treble',
            events: notes.map((note, index) => ({
              start: index,
              beats: 1,
              notes: [note],
              ref: index,
            })),
          },
        ],
      }),
    );
    expect(layout.notes.map((note) => note.heads[0]?.accidental ?? null)).toEqual([
      '♮',
      '♯',
      null,
      null,
    ]);
    expect(layout.header.keyAccidentals).toHaveLength(1);
  });

  it('une con barra las corcheas de un pulso, liga lo partido y marca los tresillos', () => {
    const eighths = Array.from({ length: 4 }, (_, index) => ({
      start: index * 0.5,
      beats: 0.5,
      notes: [{ midi: 64 + index, name: ['E', 'F', 'F#', 'G'][index] as string }],
      ref: 0,
    }));
    const layout = layoutScore(
      input({
        staves: [
          {
            id: 'right',
            clef: 'treble',
            events: [...eighths, { start: 2, beats: 2, notes: [{ midi: 72, name: 'C' }], ref: 1 }],
          },
          {
            id: 'left',
            clef: 'bass',
            events: [0, 1, 2].map((index) => ({
              start: (index * 4) / 3,
              beats: 4 / 3,
              notes: [{ midi: 48, name: 'C' }],
              ref: 0,
            })),
          },
        ],
      }),
    );
    expect(layout.beams.filter((beam) => beam.staff === 0)).toHaveLength(2);
    expect(
      layout.notes
        .filter((note) => note.staff === 0 && note.value === 8)
        .every((note) => note.flags === 0),
    ).toBe(true);
    expect(layout.tuplets).toHaveLength(1);
    expect(layout.notes.filter((note) => note.staff === 1).map((note) => note.value)).toEqual([
      2, 2, 2,
    ]);

    const tied = layoutScore(
      input({
        staves: [
          {
            id: 'single',
            clef: 'treble',
            events: [{ start: 0, beats: 2.5, notes: [{ midi: 67, name: 'G' }], ref: 0 }],
          },
        ],
      }),
    );
    expect(tied.ties).toHaveLength(1);
  });

  it('la barra avanza con el pulso sin volver atrás', () => {
    const song = parseSong('[C]uno [G]dos [Am]tres [F]cuatro').song;
    const layout = layoutScore(
      songScore({
        song,
        key: buildKey(0, 'major'),
        notation: 'latina',
        labels: true,
        labelOf: latin,
        hands: null,
        midis: song.events.map(
          (event) => event.chord?.notes.map((note) => 60 + note.pitchClass) ?? null,
        ),
      }),
    );
    let previous = -Infinity;
    for (let beat = 0; beat <= song.totalBeats; beat += 0.25) {
      const x = xAtBeat(layout, beat) as number;
      expect(x).toBeGreaterThanOrEqual(previous);
      previous = x;
    }
    expect(layout.chords.map((chord) => chord.root)).toEqual(['Do', 'Sol', 'La', 'Fa']);
    expect(layout.staves).toHaveLength(1);
  });
});

describe('notación: partitura de una canción', () => {
  it('a dos manos hay dos pentagramas, con las figuras de cada mano y la letra con guiones', () => {
    const song = parseSong(
      '{key: C}\n[C]Ca[G]mino\n{start_of_right}\n| mi5 . . re5 | G |\n{end_of_right}\n{start_of_left}\n| C@arp | G |\n{end_of_left}\n',
    ).song;
    const voice = (base: number) => (events: typeof song.events) =>
      events.map((event) => event.chord?.notes.map((note) => base + note.pitchClass) ?? null);
    const score = songScore({
      song,
      key: buildKey(0, 'major'),
      notation: 'latina',
      labels: true,
      labelOf: latin,
      hands: {
        right: { events: song.hands?.right ?? [], midis: voice(60)(song.hands?.right ?? []) },
        left: { events: song.hands?.left ?? [], midis: voice(48)(song.hands?.left ?? []) },
      },
      midis: [],
    });
    expect(score.staves.map((staff) => staff.clef)).toEqual(['treble', 'bass']);
    expect(score.staves[0]?.events.map((event) => event.notes.map((note) => note.midi))).toEqual([
      [76],
      [74],
      [62, 67, 71],
    ]);
    // Do arpegiado en corcheas: ocho golpes de una nota.
    expect(score.staves[1]?.events.slice(0, 8).map((event) => event.notes.length)).toEqual(
      Array(8).fill(1),
    );
    expect(score.lyrics.map((lyric) => lyric.text)).toEqual(['Ca-', 'mino']);
  });

  it('una progresión a dos manos reparte los golpes de cada mano', () => {
    const chord = buildChordFromName('C', 'major');
    const score = progressionScore({
      steps: [{ chord, beats: 4, midis: [60, 64, 67], right: [60, 64, 67], left: [48, 52, 55] }],
      beatsPerBar: 4,
      key: buildKey(0, 'major'),
      notation: 'americana',
      labels: false,
      labelOf: (name) => name,
      hits: { right: 2, left: 1 },
    });
    expect(score.staves[0]?.events.map((event) => event.beats)).toEqual([2, 2]);
    expect(score.staves[1]?.events.map((event) => event.beats)).toEqual([4]);
    expect(score.chords).toEqual([{ start: 0, ref: 0, root: 'C', suffix: '', label: 'C' }]);
  });
});
