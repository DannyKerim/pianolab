import { describe, expect, it } from 'vitest';
import { chordSymbol, keyName } from '../../src/core/theory';
import {
  MAX_SOURCE_CHARS,
  parseChordSymbol,
  parseKeyText,
  parseSong,
  parseTimeSignature,
  splitBeats,
  beatsPerBar,
  timeText,
} from '../../src/core/song';
import type { Song } from '../../src/core/song';
import { loadCorpus } from '../helpers/song-corpus';

/** Los compases de una sección como "C | Am G | F". */
function barsText(song: Song, section: number): string {
  return song.bars
    .filter((bar) => bar.section === section)
    .map((bar) => bar.events.map((index) => song.events[index]?.symbol).join(' '))
    .join(' | ');
}

function sym(text: string, notation: 'americana' | 'latina' = 'americana'): string | null {
  const parsed = parseChordSymbol(text);
  return parsed?.chord ? chordSymbol(parsed.chord, notation) : null;
}

describe('parseChordSymbol', () => {
  it.each([
    ['C', 'C'],
    ['Dm', 'Dm'],
    ['D-', 'Dm'],
    ['Dmin', 'Dm'],
    ['Bb', 'Bb'],
    ['F#m', 'F#m'],
    ['Cmaj7', 'Cmaj7'],
    ['CM7', 'Cmaj7'],
    ['CΔ', 'Cmaj7'],
    ['G7', 'G7'],
    ['Am7', 'Am7'],
    ['Bm7b5', 'Bm7b5'],
    ['Bø', 'Bm7b5'],
    ['B°', 'Bdim'],
    ['Bdim7', 'Bdim7'],
    ['Caug', 'Caug'],
    ['C+', 'Caug'],
    ['Csus4', 'Csus4'],
    ['Csus', 'Csus4'],
    ['Dsus2', 'Dsus2'],
    ['Cadd9', 'Cadd9'],
    ['Fadd9', 'Fadd9'],
    ['Faug', 'Faug'],
    ['Fa', 'F'],
    ['C/E', 'C/E'],
    ['D/F#', 'D/F#'],
    ['Am/G', 'Am/G'],
    ['(G7)', 'G7'],
  ])('%s se lee como %s', (written, expected) => {
    expect(sym(written)).toBe(expected);
  });

  it('simplifica las extensiones que el modelo no tiene', () => {
    for (const [written, expected] of [
      ['C9', 'C7'],
      ['C13', 'C7'],
      ['C7b9', 'C7'],
      ['C6', 'C'],
      ['C6/9', 'C'],
      ['Cmaj9', 'Cmaj7'],
      ['Am9', 'Am7'],
      ['Am6', 'Am'],
      ['C5', 'C'],
      ['G7sus4', 'Gsus4'],
      ['Cm(maj7)', 'Cm'],
    ] as const) {
      const parsed = parseChordSymbol(written);
      expect(parsed?.chord ? chordSymbol(parsed.chord, 'americana') : null, written).toBe(expected);
      expect(parsed?.simplified, written).toBe(true);
    }
    expect(parseChordSymbol('C7')?.simplified).toBe(false);
  });

  it('entiende la notación latina', () => {
    expect(sym('Do')).toBe('C');
    expect(sym('Lam')).toBe('Am');
    expect(sym('Sib')).toBe('Bb');
    expect(sym('Fa#m')).toBe('F#m');
    expect(sym('Sol7')).toBe('G7');
    expect(sym('Rem/Fa')).toBe('Dm/F');
    expect(sym('Do', 'latina')).toBe('Do');
  });

  it('reconoce el silencio N.C.', () => {
    for (const text of ['N.C.', 'NC', 'N.C', '(N.C.)']) {
      expect(parseChordSymbol(text), text).toEqual({ chord: null, rest: true, simplified: false });
    }
  });

  it('descarta un bajo igual a la raíz', () => {
    expect(parseChordSymbol('C/C')?.chord?.bass).toBeNull();
  });

  it('devuelve null con lo que no es un acorde', () => {
    for (const text of ['', 'H', 'Xyz', 'amor', 'C/Q', 'Cxyz', 'C/', 'letra']) {
      expect(parseChordSymbol(text), text).toBeNull();
    }
  });
});

