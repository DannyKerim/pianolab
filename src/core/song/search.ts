export interface Searchable {
  title: string;
  artist: string;
  /** Texto completo de la canción (letra y acordes). */
  source: string;
}

/** Minúsculas y sin acentos: "Corazón" encuentra "corazon". */
export function normalizeText(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '');
}

/**
 * Canciones que contienen todas las palabras de la búsqueda en el título, el artista o el texto.
 * Salen primero las que las tienen en el título, luego en el artista y al final solo en el texto;
 * a igual puesto se conserva el orden de entrada. Una búsqueda vacía devuelve todas.
 */
export function searchSongs<T extends Searchable>(songs: readonly T[], query: string): T[] {
  const words = normalizeText(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return [...songs];
  const ranked: { song: T; rank: number; order: number }[] = [];
  songs.forEach((song, order) => {
    const title = normalizeText(song.title);
    const artist = normalizeText(song.artist);
    const text = normalizeText(song.source);
    let rank = 0;
    for (const word of words) {
      if (title.includes(word)) rank += 0;
      else if (artist.includes(word)) rank += 1;
      else if (text.includes(word)) rank += 2;
      else return;
    }
    ranked.push({ song, rank, order });
  });
  return ranked.sort((a, b) => a.rank - b.rank || a.order - b.order).map((entry) => entry.song);
}
