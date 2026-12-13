import { describe, expect, it } from 'vitest';
import {
  analyzeSong,
  parseKeyText,
  parseSong,
  resolveKey,
  transposeSong,
  transposeSource,
  transposeSymbol,
} from '../../src/core/song';
import { keyName } from '../../src/core/theory';
import { loadCorpus } from '../helpers/song-corpus';

function symbols(text: string): string[] {
  return parseSong(text).song.events.map((event) => event.symbol);
}

describe('transposeSymbol', () => {
  it('conserva la calidad y el estilo de escritura', () => {
    expect(transposeSymbol('Cmaj7', 2)).toBe('Dmaj7');
    expect(transposeSymbol('Am7', 3)).toBe('Cm7');
    expect(transposeSymbol('G7sus4', 5)).toBe('C7sus4');
    expect(transposeSymbol('C6/9', 2)).toBe('D6/9');
    expect(transposeSymbol('Dm', 12)).toBe('Dm');
    expect(transposeSymbol('(G7)', 2)).toBe('(A7)');
    expect(transposeSymbol('Lam', 2)).toBe('Sim');
    expect(transposeSymbol('Do', 1)).toBe('Reb');
    expect(transposeSymbol('N.C.', 5)).toBe('N.C.');
    expect(transposeSymbol('Xyz', 5)).toBe('Xyz');
  });

  it('transporta también el bajo', () => {
    expect(transposeSymbol('C/E', 2)).toBe('D/F#'.replace('F#', 'Gb'));
    expect(transposeSymbol('D/F#', 3)).toBe('F/A');
    expect(transposeSymbol('Sol/Si', 2)).toBe('La/Dob'.replace('Dob', 'Reb'));
  });

  it('escribe la ortografía de la tonalidad de destino', () => {
    const flats = parseKeyText('Eb');
    const sharps = parseKeyText('E');
    expect(transposeSymbol('F#', 3, flats)).toBe('A');
    expect(transposeSymbol('G', 3, flats)).toBe('Bb');
    expect(transposeSymbol('D', 4, sharps)).toBe('F#');
    expect(transposeSymbol('Bb', 7, sharps)).toBe('F');
    expect(transposeSymbol('G', 6, sharps)).toBe('Db'.replace('Db', 'C#'));
    expect(transposeSymbol('C', 1, parseKeyText('F#'))).toBe('C#');
  });
});

describe('transposeSong', () => {
  it('con 0 o 12 semitonos devuelve la misma canción', () => {
    const { song } = parseSong('{key: C}\n| C | G |');
    expect(transposeSong(song, 0)).toBe(song);
    expect(transposeSong(song, 12)).toBe(song);
  });

  it('cambia acordes, símbolos y tonalidad, y deja el resto', () => {
    const { song } = parseSong('{key: C}\n{tempo: 90}\n| C Am | F G7 | N.C. |');
    const moved = transposeSong(song, 2);
    expect(moved.events.map((event) => event.symbol)).toEqual(['D', 'Bm', 'G', 'A7', 'N.C.']);
    expect(moved.key && keyName(moved.key, 'americana')).toBe('D mayor');
    expect(moved.tempo).toBe(90);
    expect(moved.bars).toBe(song.bars);
    expect(moved.events[4]?.chord).toBeNull();
    expect(moved.events.map((event) => event.chord?.rootPitchClass)).toEqual([
      2,
      11,
      7,
      9,
      undefined,
    ]);
  });

  it('sin tonalidad indicada usa la detectada para escribir bien los bemoles', () => {
    const { song } = parseSong('| C | F | G7 | C |');
    expect(transposeSong(song, 3).events.map((event) => event.symbol)).toEqual([
      'Eb',
      'Ab',
      'Bb7',
      'Eb',
    ]);
    expect(transposeSong(song, 2).events.map((event) => event.symbol)).toEqual([
      'D',
      'G',
      'A7',
      'D',
    ]);
  });

  it('acepta semitonos negativos', () => {
    const { song } = parseSong('{key: D}\n| D | A |');
    expect(transposeSong(song, -2).events.map((event) => event.symbol)).toEqual(['C', 'G']);
  });

  it('mantiene los grados, los números romanos y las funciones en las 12 tonalidades', () => {
    for (const { expected, text } of loadCorpus()) {
      const { song } = parseSong(text);
      const base = resolveKey(song);
      const reference = analyzeSong(song, base?.key as NonNullable<typeof base>['key']);
      for (let shift = 1; shift < 12; shift++) {
        const moved = transposeSong(song, shift);
        const key = resolveKey(moved);
        const analysis = analyzeSong(moved, key?.key as NonNullable<typeof key>['key']);
        expect(
          analysis.map((entry) => [entry?.numeral, entry?.tone, entry?.degree]),
          `${expected.file} +${shift}`,
        ).toEqual(reference.map((entry) => [entry?.numeral, entry?.tone, entry?.degree]));
      }
    }
  });
});