describe('parseKeyText', () => {
  it.each([
    ['G', 'G mayor'],
    ['Am', 'A menor'],
    ['F# minor', 'F# menor'],
    ['Bb', 'Bb mayor'],
    ['Do', 'C mayor'],
    ['La menor', 'A menor'],
    ['Sol mayor', 'G mayor'],
    ['d', 'D mayor'],
    ['Em', 'E menor'],
  ])('%s es %s', (text, name) => {
    const key = parseKeyText(text);
    expect(key && keyName(key, 'americana')).toBe(name);
  });

  it('rechaza lo que no entiende', () => {
    for (const text of ['', 'X', 'H mayor', 'C lidio']) expect(parseKeyText(text), text).toBeNull();
  });
});

describe('compás', () => {
  it('lee métricas válidas', () => {
    expect(parseTimeSignature('3/4')).toEqual({ numerator: 3, denominator: 4 });
    expect(parseTimeSignature(' 6 / 8 ')).toEqual({ numerator: 6, denominator: 8 });
    for (const text of ['', '4', '0/4', '4/5', '17/4', 'a/b']) {
      expect(parseTimeSignature(text), text).toBeNull();
    }
    expect(timeText({ numerator: 12, denominator: 8 })).toBe('12/8');
  });

  it('cuenta los pulsos con el compás compuesto', () => {
    expect(beatsPerBar({ numerator: 4, denominator: 4 })).toBe(4);
    expect(beatsPerBar({ numerator: 3, denominator: 4 })).toBe(3);
    expect(beatsPerBar({ numerator: 6, denominator: 8 })).toBe(2);
    expect(beatsPerBar({ numerator: 9, denominator: 8 })).toBe(3);
    expect(beatsPerBar({ numerator: 12, denominator: 8 })).toBe(4);
    expect(beatsPerBar({ numerator: 5, denominator: 8 })).toBe(5);
  });

  it('reparte los pulsos entre los acordes', () => {
    expect(splitBeats(1, 4)).toEqual([4]);
    expect(splitBeats(2, 4)).toEqual([2, 2]);
    expect(splitBeats(3, 4)).toEqual([2, 1, 1]);
    expect(splitBeats(4, 4)).toEqual([1, 1, 1, 1]);
    expect(splitBeats(2, 3)).toEqual([2, 1]);
    expect(splitBeats(3, 2)).toEqual([2 / 3, 2 / 3, 2 / 3]);
    expect(splitBeats(0, 4)).toEqual([]);
  });
});

describe('corpus de canciones', () => {
  const corpus = loadCorpus();

  it('tiene 20 canciones que cumplen los requisitos del issue', () => {
    expect(corpus).toHaveLength(20);
    expect(corpus.filter((entry) => entry.expected.file.endsWith('.cho'))).toHaveLength(12);
    expect(corpus.filter((entry) => entry.expected.file.endsWith('.txt'))).toHaveLength(8);
    const symbols = (entry: (typeof corpus)[number]) =>
      entry.expected.sections.flatMap((section) => section.bars.split(/[\s|]+/));
    expect(
      corpus.filter((entry) => symbols(entry).some((s) => s.includes('/') && s !== '')).length,
    ).toBeGreaterThanOrEqual(5);
    expect(corpus.filter((entry) => /m$/.test(entry.expected.key)).length).toBeGreaterThanOrEqual(
      5,
    );
    expect(corpus.filter((entry) => entry.expected.time !== '4/4').length).toBeGreaterThanOrEqual(
      3,
    );
  });

  it.each(corpus.map((entry) => [entry.expected.file, entry] as const))(
    '%s sale como se espera, sin errores',
    (_file, { expected, text }) => {
      const { song, errors } = parseSong(text);
      expect(errors, JSON.stringify(errors)).toEqual([]);
      expect(song.title).toBe(expected.title);
      expect(song.artist).toBe(expected.artist);
      expect(song.style).toBe(expected.style);
      expect(song.tempo).toBe(expected.tempo);
      expect(timeText(song.time)).toBe(expected.time);
      const key = parseKeyText(expected.key);
      expect(song.key && key && keyName(song.key, 'americana')).toBe(
        key && keyName(key, 'americana'),
      );
      expect(song.sections.map((section) => section.name)).toEqual(
        expected.sections.map((section) => section.name),
      );
      expected.sections.forEach((section, index) => {
        expect(barsText(song, index), section.name).toBe(section.bars);
      });
    },
  );

  it('da a cada acorde un inicio y una duración consistentes', () => {
    for (const { expected, text } of corpus) {
      const { song } = parseSong(text);
      let beat = 0;
      for (const event of song.events) {
        expect(event.startBeat, expected.file).toBeCloseTo(beat, 9);
        expect(event.beats).toBeGreaterThan(0);
        beat += event.beats;
      }
      expect(beat, expected.file).toBeCloseTo(song.totalBeats, 9);
      expect(song.totalBeats).toBe(song.bars.length * song.beatsPerBar);
      for (const bar of song.bars) {
        const length = bar.events.reduce((sum, index) => sum + (song.events[index]?.beats ?? 0), 0);
        expect(length, expected.file).toBeCloseTo(bar.beats, 9);
      }
    }
  });
});

