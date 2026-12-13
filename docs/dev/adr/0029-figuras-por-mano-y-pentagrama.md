# ADR 0029: Figuras por mano y vista en pentagrama

- **Estado:** aceptada
- **Fecha:** 2026-11-06
- **Fase:** 7 (petición fuera del plan)

## Contexto

El usuario pidió ver las progresiones y las canciones en partitura, como las de los cursos de piano por acordes: uno o dos pentagramas según se toque a una o dos manos, el cifrado encima con la raíz grande, la letra en gris entre los pentagramas, una barra que avanza con lo que suena (naranja en la mano derecha y cian en la izquierda) y, opcionalmente, el nombre de cada nota dentro de su cabeza. También pidió que las canciones de prueba recorran las figuras habituales, arpegios incluidos, y una chuleta con el nombre de cada tecla en el piano.

Hasta ahora una canción solo guardaba acordes con su ritmo (ADR 0016 y 0023): no había notas sueltas ni arpegios que dibujar.

## Decisión

**Formato.** Dentro de `{start_of_right}` y `{start_of_left}` cada golpe puede ser:

- un acorde (`C`): se toca en bloque, como hasta ahora;
- un acorde con figura (`Am@arp`): `arp` sube, `arpd` baja, `arpud` sube y baja, `alb` es el bajo Alberti, `bajo` toca la raíz (o el bajo escrito) y después el resto del acorde, y `rep` repite el acorde. Un número detrás elige el valor de cada paso (`@arp16` en semicorcheas; `4`, `8` o `16`). Por defecto, corcheas, salvo `bajo`, que va en negras;
- notas sueltas en minúscula con su octava (`mi5`, `sib3`, `f#4`, `do4+mi4+sol4`), en latina o americana.

La duración del golpe sale de la rejilla de siempre (`.` reparte en proporción). Una figura desconocida es un aviso y el acorde se toca en bloque. Las figuras solo existen en las partes por mano: el carril, el análisis, la letra y la banda siguen leyendo `Song.events`. `transposeSong` y `transposeSource` transportan las notas escritas al intervalo más corto (de −5 a +6 semitonos) con la ortografía de la tonalidad de destino.

**Modelo.** `ChordEvent.figure` (opcional) es `{ kind: 'pattern', pattern, subdivision }` o `{ kind: 'notes', notes }`. Las notas sueltas llevan un acorde de validación (`noteSetChord`): sus clases de nota, la más grave como raíz. `realizeFigure` coloca la figura sobre la disposición de la mano y devuelve sus pasos.

**Práctica: se valida por acorde.** El veredicto sigue siendo por acorde de la canción (ADR 0025 a 0027). A dos manos, si alguna mano toca una figura en el tramo de un acorde, las notas se acumulan desde que empieza ese acorde hasta el siguiente: un arpegio tocado nota a nota completa el acorde. La puntualidad cuenta desde el primer ataque (`AlignedFrame.anchor`), no desde la nota que completa el acorde. Las notas sueltas de esas figuras (una melodía) no cuentan como sobrantes. Las notas sueltas se piden al teclado guía tal como están escritas y no se piden al micrófono. La vista previa toca cada paso de cada figura en su sitio.

**Partitura.** `src/core/notation/` es núcleo puro: `songScore` y `progressionScore` pasan una canción o una progresión a golpes por pentagrama (derecha en clave de sol y izquierda en clave de fa; a una mano, la clave que conviene a las notas), y `layoutScore` los dispone: figuras de redonda a semicorchea con puntillo, ligaduras donde una duración no cabe en una figura o cruzaría el pulso, tresillos para los repartos de tres, silencios en los huecos, plicas, barras de corchea por pulso, segundas apartadas, alteraciones según la armadura y recordadas en el compás, líneas adicionales, cifrado, letra (con guion si una palabra se parte entre dos acordes) y una línea de tiempo para colocar la barra. `Staff.svelte` solo pinta en SVG, con la cabecera (llave, claves, armadura y compás) fija a la izquierda. La barra lee la posición en cada fotograma (`StageState.position()`, `PlayState.position()`) y la partitura pasa página al llegar a las tres cuartas partes. Las notas que suenan toman el color de su mano.

**Ajustes.** `staffView` (ver los acordes en pentagrama), `staffNoteNames` (nombre de la nota en cada figura, encendido por defecto) y `keyStickers` (pegatinas en las teclas blancas). Viven en el registro de ajustes, sin cambio de esquema. El pentagrama sustituye al carril del Escenario y a las fichas de las progresiones de Tocar y Explorar. En pantallas pequeñas el panel de letra se oculta con la partitura, que ya la lleva.

**Colores de mano.** Pasan a naranja (derecha) y cian (izquierda) en toda la app, con una variante oscura `-ink` para el texto. El estado sigue llevando símbolo (✓, ≈, ✕), así que el naranja no se confunde con el ámbar de "casi".

## Alternativas descartadas

- **VexFlow u otra biblioteca de partituras:** resuelve el grabado, pero pesa más de 200 KB, choca con el presupuesto del bundle de la Fase 7 y no dibuja el nombre de la nota dentro de una cabeza en forma de pastilla.
- **Validar nota a nota:** fiel a una partitura, pero obliga a rehacer el alineador y la puntuación de la Fase 6. El usuario eligió validar por acorde.
- **Escribir la figura con `:` (`C:arp`):** la rejilla ya usa `:` para las repeticiones (`|:` y `:|`).
- **Notas sueltas entre paréntesis (`(E5)`):** el parser ya acepta acordes entre paréntesis, y `E5` o `C6` también son acordes.

## Consecuencias

- Las canciones de ejemplo pasan a la revisión 3: "Estudio de figuras" (nueva) recorre redonda, blanca, negra, corchea y semicorchea, puntillos, ligaduras, silencios, alteraciones, líneas adicionales y todos los patrones; "A la nanita nana" prueba las figuras en 6/8.
- Una figura con más pasos que el tramo de su acorde se recorta: el último paso se alarga hasta el final.
- Los repartos que no caben en la rejilla de semicorcheas ni en un tresillo simple se redondean a la semicorchea al dibujarlos; suenan con su duración exacta.
