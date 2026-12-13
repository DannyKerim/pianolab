# ADR 0023: Partes por mano en la canción y octavas sin pisarse

- **Estado:** aceptada
- **Fecha:** 2026-10-30
- **Fase:** 5 (ampliación posterior)

## Contexto

Con el ejercicio a dos manos del Escenario las dos manos tocaban siempre el mismo acorde, una octava aparte, con un golpe por acorde. Una canción real reparte papeles: la derecha lleva la melodía o los acordes sincopados y la izquierda el acompañamiento, con acordes y ritmos distintos. Además, al elegir la sexta octava para la derecha la progresión se quedaba en la quinta, y con la izquierda en la quinta las dos manos se pisaban: la colocación desplazaba toda la progresión un número entero de octavas hasta que cupiera, y los acordes más agudos de la conducción de voces hacían que no cupiera.

## Decisión

- **Formato.** Dos bloques opcionales, `{start_of_right}` y `{start_of_left}` (también `derecha` e `izquierda`), con compases entre barras. Cada compás se corresponde con uno de la canción, en orden. Los acordes de un compás se reparten el tiempo como en una rejilla (pulsos enteros, o en proporción con `.` y `/`); `N.C.` es un silencio de esa mano, `=` repite lo que toca el acompañamiento principal, `%` el compás anterior de esa mano. Una mano sin bloque, o un compás que falta, toca los acordes de la canción. Los bloques no crean secciones ni compases: el carril, el análisis, la letra y la banda siguen leyendo `Song.events`.
- **Modelo.** `Song.hands` es `null` si no hay bloques, o `{ right, left }` con listas de `ChordEvent` con su propio `startBeat` y `beats`. `transposeSong` y `transposeSource` también las transportan.
- **Escenario.** Con dos manos cada una sigue su lista: `rightIndex` y `leftIndex` se actualizan en cada pulso y con la posición exacta del transporte entre pulsos (`onpump`), de modo que un golpe a 1,33 pulsos cambia el acorde de esa mano en ese instante. El veredicto, la guía del teclado, el anticipo del siguiente acorde (solo de la mano que está a un pulso de cambiar), los carriles del medidor y la vista previa se calculan por mano.
- **Colocación por ventana.** Cada mano tiene una ventana según su octava: la derecha del Do al Si más tres notas hacia arriba (hasta el Do7) y la izquierda del Do al Si con cuatro notas de margen hacia abajo. Las ventanas no se tocan si la izquierda está por debajo de la derecha. Cada acorde toma la inversión y la octava que caben en su ventana con menor movimiento desde el anterior (`voiceLeadInWindow`), en lugar de desplazar la progresión entera. La derecha toca el acorde sin el bajo escrito y la izquierda lo lleva debajo. Si dos acordes más anchos que su ventana se salen, se elige el que menos se sale. Un acorde en silencio deja a esa mano sin objetivo (`HandPlan` admite `null`).
- **Ejemplos.** Cuatro canciones de ejemplo llevan partes por mano (`revision: 2`): Cuatro acordes (un golpe contra cuatro), Vals de la tarde (un golpe contra dos, con silencio en el primer pulso), Blues en Do (golpes alternados en los pulsos 1 y 3 contra 2 y 4) y Canon en Re (cuatro golpes contra dos). Los usuarios que ya tenían los ejemplos reciben la revisión si no los han editado (`createdAt` igual a `updatedAt`).

- **Carril tipo partitura.** `ChordRail` dibuja una sola línea que se desplaza, con cada compás tan ancho como sus pulsos (o sus golpes, si son más) y barras de compás entre ellos; la sección empieza con una barra gruesa y su nombre. A una mano cada acorde lleva grado, símbolo y función. A dos manos hay una fila fina de armonía (grado y forma de la función) y una fila por mano con sus acordes y silencios en su posición del compás, con etiquetas fijas a la izquierda. El compás que suena se deja en el primer tercio. Para ganar altura, el estado de "Ahora" y "Siguiente" va en una línea y los veredictos por mano son de una línea (`VerdictPanel` con `compact`) y aparecen también antes de empezar.

## Alternativas descartadas

- **Un único acorde por evento con un campo "golpes por mano":** no permite acordes distintos por mano.
- **Directivas por compás (`{right: ...}`) mezcladas con la letra:** difíciles de leer y de transportar.
- **Seguir con el desplazamiento de toda la progresión:** no cabe en la sexta octava cuando la conducción de voces sube.

## Consecuencias

- El Escenario depende del reloj del transporte también para el estado de las manos; en las pruebas el temporizador simulado sigue valiendo porque `onpump` cuelga de él.
- El ejercicio de progresión de Tocar usa la misma colocación por ventana, con la misma progresión en las dos manos.
