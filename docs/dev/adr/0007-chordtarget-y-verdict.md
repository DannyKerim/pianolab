# ADR 0007: Forma de `ChordTarget` y `Verdict`

- **Estado:** aceptada
- **Fecha:** 2026-10-22
- **Fase:** 3

## Contexto

El validador de la Fase 3 lo usarán la entrada MIDI ahora y el micrófono en la Fase 4. Tiene que ser una función pura sobre un acorde esperado y unas notas, sin saber de dónde vienen. El plan (apartado 5.5) pide tres tolerancias configurables: inversión, octava y duplicaciones (tocar la raíz con las dos manos no es un error).

## Decisión

**`ChordTarget`** contiene el `Chord` de `src/core/theory/`, una `inversion` opcional (la que se pide) y un `midi` opcional con la disposición exacta que se espera. Sin `midi`, el validador usa `voiceChord(chord, inversion ?? 0)` más el bajo si lo hay.

**Opciones (`ValidationOptions`).** Tres campos, todos con el valor permisivo por defecto:

| Opción       | `any` (defecto)                                                | Estricto                                                                        |
| ------------ | -------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| `octave`     | Compara clases de nota: un Mi en cualquier octava vale.        | `exact`: compara notas MIDI contra la disposición esperada.                     |
| `duplicates` | `allow`: la misma clase de nota en varias octavas es correcta. | `strict`: solo cuenta la nota más grave de cada clase; las demás son sobrantes. |
| `inversion`  | `any`: cualquier orden de las notas.                           | `exact`: la nota más grave debe ser la del bajo de la inversión pedida.         |

**Bajo del acorde.** Si el acorde lleva bajo (`C/E`), la nota más grave debe ser ese bajo siempre, sea cual sea la opción de inversión, porque forma parte del símbolo. Si el bajo no es una nota del acorde (`C/D`), se exige igualmente y cuenta como nota requerida.

**`Verdict`** devuelve `status`, `correct` (notas tocadas que valen), `missing` (clases de nota que faltan, con nombre, papel y la tecla donde se esperan), `extra` (notas tocadas que sobran, con motivo `foreign` o `duplicate`), `bass` (`ok`, `wrong` o `none`) y `requiredCount`. Tres estados con contenido más `empty` cuando no se toca nada:

- `ok`: no falta nada, no sobra nada y el bajo es el esperado.
- `error`: no hay ninguna nota correcta, o sobran más notas de las que acierta.
- `partial`: todo lo demás (acordes incompletos, una nota extra, bajo equivocado).

El estado `partial` es deliberadamente generoso: durante la práctica el veredicto se muestra en vivo y una sola nota correcta ya es progreso.

**Ventana temporal.** `validateWindow(target, frames, window, options)` evalúa una corriente de notas con marca de tiempo dentro de `[from, to]` y devuelve el mejor veredicto, el instante en que se alcanzó y la desviación respecto a `from`. Un fotograma que solo suelta notas (`onset` falso) cuenta únicamente si da acierto, para que levantar el acorde anterior no se tome por un intento del siguiente. El modo Tocar lo usa para las progresiones con metrónomo.

## Alternativas descartadas

- **Veredicto binario (acierto o fallo):** no sirve para pintar notas correctas, faltantes y sobrantes ni para el progreso en vivo.
- **Comparar solo por clases de nota y dejar la octava al Teclado:** el modo exacto, que pide el plan, necesita la disposición.
- **Que el validador consuma `ChordFrame`:** acoplaría el núcleo a `src/engines/input/`. El núcleo recibe notas MIDI y, en `validateWindow`, pares `{ t, notes }`.

## Consecuencias

- Todo vive en `src/core/practice/validator.ts` y no usa APIs del navegador.
- La Fase 4 puede alimentarlo con las notas estimadas del micrófono sin cambios.
- La tabla de casos de especificación (`tests/unit/validator-cases.ts`) es la fuente de las pruebas.
