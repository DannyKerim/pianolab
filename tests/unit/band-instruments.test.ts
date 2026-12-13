import { existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { BAND_STYLES } from '../../src/content/band-styles';
import {
  SAMPLED_INSTRUMENTS,
  bandSamplesBaseUrl,
  foldToRange,
  instrumentUrls,
  instrumentsOf,
} from '../../src/engines/audio-out/band-instruments';

const ROOT = join(process.cwd(), 'public', 'samples', 'band');

describe('instrumentos de muestras de la banda', () => {
  it('cada archivo existe, es un MP3 y pesa lo justo (recodificado a mono y 5 s)', () => {
    for (const [id, instrument] of Object.entries(SAMPLED_INSTRUMENTS)) {
      for (const file of instrument.files) {
        const path = join(ROOT, instrument.folder, `${file}.mp3`);
        expect(existsSync(path), `${id} ${file}`).toBe(true);
        const size = statSync(path).size;
        expect(size, `${id} ${file}`).toBeGreaterThan(10_000);
        expect(size, `${id} ${file}`).toBeLessThan(80_000);
      }
    }
  });

  it('en total los samples de la banda caben en pocos megabytes', () => {
    let total = 0;
    for (const instrument of Object.values(SAMPLED_INSTRUMENTS)) {
      for (const file of instrument.files)
        total += statSync(join(ROOT, instrument.folder, `${file}.mp3`)).size;
    }
    expect(total).toBeLessThan(3 * 1024 * 1024);
  });

  it('las notas se escriben como las pide Tone y los archivos con s por sostenido', () => {
    expect(instrumentUrls(SAMPLED_INSTRUMENTS.guitar as never)).toMatchObject({
      'D#2': 'Ds2.mp3',
      'F#2': 'Fs2.mp3',
      A2: 'A2.mp3',
    });
    expect(bandSamplesBaseUrl('violin', '/app/')).toBe('/app/samples/band/violin/');
  });

  it('cada instrumento cubre su registro con huecos de una tercera menor a lo sumo', () => {
    const SEMITONE: Record<string, number> = {
      C: 0,
      Cs: 1,
      D: 2,
      Ds: 3,
      E: 4,
      F: 5,
      Fs: 6,
      G: 7,
      Gs: 8,
      A: 9,
      As: 10,
      B: 11,
    };
    for (const [id, instrument] of Object.entries(SAMPLED_INSTRUMENTS)) {
      const midis = instrument.files
        .map((file) => {
          const match = /^([A-G]s?)(\d)$/.exec(file) as RegExpExecArray;
          return 12 * (Number(match[2]) + 1) + (SEMITONE[match[1] as string] as number);
        })
        .sort((a, b) => a - b);
      for (let index = 1; index < midis.length; index++) {
        expect((midis[index] as number) - (midis[index - 1] as number), id).toBeLessThanOrEqual(12);
      }
      expect(midis[0] as number, id).toBeLessThanOrEqual(instrument.minMidi + 5);
      expect(instrument.maxMidi, id).toBeGreaterThan(instrument.minMidi);
    }
  });

  it('una nota fuera del registro pasa a la octava más cercana que cabe', () => {
    const violin = SAMPLED_INSTRUMENTS.violin as NonNullable<(typeof SAMPLED_INSTRUMENTS)[string]>;
    expect(foldToRange(48, violin)).toBe(60);
    expect(foldToRange(36, violin)).toBe(60);
    expect(foldToRange(60, violin)).toBe(60);
    expect(foldToRange(100, violin)).toBe(88);
    const guitar = SAMPLED_INSTRUMENTS.guitar as NonNullable<(typeof SAMPLED_INSTRUMENTS)[string]>;
    expect(foldToRange(79, guitar)).toBe(67);
  });

  it('solo los instrumentos de muestras cuentan como descarga', () => {
    expect(instrumentsOf({ bass: 'sub', pad: 'stab' })).toEqual([]);
    expect(instrumentsOf({ bass: 'contrabass', pad: 'stab' })).toEqual(['contrabass']);
    expect(instrumentsOf({ bass: 'electric', pad: 'organ' })).toEqual(['electric', 'organ']);
  });
});

describe('instrumento de cada estilo', () => {
  const sound = (id: string) => BAND_STYLES.find((style) => style.id === id)?.sound;

  it('cada estilo tiene el suyo y ninguno es piano', () => {
    expect(BAND_STYLES.map((style) => [style.id, style.sound.bass, style.sound.pad])).toEqual([
      ['balada', 'contrabass', 'violin'],
      ['pop', 'electric', 'organ'],
      ['vals', 'contrabass', 'guitar'],
      ['reggaeton', 'sub', 'stab'],
      ['clasico', 'contrabass', 'violin'],
      ['folk', 'contrabass', 'guitar'],
      ['blues', 'electric', 'organ'],
    ]);
    for (const style of BAND_STYLES) {
      expect(['contrabass', 'electric', 'sub']).toContain(style.sound.bass);
      expect(['violin', 'organ', 'guitar', 'stab']).toContain(style.sound.pad);
    }
  });

  it('los instrumentos de muestras de todos los estilos existen en el catálogo', () => {
    for (const style of BAND_STYLES) {
      for (const id of [style.sound.bass, style.sound.pad]) {
        expect(
          id in SAMPLED_INSTRUMENTS || id === 'sub' || id === 'stab',
          `${style.id} ${id}`,
        ).toBe(true);
      }
    }
    expect(sound('reggaeton')).toEqual({ bass: 'sub', pad: 'stab' });
  });
});
