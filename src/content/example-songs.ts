/**
 * Canciones de ejemplo para empezar: tres piezas clásicas de dominio público (autores fallecidos hace
 * más de 70 años). Se añaden a la biblioteca desde el Escenario; las del usuario no salen del
 * dispositivo.
 */
export interface ExampleSong {
  id: string;
  source: string;
  /** Versión del ejemplo: se añadió o cambió en esa revisión de la biblioteca (1 si no se indica). */
  revision?: number;
}

/** Revisión más alta de los ejemplos: la biblioteca refresca los que no se han editado. */
export const EXAMPLE_REVISION = 3;

export const EXAMPLE_SONGS: readonly ExampleSong[] = [
  {
    id: 'ejemplo-canon-en-re',
    source:
      '{title: Canon en Re}\n{artist: Johann Pachelbel}\n{key: D}\n{style: clasico}\n{tempo: 60}\n{time: 4/4}\n\nTema:\n| D | A/C# | Bm | F#m/A |\n| G | D/F# | G | A |\n\nVariación:\n| D | A | Bm | F#m |\n| G | D | G | A |\n\n{start_of_right}\n| D D D D |\n| A A A A |\n| Bm Bm Bm Bm |\n| F#m F#m F#m F#m |\n| G G G G |\n| D D D D |\n| G G G G |\n| A A A A |\n| D D | A A | Bm Bm | F#m F#m |\n| G G | D D | G G | A A |\n{end_of_right}\n\n{start_of_left}\n| D D/F# |\n| A/C# A/E |\n| Bm Bm/F# |\n| F#m/A F#m/C# |\n| G G/B |\n| D/F# D/A |\n| G G/B |\n| A A/E |\n| D | A | Bm | F#m |\n| G | D | G | A |\n{end_of_left}\n',
    revision: 2,
  },
  {
    id: 'ejemplo-oda-a-la-alegria',
    source:
      '{title: Oda a la alegría}\n{artist: Ludwig van Beethoven}\n{key: D}\n{style: clasico}\n{tempo: 100}\n{time: 4/4}\n\n# Tema del último movimiento de la Novena sinfonía, con la melodía en la mano derecha.\nTema:\n| D | D | D | D . A7 . |\n| D | D | D | A7 . D . |\n| A7 . D . | A7 . D . | D . A7 . | D . A7 . |\n| D | D | D | A7 . D . |\n\n{start_of_right}\n| fa#4 fa#4 sol4 la4 |\n| la4 sol4 fa#4 mi4 |\n| re4 re4 mi4 fa#4 |\n| fa#4 . . mi4 mi4 . . . |\n| fa#4 fa#4 sol4 la4 |\n| la4 sol4 fa#4 mi4 |\n| re4 re4 mi4 fa#4 |\n| mi4 . . re4 re4 . . . |\n| mi4 mi4 fa#4 re4 |\n| mi4 . fa#4 sol4 fa#4 . re4 . |\n| mi4 . fa#4 sol4 fa#4 . mi4 . |\n| re4 . mi4 . la3 . . . |\n| fa#4 fa#4 sol4 la4 |\n| la4 sol4 fa#4 mi4 |\n| re4 re4 mi4 fa#4 |\n| mi4 . . re4 re4 . . . |\n{end_of_right}\n\n{start_of_left}\n| D@bajo |\n| D@bajo |\n| D@bajo |\n| D . A7 . |\n| D@bajo |\n| D@bajo |\n| D@bajo |\n| A7 . D . |\n| A7 . D . |\n| A7 . D . |\n| D . A7 . |\n| D . A7 . |\n| D@bajo |\n| D@bajo |\n| D@bajo |\n| A7 . D . |\n{end_of_left}\n',
  },
  {
    id: 'ejemplo-para-elisa',
    source:
      '{title: Para Elisa (esquema armónico)}\n{artist: Ludwig van Beethoven}\n{key: Am}\n{style: clasico}\n{tempo: 150}\n{time: 3/8}\n\nTema:\n| Am | E7 | Am | E7 |\n| Am | E7 | Am | Am |\n| Am | E7 | Am | E7 |\n| Am | Dm | E7 | Am |\n',
  },
];
