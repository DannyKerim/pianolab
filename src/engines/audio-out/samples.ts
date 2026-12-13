import { PIANO_SAMPLE_FILES } from './sample-files';

/** Carpeta pública de los samples (ver ADR 0003). */
export function samplesBaseUrl(base: string = import.meta.env.BASE_URL): string {
  return `${base}samples/piano/`;
}

/** Mapa nota a archivo en el formato de Tone.Sampler: { C2: 'C2.mp3', 'D#2': 'Ds2.mp3', ... }. */
export function sampleUrls(): Record<string, string> {
  return Object.fromEntries(
    PIANO_SAMPLE_FILES.map((file) => [file.replace('s', '#').replace('.mp3', ''), file]),
  );
}
