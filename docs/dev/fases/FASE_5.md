# Fase 5: Canciones, banda fantasma y metrónomo

- **Estado:** completada
- **Modelo:** Sonnet 5.5; Haiku 5.5 para el corpus de canciones; Opus 5.5 para el metrónomo de precisión de muestra
- **Referencia:** apartados 3.2, 4.4 y 7 (Fase 5) de `docs/PLAN_DE_DESARROLLO.md`
- **Milestone:** `Fase 5: Canciones`
- **Rama:** `fase-5/canciones` (un único PR para toda la fase, con un commit por issue), o la que fije la sesión
- **Requisito previo:** el PR de la Fase 4 fusionado en `main`

## Objetivo

El usuario sube o pega una canción en cifrado de acordes y la ve en el Escenario con su carril, letra, análisis armónico y acompañamiento.

## Alcance

1. **Parser** en el núcleo puro (`src/core/song/`): ChordPro y rejilla de compases (ejemplo en el apartado 7 del plan).
2. **Corpus** de 20 canciones propias o de dominio público en ambos formatos.
3. **Importación** de archivo (`.cho`, `.chopro`, `.txt`), pegado y editor con vista previa y errores por línea.
4. **Tonalidad** detectada si no se indica, grados y colores de función en el carril.
5. **Transposición** con opción de guardar la versión transportada.
6. **Escenario** con carril, letra sincronizada, teclado guía y anticipación del acorde siguiente.
7. **Banda fantasma** con Tone.js: bajo, batería y pad en cuatro estilos, volumen por pista.
8. **Metrónomo** con acento, cuenta previa y rampa de tempo, en el reloj del `AudioContext`.
9. **Bucle A-B** y **biblioteca local** con búsqueda.

## Fuera de alcance

Práctica guiada con puntuación por canción y modos de juego (Fase 6), progreso y copia de seguridad (Fase 7).

## Lo que deja hecho la Fase 4

- Micrófono como `InputSource` (`src/engines/input/mic.ts`): el Escenario solo tiene que llamar a `InputHub.expect([acorde])` con el acorde que se espera; sin eso, el micrófono reconoce libremente.
- `ReferenceTap` (`src/engines/audio-out/reference-tap.ts`) y `AudioOut.duck`: la banda debe sonar por el bus del piano de `ToneAudioOut` (el que atenúa `duck`) y pasar por el tap para que el micrófono la reste (ADR 0012). `bandBench` en `tests/helpers/listen-bench.ts` mide los falsos aciertos con banda.
- `CalibrationProfile` y los ajustes de escucha (sensibilidad, ventana temporal, rango, latencia, auriculares). La ventana temporal (`settings.timingWindowMs`) es el adelanto aceptado en `validateWindow`.
- Dexie va por la versión 4 (`calibrationProfiles`, `labelledTakes`): la biblioteca de canciones entra con `this.version(5)`.

## Contratos

- El parser es puro y tolerante: nunca lanza con texto del usuario; devuelve la canción y una lista de errores con línea y mensaje.
- `ChordEvent` usa el `Chord` de `src/core/theory/` (ADR 0004) y duraciones en pulsos.
- El texto original se guarda tal cual para poder reeditarlo (apartado 4.4).
- No hay pantallas nuevas: el editor, la biblioteca y la banda entran en el Escenario y en Ajustes.
- La app no incluye canciones con derechos de autor; las del usuario se quedan en su dispositivo.

## Criterios de aceptación

- [x] El parser procesa correctamente un conjunto de al menos 20 canciones de prueba en ambos formatos.
- [x] La banda y el carril permanecen sincronizados durante 5 minutos sin deriva perceptible.
- [x] Transportar actualiza carril, teclado y grados de forma coherente.
- [x] El editor señala errores de sintaxis con número de línea y no pierde el texto.
- [x] Con micrófono y banda por altavoz, los falsos aciertos siguen por debajo del 5 %.

## Cómo arrancar

1. Comprueba que `main` contiene la Fase 4 (`git log --oneline origin/main` debe mostrar el squash "Fase 4: Escucha por micrófono").
2. Crea la rama de la fase desde `origin/main`.
3. Verifica el entorno: `npm run lint && npm run check && npm test`.
4. Cambia el **Estado** de este archivo a "en curso".
5. Empieza por el corpus (#46) y el parser (#45): el resto depende de ellos.

## Decisiones abiertas (registrar en ADR antes de implementar)

- **Reloj de la banda y el metrónomo:** `Tone.Transport` frente a programar con `AudioContext.currentTime` directamente; cómo convive con el secuenciador del ADR 0005.
- **Modelo de `Song` en Dexie:** canción y versiones transportadas como registros separados o como uno con variantes.
- **Formato de los estilos de la banda:** patrones en código o en datos (`src/content/`).

## Al terminar

1. Criterios marcados y **Estado** en "en revisión".
2. `lint`, `check`, `test`, `build` y `test:e2e` en verde.
3. `CLAUDE.md` y README actualizados.
4. Crear `FASE_6.md` a partir del apartado 7 (Fase 6) del plan, con sus issues en el milestone `Fase 6: Práctica guiada`.
5. Handoff en `docs/dev/handoff/` y prompt de arranque `docs/dev/prompts/fase-6.md`.
6. `npm version 0.5.0 --no-git-tag-version`, PR a `main` cerrando los issues, CI en verde, squash, milestone cerrado y fase activa de `CLAUDE.md` cambiada a la Fase 6.

## Issues

1. #46 Corpus de 20 canciones de prueba en ambos formatos (Haiku).
2. #45 Parser de canciones: ChordPro y rejilla de compases (Sonnet).
3. #47 Importar, pegar y editar canciones con vista previa (Sonnet).
4. #48 Tonalidad, grados y colores de función en el carril (Sonnet).
5. #49 Transposición de la canción (Sonnet).
6. #50 Escenario: carril, letra sincronizada, teclado guía y anticipación (Sonnet).
7. #52 Metrónomo de precisión de muestra y sincronía sin deriva (Opus).
8. #51 Banda fantasma con Tone.js (Sonnet).
9. #53 Bucle A-B y biblioteca local de canciones (Sonnet).