describe('parseSong', () => {
  it('lee el ejemplo del plan: ChordPro y rejilla en el mismo texto', () => {
    const text = `{title: Ejemplo}
{key: C}
{tempo: 80}
{time: 4/4}

{start_of_verse}
[C]Esta es la [Am]letra de
[F]una canción de [G]prueba
{end_of_verse}

| C | Am | F | G |`;
    const { song, errors } = parseSong(text);
    expect(errors).toEqual([]);
    expect(song.title).toBe('Ejemplo');
    expect(song.tempo).toBe(80);
    expect(song.sections.map((section) => section.name)).toEqual(['Verso', 'Sección 2']);
    expect(song.bars).toHaveLength(8);
    expect(song.events.map((event) => event.symbol)).toEqual([
      ...['C', 'Am', 'F', 'G'],
      ...['C', 'Am', 'F', 'G'],
    ]);
    expect(song.totalBeats).toBe(32);
  });

  it('guarda la letra bajo cada acorde y lo que va antes del primero', () => {
    const { song } = parseSong('{title: x}\nHola [C]mundo [G]feliz\n[Am]fin');
    expect(song.lines).toHaveLength(2);
    const first = song.lines[0];
    expect(first?.lead).toBe('Hola ');
    expect(first?.parts.map((part) => part.text)).toEqual(['mundo ', 'feliz']);
    expect(first?.parts.map((part) => song.events[part.event]?.symbol)).toEqual(['C', 'G']);
    expect(song.lines[1]?.lead).toBe('');
  });

  it('una línea de letra sin acordes queda como texto propio', () => {
    const { song } = parseSong('[C]uno\nsolo letra\n[G]dos');
    expect(song.lines.map((line) => line.lead)).toEqual(['', 'solo letra', '']);
    expect(song.lines[1]?.parts).toEqual([]);
  });

  it('reparte el compás entre los acordes de la rejilla', () => {
    const { song } = parseSong('| C G | C G F | Am |');
    expect(song.events.map((event) => [event.symbol, event.beats])).toEqual([
      ['C', 2],
      ['G', 2],
      ['C', 2],
      ['G', 1],
      ['F', 1],
      ['Am', 4],
    ]);
    expect(song.events.map((event) => event.startBeat)).toEqual([0, 2, 4, 6, 7, 8]);
  });

  it('usa / y . para dar pulsos concretos a cada acorde', () => {
    const { song, errors } = parseSong('| C / / G | Am . F . |');
    expect(errors).toEqual([]);
    expect(song.events.map((event) => event.beats)).toEqual([3, 1, 2, 2]);
  });

  it('avisa si los pulsos de un compás no suman los de la métrica', () => {
    const { errors, song } = parseSong('| C / G |');
    expect(errors.map((error) => error.severity)).toEqual(['warning']);
    expect(song.events.map((event) => event.beats)).toEqual([8 / 3, 4 / 3]);
  });

  it('repite el compás anterior con %', () => {
    const { song, errors } = parseSong('| Am G | % | C |');
    expect(errors).toEqual([]);
    expect(song.events.map((event) => event.symbol)).toEqual(['Am', 'G', 'Am', 'G', 'C']);
    expect(parseSong('| % |').errors[0]?.line).toBe(1);
  });

  it('tolera signos de repetición y cierres de la rejilla', () => {
    const { song, errors } = parseSong('|: C | G :| x2\n|| Am | F ||');
    expect(errors).toEqual([]);
    expect(song.events.map((event) => event.symbol)).toEqual(['C', 'G', 'Am', 'F']);
  });

  it('reparte un acorde por compás o los que diga chords_per_bar', () => {
    const { song } = parseSong('[C]a [G]b [Am]c [F]d\n{chords_per_bar: 2}\n[C]a [G]b [Am]c [F]d');
    expect(song.bars.map((bar) => bar.events.length)).toEqual([1, 1, 1, 1, 2, 2]);
    expect(parseSong('{chords_per_bar: 0}\n[C]x').errors[0]).toMatchObject({
      line: 1,
      severity: 'error',
    });
  });

  it('usa el compás compuesto para los pulsos de 6/8', () => {
    const { song } = parseSong('{time: 6/8}\n| C | G |');
    expect(song.beatsPerBar).toBe(2);
    expect(song.totalBeats).toBe(4);
  });

  it('pasa los acordes escritos sobre la letra a ChordPro', () => {
    const { song, errors } = parseSong('C       Am\nEsta es la letra\n\nF     G\nde la canción');
    expect(errors).toEqual([]);
    expect(song.events.map((event) => event.symbol)).toEqual(['C', 'Am', 'F', 'G']);
    expect(song.lines[0]?.parts.map((part) => part.text)).toEqual(['Esta es ', 'la letra']);
    expect(song.lines[1]?.parts.map((part) => part.text)).toEqual(['de la ', 'canción']);
  });

  it('una línea solo de acordes se toca sin letra', () => {
    const { song } = parseSong('C Am F G');
    expect(song.events.map((event) => event.symbol)).toEqual(['C', 'Am', 'F', 'G']);
  });

  it('abre secciones con una etiqueta, una directiva o un comentario', () => {
    const text =
      'Intro:\n| C |\n[Estribillo]\n| G |\n{c: Puente}\n| Am |\n{start_of_part: Final}\n| F |\n{end_of_part}';
    const { song, errors } = parseSong(text);
    expect(errors).toEqual([]);
    expect(song.sections.map((section) => [section.name, section.kind])).toEqual([
      ['Intro', 'intro'],
      ['Estribillo', 'chorus'],
      ['Puente', 'bridge'],
      ['Final', 'outro'],
    ]);
    expect(song.sections.map((section) => section.startBar)).toEqual([0, 1, 2, 3]);
  });

  it('entiende las formas cortas de las directivas', () => {
    const { song } = parseSong('{sov}\n[C]a\n{eov}\n{soc}\n[G]b\n{eoc}');
    expect(song.sections.map((section) => section.kind)).toEqual(['verse', 'chorus']);
  });

  it('lee el estilo de la banda sin acentos ni mayúsculas', () => {
    expect(parseSong('{style: Clásico}\n| C |').song.style).toBe('clasico');
    expect(parseSong('{estilo: BALADA}\n| C |').song.style).toBe('balada');
    expect(parseSong('| C |').song.style).toBeNull();
    const empty = parseSong('{style: }\n| C |');
    expect(empty.song.style).toBeNull();
    expect(empty.errors[0]).toMatchObject({ line: 1, severity: 'warning' });
  });

  it('ignora el texto de comentario con #', () => {
    expect(parseSong('# nota\n| C |').errors).toEqual([]);
  });

  it('trata una canción vacía como error con línea', () => {
    expect(parseSong('').errors).toEqual([
      { line: 1, message: 'El texto está vacío.', severity: 'error' },
    ]);
    expect(parseSong('{title: Algo}\nsolo letra').errors[0]?.message).toContain('ningún acorde');
  });
});

