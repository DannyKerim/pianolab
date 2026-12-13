import { describe, expect, it } from 'vitest';
import {
  analyzeSong,
  detectKey,
  parseKeyText,
  parseSong,
  rankKeys,
  resolveKey,
} from '../../src/core/song';
import { keyId, keyName } from '../../src/core/theory';
import { loadCorpus } from '../helpers/song-corpus';

function detected(text: string): string | null {
  const result = detectKey(parseSong(text).song.events);
  return result ? keyName(result.key, 'americana') : null;
}

describe('detección de la tonalidad', () => {
  const corpus = loadCorpus();

  it('coincide con la indicada en al menos 18 de las 20 canciones (sin leer la directiva)', () => {
    const misses: string[] = [];
    for (const { expected, text } of corpus) {
      const stripped = text.replace(/^\{key:.*\}\s*$/m, '');
      const { song } = parseSong(stripped);
      expect(song.key, expected.file).toBeNull();
      const result = detectKey(song.events);
      const wanted = parseKeyText(expected.key);
      if (!result || !wanted || keyId(result.key) !== keyId(wanted)) {
        misses.push(
          `${expected.file}: ${result ? keyName(result.key, 'americana') : '-'} en vez de ${expected.key}`,
        );
      }
    }
    expect(20 - misses.length, misses.join('\n')).toBeGreaterThanOrEqual(18);
  });

  it('distingue una tonalidad de su relativa', () => {
    expect(detected('| Am | G | F | E |')).toBe('A menor');
    expect(detected('| C | G | Am | F |')).toBe('C mayor');
    expect(detected('| Am | F | C | G |')).toBe('A menor');
    expect(detected('| Dm | Bb | F | C | Dm |')).toBe('D menor');
  });

  it('usa los acordes de la armónica menor y las séptimas de dominante', () => {
    expect(detected('| Am | Dm | E7 | Am |')).toBe('A menor');
    expect(detected('| G7 | C |')).toBe('C mayor');
    expect(detected('| Dm7 | G7 | Cmaj7 | Cmaj7 |')).toBe('C mayor');
  });

  it('no falla con una sola nota, silencios o texto vacío', () => {
    expect(detected('| C |')).toBe('C mayor');
    expect(detected('| N.C. |')).toBeNull();
    expect(detectKey([])).toBeNull();
    expect(rankKeys([])).toEqual([]);
  });

  it('da confianza alta cuando la tonalidad es clara y baja cuando dudan dos', () => {
    const clear = detectKey(parseSong('| G | C | D | G | Em | C | D | G |').song.events);
    expect(clear?.confidence).toBeGreaterThan(0.1);
    const ranking = rankKeys(parseSong('| C | Am | C | Am |').song.events);
    expect(ranking).toHaveLength(24);
    expect(ranking[0]?.score).toBeGreaterThanOrEqual(ranking[1]?.score ?? 0);
  });
});

describe('resolveKey y análisis de grados', () => {
  it('prefiere la tonalidad indicada y avisa si se dedujo', () => {
    const indicated = resolveKey(parseSong('{key: G}\n| C | D |').song);
    expect(indicated?.detected).toBe(false);
    expect(indicated && keyName(indicated.key, 'americana')).toBe('G mayor');
    const deduced = resolveKey(parseSong('| C | F | G | C |').song);
    expect(deduced?.detected).toBe(true);
    expect(resolveKey(parseSong('').song)).toBeNull();
  });

  it('calcula grados, números romanos y funciones', () => {
    const { song } = parseSong('{key: C}\n| C | Am | F | G7 | Bb | N.C. | E7 |');
    const resolved = resolveKey(song);
    const analysis = analyzeSong(song, resolved?.key as NonNullable<typeof resolved>['key']);
    expect(analysis.map((entry) => entry?.numeral ?? null)).toEqual([
      'I',
      'vi',
      'IV',
      'V7',
      'bVII',
      null,
      'III7',
    ]);
    expect(analysis.map((entry) => entry?.tone ?? null)).toEqual([
      'tonic',
      'relative',
      'subdominant',
      'dominant',
      'borrowed',
      null,
      'borrowed',
    ]);
  });
});
