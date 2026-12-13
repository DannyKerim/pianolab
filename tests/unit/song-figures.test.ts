import { describe, expect, it } from 'vitest';
import {
  parseFigureSuffix,
  parseNoteName,
  parseNotesToken,
  parseSong,
  quarterPerBeat,
  realizeFigure,
  transposeSong,
  transposeSource,
} from '../../src/core/song';
import { EXAMPLE_SONGS } from '../../src/content/example-songs';
import { NoteAccumulator, figureSpans, withoutMelody } from '../../src/core/practice';

const FOUR = { numerator: 4, denominator: 4 };
const SIX_EIGHT = { numerator: 6, denominator: 8 };

describe('figuras: lectura', () => {
  it('lee los patrones con su valor por defecto y con valor escrito', () => {
    expect(parseFigureSuffix('arp')).toEqual({ kind: 'pattern', pattern: 'arpUp', subdivision: 8 });
    expect(parseFigureSuffix('arpd16')).toEqual({
      kind: 'pattern',
      pattern: 'arpDown',
      subdivision: 16,
    });
    expect(parseFigureSuffix('bajo')).toMatchObject({ pattern: 'bassChord', subdivision: 4 });
    expect(parseFigureSuffix('alb')).toMatchObject({ pattern: 'alberti' });
    expect(parseFigureSuffix('rep4')).toMatchObject({ pattern: 'repeat', subdivision: 4 });
    expect(parseFigureSuffix('vals')).toBeNull();
    expect(parseFigureSuffix('arp32')).toBeNull();
  });

  it('lee notas sueltas en latina y americana con su octava', () => {
    expect(parseNoteName('mi5')).toEqual({ name: 'E', midi: 76 });
    expect(parseNoteName('sib3')).toEqual({ name: 'Bb', midi: 58 });
    expect(parseNoteName('f#4')).toEqual({ name: 'F#', midi: 66 });
    expect(parseNoteName('cb4')).toEqual({ name: 'Cb', midi: 59 });
    expect(parseNoteName('Mi5')).toBeNull();
    expect(parseNoteName('mi')).toBeNull();
    expect(parseNotesToken('sol4+do4+mi4')?.map((note) => note.midi)).toEqual([60, 64, 67]);
    expect(parseNotesToken('do4+')).toBeNull();
  });

  it('las partes por mano aceptan figuras, notas sueltas y avisan de lo desconocido', () => {
    const { song, errors } = parseSong(
      '| C | Am |\n{start_of_right}\n| mi5 . . sol#4 | Am@arp16 |\n{end_of_right}\n{start_of_left}\n| C@alb | Am@zig |\n{end_of_left}\n',
    );
    const right = song.hands?.right ?? [];
    expect(right.map((event) => [event.symbol, event.beats])).toEqual([
      ['mi5', 3],
      ['sol#4', 1],
      ['Am', 4],
    ]);
    expect(right[0]?.figure).toEqual({ kind: 'notes', notes: [{ name: 'E', midi: 76 }] });
    expect(right[0]?.chord?.notes.map((note) => note.pitchClass)).toEqual([4]);
    expect(right[2]?.figure).toMatchObject({ pattern: 'arpUp', subdivision: 16 });
    expect(song.hands?.left[0]?.figure).toMatchObject({ pattern: 'alberti' });
    expect(song.hands?.left[1]?.figure).toBeUndefined();
    expect(errors.some((error) => error.message.includes('Figura desconocida «zig»'))).toBe(true);
    // Los acordes de la canción no llevan figuras.
    expect(song.events.every((event) => event.figure === undefined)).toBe(true);
  });

  it('% repite el compás anterior de la mano con sus figuras', () => {
    const { song } = parseSong('| C | C |\n{start_of_left}\n| C@arp |\n| % |\n{end_of_left}\n');
    expect(song.hands?.left.map((event) => event.figure?.kind)).toEqual(['pattern', 'pattern']);
  });

  it('todas las canciones de ejemplo se leen sin avisos', () => {
    for (const example of EXAMPLE_SONGS) {
      expect(parseSong(example.source).errors, example.id).toEqual([]);
    }
  });
});