describe('errores del parser', () => {
  it('señala cada problema con su línea', () => {
    const text = [
      '{title: Prueba}', // 1
      '{key: Q}', // 2
      '{tempo: rápido}', // 3
      '{time: 4/7}', // 4
      '{inventada: 1}', // 5
      '[C]bien [Xyz]mal', // 6
      '[G]sin cerrar [Am', // 7
      '{start_of_verse', // 8
      '{end_of_chorus}', // 9
      '| C | | G |', // 10
    ].join('\n');
    const { errors } = parseSong(text);
    const at = (line: number) => errors.filter((error) => error.line === line);
    expect(at(2)[0]).toMatchObject({
      severity: 'error',
      message: expect.stringContaining('Tonalidad'),
    });
    expect(at(3)[0]).toMatchObject({
      severity: 'error',
      message: expect.stringContaining('Tempo'),
    });
    expect(at(4)[0]).toMatchObject({
      severity: 'error',
      message: expect.stringContaining('Compás'),
    });
    expect(at(5)[0]).toMatchObject({
      severity: 'warning',
      message: expect.stringContaining('inventada'),
    });
    expect(at(6)[0]).toMatchObject({
      severity: 'warning',
      message: expect.stringContaining('Xyz'),
    });
    expect(at(7)[0]).toMatchObject({
      severity: 'error',
      message: expect.stringContaining('sin cerrar'),
    });
    expect(at(8)[0]).toMatchObject({
      severity: 'error',
      message: expect.stringContaining('falta «}»'),
    });
    expect(at(9)[0]).toMatchObject({ severity: 'warning' });
    expect(at(10)[0]).toMatchObject({
      severity: 'warning',
      message: expect.stringContaining('vacío'),
    });
    for (const error of errors) {
      expect(error.line).toBeGreaterThanOrEqual(1);
      expect(error.line).toBeLessThanOrEqual(10);
      expect(error.message.length).toBeGreaterThan(5);
    }
  });

  it('sigue leyendo tras un error y conserva lo demás', () => {
    const { song } = parseSong('{tempo: x}\n[C]a [Xyz]b [G]c');
    expect(song.tempo).toBe(100);
    expect(song.events.map((event) => event.symbol)).toEqual(['C', 'Xyz', 'G']);
    expect(song.events[1]?.chord).toBeNull();
  });

  it('ajusta un tempo fuera de rango con un aviso', () => {
    const { song, errors } = parseSong('{tempo: 900}\n| C |');
    expect(song.tempo).toBe(300);
    expect(errors[0]).toMatchObject({ line: 1, severity: 'warning' });
  });

  it('nunca lanza con texto del usuario', () => {
    const inputs = [
      '',
      '   \n\n  ',
      '{',
      '}',
      '{}',
      '[',
      ']',
      '[]',
      '||||',
      '|',
      '| |',
      '%',
      '{{{{',
      '[[C]]',
      '\u0000\u0001\u0002',
      '𝄞 [C]𝄞',
      '{start_of_verse}'.repeat(50),
      '[C]'.repeat(10_000),
      '| C '.repeat(5000),
      'x'.repeat(MAX_SOURCE_CHARS + 10),
      '\r\r\r|C|\r\n|G|',
      '{title}',
      '{key}',
      '{chords_per_bar}',
      '{time}',
      '{start_of_}',
      String(null),
    ];
    for (const input of inputs) {
      expect(() => parseSong(input), input.slice(0, 20)).not.toThrow();
      const { song, errors } = parseSong(input);
      expect(Array.isArray(song.events)).toBe(true);
      for (const error of errors) expect(error.line).toBeGreaterThanOrEqual(1);
    }
    expect(() => parseSong(undefined as unknown as string)).not.toThrow();
  });

  it('recorta un texto enorme y lo dice', () => {
    const { errors } = parseSong('| C '.repeat(100_000));
    expect(errors.some((error) => error.message.includes('demasiado largo'))).toBe(true);
  });

  it('con texto aleatorio no lanza ni deja líneas fuera de rango', () => {
    let seed = 7;
    const random = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
    const alphabet = '[]{}|%/:#.\n CGAmFEBb7sus0123 ñ¡"\'';
    for (let round = 0; round < 300; round++) {
      const length = Math.floor(random() * 120);
      let text = '';
      for (let i = 0; i < length; i++) text += alphabet[Math.floor(random() * alphabet.length)];
      const { song, errors } = parseSong(text);
      const lines = text.split(/\r\n|\r|\n/).length;
      for (const error of errors) expect(error.line).toBeLessThanOrEqual(Math.max(1, lines));
      for (const event of song.events) {
        expect(Number.isFinite(event.startBeat)).toBe(true);
        expect(event.beats).toBeGreaterThan(0);
      }
    }
  });

  it('los acordes de la canción se pueden tocar', () => {
    const { song } = parseSong('| C | Am7 | G/B | N.C. |');
    expect(song.events.map((event) => event.chord?.notes.length ?? 0)).toEqual([3, 4, 3, 0]);
    expect(song.events[2]?.chord?.bass?.name).toBe('B');
    expect(song.events[3]?.chord).toBeNull();
  });
});

