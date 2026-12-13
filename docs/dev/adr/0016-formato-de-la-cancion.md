# ADR 0016: Duración de los acordes y letra en la canción

- **Estado:** aceptada
- **Fecha:** 2026-10-22
- **Fase:** 5 (#45)

## Contexto

ChordPro pone los acordes dentro de la letra y no dice cuánto dura cada uno. La rejilla sí reparte el compás. El parser debe dar a todos los acordes una duración en pulsos para el carril y la banda, sin pedir al usuario que reescriba cifrados copiados de internet.

## Decisión

**Un acorde de ChordPro dura un compás.** Es la convención de casi todas las canciones de acordes con letra. La directiva propia `{chords_per_bar: n}` agrupa `n` acordes seguidos en un compás hasta que se cambie; `{chords_per_bar: 1}` lo restaura. La rejilla reparte el compás entre sus acordes: en partes iguales si caben en pulsos enteros, con el resto de pulsos para los primeros acordes (3 acordes en 4/4 duran 2, 1 y 1) y en fracciones iguales si hay más acordes que pulsos.

**Compás compuesto.** En `6/8`, `9/8` y `12/8` el pulso es la negra con puntillo (2, 3 y 4 pulsos por compás); el tempo cuenta esos pulsos. El resto usa el numerador.

**Letra.** El texto tras un acorde, hasta el siguiente, es la sílaba o frase de ese acorde. Lo que va antes del primer acorde de una línea es el arranque (`lead`) de la línea. Una línea de letra sin acordes continúa bajo el último acorde.

**Un único texto, dos formatos.** Un mismo archivo puede mezclar líneas de ChordPro, rejillas (`| C | Am |`, dentro de `{start_of_grid}` o sueltas) y directivas. Las secciones sin nombre toman el de su directiva (`verse` es "Verso", `chorus` es "Coro", `bridge` es "Puente") y una línea que termina en dos puntos o va entre corchetes solos abre una sección.

**Símbolos.** El parser reconoce raíces americanas y latinas, `m`, `min`, `-`, `maj7`, `M7`, `Δ`, `dim`, `°`, `ø`, `m7b5`, `aug`, `+`, `sus2`, `sus4`, `add9`, `7`, bajos con barra y `N.C.`. Las extensiones que el modelo no tiene (6, 9, 11, 13, alteraciones) se simplifican a la calidad más cercana y el acorde conserva el símbolo escrito (`symbol`) para mostrarlo.

**Tolerancia.** Nunca lanza. Un acorde desconocido es un aviso con su línea y queda como silencio; las directivas que no conoce se ignoran con aviso; el texto se recorta a 200 000 caracteres con un error.

## Alternativas descartadas

- **Repartir los acordes de una línea en los compases de la línea:** da duraciones distintas a canciones idénticas según cómo se corten los versos.
- **Duración escrita en el acorde (`[C:2]`):** no es ChordPro y rompe otros programas.

## Consecuencias

- Las canciones con dos acordes por compás necesitan `{chords_per_bar: 2}` o la rejilla.
- Las extensiones simplificadas se tocan como su calidad base, que es lo que valida el micrófono.
