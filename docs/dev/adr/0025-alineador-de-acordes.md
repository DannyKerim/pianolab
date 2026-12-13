# ADR 0025: Alineador de acordes tocados y esperados

- **Estado:** aceptada
- **Fecha:** 2026-11-03
- **Fase:** 6 (#55)

## Contexto

En el Escenario la canción avanza sola y el usuario toca encima. Hasta la Fase 5 el veredicto se calculaba en vivo con las notas que sonaban y el acorde del compás, sin registrar intentos. La Fase 6 necesita saber qué acorde tocado corresponde a qué acorde esperado aunque el usuario se adelante, se retrase, repita un acorde, se salte otro o se pierda unos compases. El modo Tocar del Laboratorio ya evalúa una ventana por acorde (`validateWindow`, ADR 0007), pero cada acorde mira solo su ventana: un acorde tocado medio compás antes cuenta como fallo del anterior y no como adelanto del siguiente.

## Decisión

**Dos alineadores en el núcleo** (`src/core/practice/aligner.ts`), sin APIs del navegador, que reciben `ExpectedChord` (acorde, posición, vuelta e instante de inicio en la línea de tiempo de las entradas, ADR 0008) y fotogramas `{ t, notes, onset, source }`. Devuelven un `AlignedAttempt` por acorde esperado. Juzgan las notas con una función `judge` (por defecto `validate`), así la práctica por manos reutiliza el mismo alineador.

**Modo fluido (`FollowAligner`).** El reloj manda. Cada acorde tiene su tramo: empieza `W` ms antes de su inicio (la ventana de aceptación) y acaba `W` ms antes del siguiente. Dentro del tramo gana el mejor veredicto (acierto, parcial, error) y, a igualdad, el más temprano. Cuatro reglas lo hacen tolerante:

1. **Adelanto.** Un fotograma que no acierta el acorde de su tramo pero sí el siguiente, y cae a menos de `max(W, duración / 2)` del cambio, es del siguiente. Así, tocar el acorde que viene medio compás antes es un adelanto y no un fallo del actual.
2. **Retraso.** Igual hacia atrás: si acierta el anterior, ese acorde aún no tenía su acierto y cae a menos del mismo alcance tras el cambio, es del anterior.
3. **Repetidos.** Un acorde que ya suena al empezar y se pulsó antes de su tramo (el mismo acorde sostenido) cuenta como acierto con desviación 0. Repetir el acorde dentro de su tramo no resta, porque gana el mejor.
4. **Soltar no es tocar.** Un fotograma que solo suelta notas (`onset` falso) cuenta únicamente si deja el acorde bien, como en `validateWindow`.

Como el tramo lo fija el reloj y no lo tocado, el alineador se recupera solo: los compases en que el usuario se pierde salen como error o vacíos, y en cuanto vuelve a entrar los siguientes cuentan con normalidad. Un acierto armónico fuera de la ventana `±W` queda como parcial con su desviación (ADR 0026).

**Tiempo real.** `add` avisa del acorde que empieza, `push` de cada fotograma y `advance(now)` cierra los acordes a los que ya no puede llegar nada: el anterior a uno que ya pasó su alcance de retraso. `peek` da el resultado provisional del que suena, para el marcador. `alignFollow` hace lo mismo con una interpretación completa y las pruebas comprueban que ambos caminos coinciden.

**Modo estricto (`WaitAligner`).** La canción espera (ADR 0026), así que un puntero sustituye al reloj. Un intento va desde que se pulsa algo hasta que se suelta todo; si en ese tiempo las notas forman el acorde, es acierto (con su tiempo de reacción); si no, suma un fallo. Un arpegio lento que acaba formando el acorde no es un fallo, y repetir el acorde anterior tampoco. El acierto también vale si el acorde ya suena al abrirse o se tocó hasta `W` ms antes. `force` lo da por bueno a mano.

## Alternativas descartadas

- **Programación dinámica tipo DTW sobre toda la interpretación:** encuentra la mejor alineación global, pero necesita el final para decidir y el marcador es en vivo. Con el reloj como guía, la ambigüedad se limita al cambio entre dos acordes vecinos, que resuelven las reglas de adelanto y retraso.
- **Segmentar los ataques en "acordes tocados" y emparejarlos:** falla con el legato (se pulsa el acorde nuevo antes de soltar el anterior) y con el micrófono, donde las notas fluctúan. Evaluar cada fotograma, como ya hace `validateWindow`, no necesita segmentar.
- **Avanzar el puntero del modo estricto si se toca un acorde posterior:** el transporte no puede saltar hacia delante sin un corte audible; el usuario que se adelanta vuelve a encontrar su acorde al llegar.

## Consecuencias

- El alineador no sabe de canciones ni de entradas: el Escenario le pasa los acordes con sus instantes y la corriente de `ChordFrame`.
- Con dos manos y ritmos distintos por mano (ADR 0023) la sesión se puntúa por el acorde de la armonía, con las notas de las dos manos juntas.
- El coste por fotograma está acotado: cada acorde solo mira los fotogramas de su tramo y de los dos vecinos, con búsqueda binaria.