describe('figuras: colocación', () => {
  const C = [48, 52, 55];

  it('sin figura es un golpe con todo el acorde', () => {
    expect(realizeFigure(undefined, C, 4, FOUR)).toEqual([{ offset: 0, beats: 4, midis: C }]);
  });

  it('el arpegio recorre la disposición en el valor pedido', () => {
    const up = realizeFigure({ kind: 'pattern', pattern: 'arpUp', subdivision: 8 }, C, 2, FOUR);
    expect(up.map((step) => step.midis[0])).toEqual([48, 52, 55, 48]);
    expect(up.map((step) => step.beats)).toEqual([0.5, 0.5, 0.5, 0.5]);
    const down = realizeFigure({ kind: 'pattern', pattern: 'arpDown', subdivision: 4 }, C, 4, FOUR);
    expect(down.map((step) => step.midis[0])).toEqual([55, 52, 48, 55]);
    const both = realizeFigure(
      { kind: 'pattern', pattern: 'arpUpDown', subdivision: 8 },
      C,
      4,
      FOUR,
    );
    expect(both.map((step) => step.midis[0])).toEqual([48, 52, 55, 52, 48, 52, 55, 52]);
  });

  it('Alberti va de grave a aguda, media y aguda', () => {
    const steps = realizeFigure(
      { kind: 'pattern', pattern: 'alberti', subdivision: 8 },
      C,
      2,
      FOUR,
    );
    expect(steps.map((step) => step.midis[0])).toEqual([48, 55, 52, 55]);
  });

  it('bajo y acorde pone la raíz abajo aunque el acorde esté invertido', () => {
    const steps = realizeFigure(
      { kind: 'pattern', pattern: 'bassChord', subdivision: 4 },
      [52, 55, 60],
      3,
      { numerator: 3, denominator: 4 },
      0,
    );
    expect(steps.map((step) => step.midis)).toEqual([[48], [52, 55, 60], [52, 55, 60]]);
  });

  it('en 6/8 la corchea es un tercio de pulso y el último paso se alarga hasta el final', () => {
    expect(quarterPerBeat(SIX_EIGHT)).toBe(1.5);
    expect(quarterPerBeat({ numerator: 3, denominator: 8 })).toBe(0.5);
    const steps = realizeFigure(
      { kind: 'pattern', pattern: 'arpUp', subdivision: 8 },
      C,
      2,
      SIX_EIGHT,
    );
    expect(steps).toHaveLength(6);
    expect(steps[1]?.offset).toBeCloseTo(1 / 3);
    const long = realizeFigure(
      { kind: 'pattern', pattern: 'repeat', subdivision: 4 },
      C,
      1.5,
      FOUR,
    );
    expect(long.map((step) => step.beats)).toEqual([1.5]);
  });

  it('las notas sueltas suenan tal como se escribieron', () => {
    const steps = realizeFigure(
      { kind: 'notes', notes: [{ name: 'E', midi: 76 }] },
      [60, 64, 67],
      3,
      FOUR,
    );
    expect(steps).toEqual([{ offset: 0, beats: 3, midis: [76] }]);
  });
});

describe('figuras: transposición', () => {
  const SOURCE =
    '{key: C}\n| C | Am |\n{start_of_right}\n| mi5 . . sol#4 | Am@arp16 |\n{end_of_right}\n{start_of_left}\n| c4+e4 | Am@bajo |\n{end_of_left}\n';

  it('el texto transporta notas sueltas y acordes con figura sin tocar la figura', () => {
    const moved = transposeSource(SOURCE, 2);
    expect(moved).toContain('| fa#5 . . la#4 | Bm@arp16 |');
    expect(moved).toContain('| d4+f#4 | Bm@bajo |');
    // Las notas se mueven al intervalo más corto: diez semitonos arriba son dos abajo.
    expect(transposeSource(SOURCE, 10)).toContain('| re5 . . solb4 |');
  });

  it('la canción transportada mueve las notas escritas y su acorde de validación', () => {
    const song = parseSong(SOURCE).song;
    const moved = transposeSong(song, 2);
    const first = moved.hands?.right[0];
    expect(first?.symbol).toBe('fa#5');
    expect(first?.figure).toEqual({ kind: 'notes', notes: [{ name: 'F#', midi: 78 }] });
    expect(first?.chord?.rootPitchClass).toBe(6);
    expect(moved.hands?.right[2]?.figure).toMatchObject({ pattern: 'arpUp' });
    expect(moved.hands?.right[2]?.symbol).toBe('Bm');
  });
});

describe('figuras: práctica', () => {
  it('acumula las notas de un arpegio y recuerda su primer ataque', () => {
    const accumulator = new NoteAccumulator();
    accumulator.add([60], 10, true);
    expect(accumulator.notes()).toEqual([]);
    accumulator.reset(true, [48]);
    accumulator.add([64], 120, true);
    accumulator.add([], 150, false);
    accumulator.add([67], 300, true);
    expect(accumulator.notes()).toEqual([48, 64, 67]);
    expect(accumulator.anchor).toBe(120);
    accumulator.reset(false);
    expect(accumulator.active).toBe(false);
    expect(accumulator.notes()).toEqual([]);
  });

  it('marca los acordes con figura y deja pasar la melodía escrita que no es del acorde', () => {
    const { song } = parseSong(
      '| C | G |\n{start_of_right}\n| C | mi5 . re5 . |\n{end_of_right}\n{start_of_left}\n| C@arp | G |\n{end_of_left}\n',
    );
    const hands = { right: song.hands?.right ?? [], left: song.hands?.left ?? [] };
    const spans = figureSpans(song.events, hands);
    expect([...spans.keys()].sort()).toEqual([0, 1]);
    expect([...(spans.get(1) ?? [])].sort()).toEqual([2, 4]);
    const g = { chord: song.events[1]?.chord as NonNullable<(typeof song.events)[1]['chord']> };
    expect(withoutMelody(g, [55, 59, 62, 76], spans.get(1))).toEqual([55, 59, 62]);
    expect(withoutMelody(g, [55, 59, 62, 76], undefined)).toEqual([55, 59, 62, 76]);
  });
});
