import type { BandSound } from '../../core/song';

/**
 * Instrumentos de muestras de la banda (ADR 0021): una nota cada tercera menor, recodificadas a
 * 80 kb/s mono y recortadas a 5 s. Vienen de tonejs-instruments (CC BY 3.0) y están en
 * `public/samples/band/<carpeta>/`.
 */
export interface SampledInstrument {
  folder: string;
  /** Nombre de archivo sin extensión: "Ds3" es Re sostenido 3. */
  files: readonly string[];
  /** Nivel para igualar todos los instrumentos al del piano a velocidad máxima, en dB. */
  gainDb: number;
  attack: number;
  release: number;
  /** Notas MIDI fuera de este rango se pasan a la octava más cercana que cabe: ningún instrumento suena fuera del suyo. */
  minMidi: number;
  maxMidi: number;
}

export const SAMPLED_INSTRUMENTS: Readonly<Record<string, SampledInstrument>> = {
  contrabass: {
    folder: 'contrabass',
    files: ['As1', 'C2', 'E2', 'Gs2', 'Cs3', 'E3', 'Gs3', 'B3'],
    gainDb: -21,
    attack: 0.01,
    release: 0.5,
    minMidi: 33,
    maxMidi: 62,
  },
  electric: {
    folder: 'bass-electric',
    files: ['Cs2', 'E2', 'G2', 'As2', 'Cs3', 'E3', 'G3', 'As3'],
    gainDb: -17,
    attack: 0,
    release: 0.3,
    minMidi: 36,
    maxMidi: 62,
  },
  violin: {
    folder: 'violin',
    files: ['A3', 'C4', 'A4', 'C5', 'A5', 'C6'],
    gainDb: -15,
    // La entrada con arco es lenta: el acorde crece en lugar de golpear.
    attack: 0.18,
    release: 1.4,
    minMidi: 55,
    maxMidi: 96,
  },
  organ: {
    folder: 'organ',
    files: ['C3', 'Ds3', 'Fs3', 'A3', 'C4', 'Ds4', 'Fs4', 'A4', 'C5'],
    gainDb: -23,
    attack: 0.02,
    release: 0.35,
    minMidi: 45,
    maxMidi: 79,
  },
  guitar: {
    folder: 'guitar-acoustic',
    files: ['Ds2', 'Fs2', 'A2', 'C3', 'Ds3', 'Fs3', 'A3', 'C4', 'Ds4'],
    gainDb: -8,
    attack: 0,
    release: 0.8,
    minMidi: 40,
    maxMidi: 69,
  },
};

/** Lo que baja el navegador para un sonido de banda: las carpetas de los instrumentos de muestras que usa. */
export function instrumentsOf(sound: BandSound): string[] {
  return [sound.bass, sound.pad].filter((id) => id in SAMPLED_INSTRUMENTS);
}

/** Nota MIDI llevada, en octavas completas, al rango del instrumento. */
export function foldToRange(
  midi: number,
  instrument: Pick<SampledInstrument, 'minMidi' | 'maxMidi'>,
): number {
  let result = midi;
  while (result < instrument.minMidi) result += 12;
  while (result > instrument.maxMidi) result -= 12;
  return result;
}

/** Mapa nota a archivo en el formato de `Tone.Sampler`: { 'D#3': 'Ds3.mp3' }. */
export function instrumentUrls(instrument: SampledInstrument): Record<string, string> {
  return Object.fromEntries(
    instrument.files.map((file) => [file.replace('s', '#'), `${file}.mp3`]),
  );
}

export function bandSamplesBaseUrl(
  folder: string,
  base: string = import.meta.env.BASE_URL,
): string {
  return `${base}samples/band/${folder}/`;
}