describe('partes distintas para cada mano', () => {
  const TEXT = `{title: Dos manos}
{key: C}
{time: 4/4}

{start_of_verse}
[C]Uno [Am]dos [F]tres [G]cuatro
{end_of_verse}

{start_of_right}
| C C C | Am . . C | % | G |
{end_of_right}

{start_of_left}
| C | = | F . . G | G |
{end_of_left}
`;

  const handsOf = (text: string) => {
    const { song, errors } = parseSong(text);
    return { song, errors, hands: song.hands! };
  };
  const spans = (events: { symbol: string; startBeat: number; beats: number }[]) =>
    events.map((event) => `${event.symbol}@${event.startBeat}+${event.beats}`);

  it('sin partes por mano, la canción no las separa', () => {
    expect(parseSong('| C | G |').song.hands).toBeNull();
  });

  it('lee la parte de cada mano con su propio ritmo en el compás', () => {
    const { errors, hands, song } = handsOf(TEXT);
    expect(errors).toEqual([]);
    expect(song.events.map((event) => event.symbol)).toEqual(['C', 'Am', 'F', 'G']);
    // Tres golpes en cuatro pulsos: 2, 1 y 1. Con puntos se reparte en proporción.
    expect(spans(hands.right)).toEqual([
      'C@0+2',
      'C@2+1',
      'C@3+1',
      'Am@4+3',
      'C@7+1',
      'Am@8+3',
      'C@11+1',
      'G@12+4',
    ]);
    expect(spans(hands.left)).toEqual(['C@0+4', 'Am@4+4', 'F@8+3', 'G@11+1', 'G@12+4']);
  });

  it('cada evento conserva su compás y su sección', () => {
    const { hands, song } = handsOf(TEXT);
    expect(hands.right.map((event) => event.bar)).toEqual([0, 0, 0, 1, 1, 2, 2, 3]);
    expect(hands.left.every((event) => song.bars[event.bar]?.section === event.section)).toBe(true);
  });

  it('una mano sin parte propia toca lo mismo que el acompañamiento principal', () => {
    const { hands, song } = handsOf(`${TEXT.split('{start_of_left}')[0]}`);
    expect(hands.left.map((event) => event.symbol)).toEqual(song.events.map((e) => e.symbol));
    expect(hands.left.map((event) => event.startBeat)).toEqual(song.events.map((e) => e.startBeat));
  });

  it('avisa si una parte tiene más o menos compases que la canción', () => {
    const short = parseSong(`| C | G | F |\n{start_of_right}\n| C C | G |\n{end_of_right}`);
    expect(short.errors.some((error) => /el resto repite/.test(error.message))).toBe(true);
    expect(short.song.hands?.right.map((event) => event.symbol)).toEqual(['C', 'C', 'G', 'F']);
    const long = parseSong(`| C | G |\n{start_of_left}\n| C | G | F |\n{end_of_left}`);
    expect(long.errors.some((error) => /se ignoran los últimos/.test(error.message))).toBe(true);
    expect(long.song.hands?.left).toHaveLength(2);
  });

  it('acepta los nombres en español y avisa de una parte repetida o sin cerrar', () => {
    const spanish = parseSong(
      `| C | G |\n{start_of_derecha}\n| C C | G |\n{end_of_derecha}\n{start_of_izquierda}\n| C | G G |\n{end_of_izquierda}`,
    );
    expect(spanish.errors).toEqual([]);
    expect(spanish.song.hands?.right).toHaveLength(3);
    expect(spanish.song.hands?.left).toHaveLength(3);
    const twice = parseSong(
      `| C |\n{start_of_right}\n| C |\n{end_of_right}\n{start_of_right}\n| G |\n{end_of_right}`,
    );
    expect(twice.errors.some((error) => /ya está definida/.test(error.message))).toBe(true);
    expect(twice.song.hands?.right.map((event) => event.symbol)).toEqual(['C']);
    const open = parseSong(`| C |\n{start_of_right}\n| C |`);
    expect(open.errors.some((error) => /sin cerrar/.test(error.message))).toBe(true);
  });

  it('las partes por mano no crean secciones ni compases nuevos', () => {
    const { song } = handsOf(TEXT);
    expect(song.sections).toHaveLength(1);
    expect(song.bars).toHaveLength(4);
    expect(song.totalBeats).toBe(16);
  });

  it('un símbolo que no se reconoce en una parte se avisa y suena como silencio', () => {
    const { errors, hands } = handsOf(`| C |\n{start_of_right}\n| C Xyz |\n{end_of_right}`);
    expect(errors.some((error) => /Xyz/.test(error.message))).toBe(true);
    expect(hands.right[1]?.chord).toBeNull();
  });
});