describe('transposeSource', () => {
  const chordPro = `{title: Prueba}
{key: C}
{tempo: 80}

{start_of_verse}
[C]Esta es la [Am]letra [F/A]de
[G7]una canción
{end_of_verse}

| C | Am F | G7 |`;

  it('reescribe los acordes entre corchetes, las rejillas y la tonalidad', () => {
    const out = transposeSource(chordPro, 2);
    expect(out).toContain('{key: D}');
    expect(out).toContain('[D]Esta es la [Bm]letra [G/B]de');
    expect(out).toContain('[A7]una canción');
    expect(out).toContain('| D | Bm G | A7 |');
    expect(out).toContain('{title: Prueba}');
    expect(out).toContain('{tempo: 80}');
  });

  it('el texto transportado se lee igual que la canción transportada', () => {
    for (const { expected, text } of loadCorpus()) {
      for (const shift of [-5, -2, 1, 3, 7, 11]) {
        const viaText = parseSong(transposeSource(text, shift));
        const viaSong = transposeSong(parseSong(text).song, shift);
        expect(viaText.errors, `${expected.file} ${shift}`).toEqual([]);
        expect(
          viaText.song.events.map((event) => event.symbol),
          `${expected.file} ${shift}`,
        ).toEqual(viaSong.events.map((event) => event.symbol));
        expect(viaText.song.bars.length).toBe(viaSong.bars.length);
        expect(viaText.song.sections.map((section) => section.name)).toEqual(
          viaSong.sections.map((section) => section.name),
        );
      }
    }
  });

  it('subir y bajar lo mismo devuelve las mismas notas', () => {
    for (const { expected, text } of loadCorpus()) {
      const original = parseSong(text).song.events.map((event) => event.chord?.rootPitchClass);
      for (const shift of [2, 5, 7]) {
        const back = parseSong(transposeSource(transposeSource(text, shift), -shift));
        expect(
          back.song.events.map((event) => event.chord?.rootPitchClass),
          expected.file,
        ).toEqual(original);
      }
    }
  });

  it('conserva la letra, los saltos de línea y los comentarios', () => {
    const text = '# nota\r\n{title: Ñandú}\r\n[C]Hola [G]mundo\r\n';
    const out = transposeSource(text, 5);
    expect(out).toBe('# nota\r\n{title: Ñandú}\r\n[F]Hola [C]mundo\r\n');
  });

  it('transporta una línea de acordes sobre la letra sin mover las columnas', () => {
    const text = 'C        Am       F\nEsta es la letra de hoy';
    const out = transposeSource(text, 2).split('\n');
    expect(out[0]).toBe('D        Bm       G');
    expect(out[1]).toBe('Esta es la letra de hoy');
    expect(symbols(out.join('\n'))).toEqual(['D', 'Bm', 'G']);
  });

  it('mantiene el estilo de la tonalidad escrita', () => {
    expect(transposeSource('{key: Am}\n| Am |', 3)).toContain('{key: Cm}');
    expect(transposeSource('{key: Do menor}\n| Dom |', 2)).toContain('{key: Re menor}');
    expect(transposeSource('{key: G major}\n| G |', 2)).toContain('{key: A major}');
    expect(transposeSource('{key: Am}\n| Am |', 6)).toContain('{key: Ebm}');
  });

  it('con 0 semitonos devuelve el texto tal cual', () => {
    expect(transposeSource(chordPro, 0)).toBe(chordPro);
    expect(transposeSource(chordPro, 12)).toBe(chordPro);
  });

  it('no toca la letra que parece un acorde dentro de una frase', () => {
    const out = transposeSource('[C]La Mi Re\n[G]Sol', 2);
    expect(out).toBe('[D]La Mi Re\n[A]Sol');
  });
});

describe('transponer las partes de cada mano', () => {
  const TEXT =
    '{key: C}\n| C | G |\n{start_of_right}\n| C E | G |\n{end_of_right}\n{start_of_left}\n| C/G | G7 |\n{end_of_left}\n';

  it('transporta la vista de la canción y de las dos manos', () => {
    const { song } = parseSong(TEXT);
    const moved = transposeSong(song, 2);
    expect(moved.events.map((event) => event.symbol)).toEqual(['D', 'A']);
    expect(moved.hands?.right.map((event) => event.symbol)).toEqual(['D', 'F#', 'A']);
    expect(moved.hands?.left.map((event) => event.symbol)).toEqual(['D/A', 'A7']);
  });

  it('reescribe también los compases de cada parte en el texto', () => {
    const out = transposeSource(TEXT, 2);
    expect(out).toContain('| D F# | A |');
    expect(out).toContain('| D/A | A7 |');
    expect(parseSong(out).song.hands?.left.map((event) => event.symbol)).toEqual(['D/A', 'A7']);
  });
});
