# Formato de las canciones

Este apartado explica cómo escribir canciones para el Escenario: los formatos que acepta, cómo repartir una canción entre las dos manos y cómo escribir figuras. La guía general está en el [índice de la guía de usuario](README.md).

En el **Escenario**, el botón Canciones abre un panel con la biblioteca y el editor. Las canciones se guardan solo en este dispositivo; la app trae tres de ejemplo, piezas clásicas de dominio público.

- **Formatos.** ChordPro (`[C]letra` con directivas `{title: …}`, `{key: …}`, `{tempo: …}`, `{time: 4/4}`, `{start_of_verse}`), rejilla de compases (`| C | Am G | F |`, donde varios acordes de un compás se reparten el tiempo, `%` repite el compás y `N.C.` es un silencio) y acordes escritos sobre la letra. Admite notación americana y latina. Un acorde de ChordPro dura un compás; `{chords_per_bar: 2}` agrupa dos por compás.
- **Importar.** Archivos `.cho`, `.chopro` y `.txt`, o pega el texto. El editor señala cada error y aviso con su número de línea y no pierde el texto: guarda un borrador aunque cierres el panel o recargues.
- **Dos manos.** En el Escenario, "Manos" reparte la canción entre las dos: eliges la octava de cada mano, cada una tiene su veredicto y su color en el teclado guía, y con el teclado del ordenador Mayús toca la izquierda. Por defecto las dos tocan los acordes de la canción; para que cada mano toque otros acordes y otro número de golpes por compás, añade al texto un bloque por mano:

  ```
  | C | Am | F | G |

  {start_of_right}
  | C C C | Am . . E | F | G G |
  {end_of_right}

  {start_of_left}
  | C | Am | F . . G | G |
  {end_of_left}
  ```

  Cada compás entre barras es un compás de la canción. Los acordes de un compás se reparten el tiempo (en pulsos enteros, o en proporción con `.`), `N.C.` deja a esa mano en silencio, `=` repite lo que toca el acompañamiento principal, `%` repite el compás anterior de esa mano y una mano sin bloque toca lo mismo que la canción. También valen `{start_of_derecha}` y `{start_of_izquierda}`.

- **Figuras de cada mano.** En esos bloques un acorde puede llevar figura: `Am@arp` (arpegio que sube), `@arpd` (baja), `@arpud` (sube y baja), `@alb` (bajo Alberti), `@bajo` (la raíz y después el acorde) y `@rep` (acorde repetido). Un número elige el valor de cada nota: `@arp16` en semicorcheas, `@arp4` en negras; por defecto, corcheas. También se escriben notas sueltas en minúscula con su octava, `mi5`, `sib3` o `do4+mi4+sol4`, con la duración que les da la rejilla (`| mi5 . . re5 |` es una blanca con puntillo y una negra). Al practicar se valida por acorde: las notas de un arpegio cuentan desde que empieza el acorde y la melodía no cuenta como nota de más.
- **Partitura.** En Ajustes, "Partitura y teclado", "Ver los acordes en pentagrama" cambia el carril del Escenario y las progresiones de Tocar y Explorar por partitura: un pentagrama a una mano y dos a dos manos, con el cifrado encima, la letra en gris entre ellos y una barra que avanza con lo que suena, naranja en la mano derecha y cian en la izquierda. "Nombre de la nota en cada figura" escribe do, mi, sol... dentro de cada cabeza, y "Pegatinas con el nombre de las teclas" pone el nombre al pie de cada tecla blanca del piano.

- **Piano de 88 teclas.** Todas las vistas dibujan el piano completo (del La0 al Do8) y cada tecla lleva su número MIDI, así que un teclado de 61 teclas (Do2 a Do7) o uno de 88 marcan la tecla que tocan. Las notas que suenan por MIDI, por el teclado del ordenador o por la pantalla se ven pulsadas en todos los modos, también en Escuchar antes de empezar el reto. Una nota del acorde tocada en otra octava se dibuja donde suena, con su papel y ✓.
- **Ejemplos.** La app trae tres piezas clásicas de dominio público para empezar: el Canon en Re de Pachelbel, la Oda a la alegría y un esquema armónico de Para Elisa de Beethoven. Las dos primeras llevan una parte para cada mano, así que sirven de modelo para escribir las tuyas.
- **Transponer.** Con los botones −1 y +1 o eligiendo la tonalidad. "Guardar esta versión" crea una canción nueva con el texto reescrito.
- **Estilo de la banda.** Hay siete (balada, pop, vals, reggaetón, clásico, folk y blues). En Automático suena el que indica la canción con `{style: clasico}` o, si no indica ninguno, el que pide su compás; el selector dice cuál suena y de dónde sale.
- **Banda y metrónomo.** Estilo, cuenta previa y volumen de cada pista (bajo, batería, pad y metrónomo) en el Escenario y en Ajustes. Sin auriculares y con el micrófono, la banda se atenúa mientras esperas el acorde.
