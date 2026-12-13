import { readFileSync } from 'node:fs';
import { join } from 'node:path';

export interface ExpectedSection {
  name: string;
  bars: string;
}

export interface ExpectedSong {
  file: string;
  title: string;
  artist: string;
  key: string;
  style: string;
  tempo: number;
  time: string;
  sections: ExpectedSection[];
}

/** Con jsdom `import.meta.url` no es una ruta de archivo: se lee desde la raíz del proyecto. */
const DIR = join(process.cwd(), 'tests', 'fixtures', 'songs');

export function loadCorpus(): { expected: ExpectedSong; text: string }[] {
  const manifest = JSON.parse(readFileSync(join(DIR, 'expected.json'), 'utf-8')) as {
    songs: ExpectedSong[];
  };
  return manifest.songs.map((expected) => ({
    expected,
    text: readFileSync(join(DIR, expected.file), 'utf-8'),
  }));
}
