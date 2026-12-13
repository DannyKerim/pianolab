# Fase 6: Práctica guiada, validación y cuantificación

- **Estado:** completada
- **Modelo:** Opus 5.5 para el alineador, los modos de validación y la puntuación; Sonnet 5.5 para la interfaz del Escenario y del resumen
- **Referencia:** apartados 3.2, 4.3, 4.4 y 7 (Fase 6) de `docs/PLAN_DE_DESARROLLO.md`
- **Milestone:** `Fase 6: Práctica guiada`
- **Rama:** `fase-6/practica-guiada` (un único PR para toda la fase, con un commit por issue), o la que fije la sesión
- **Requisito previo:** el PR de la Fase 5 fusionado en `main`

## Objetivo

Tocar una canción completa con la guía de la app, elegir entre validación estricta o fluida, ver aciertos y fallos en tiempo real y obtener métricas útiles al terminar.

## Alcance

1. **Alineador** (núcleo puro) que empareja los acordes tocados con los esperados en tiempo real.
2. **Modos de validación** estricto, fluido y personalizado, sobre dos ejes (rigor armónico y temporal).
3. **Práctica por manos:** solo bajo, solo acorde y ambas.
4. **Cuantificación y puntuación** (precisión, puntualidad, tiempo de reacción, limpieza, racha y puntuación de 0 a 100).
5. **Marcador en vivo e indicación visual** en el carril, el teclado y un indicador de puntualidad.
6. **Rampa de tempo por pasadas** con umbral de precisión.
7. **Resumen de sesión** con mapa de calor, acordes a repasar y comparación con la anterior.
8. **Persistencia** de `PracticeSession` y `Attempt` y actualización de `ChordMastery`.

## Fuera de alcance

Progreso a largo plazo, retos y copia de seguridad (Fase 7).

## Lo que deja hecho la Fase 5

- **Canciones.** `src/core/song/` es el núcleo puro: `parseSong` (ChordPro, rejilla y acordes sobre la letra, siempre con errores por línea), `detectKey`/`resolveKey`/`analyzeSong` (tonalidad y grados), `transposeSong`/`transposeSource`, `planBand`, `Timeline` (pulsos a segundos con rampa), `loopOfSection`/`loopOfBars`, `searchSongs`. Los ADR 0013 a 0016 fijan las decisiones.
- **Escenario.** `StageState` (`src/state/stage.svelte.ts`) lleva la canción abierta, el transporte, el acorde actual (`currentIndex`) y el siguiente (`nextIndex`), `target`/`nextTarget` con las voces conducidas y el bajo escrito, `verdict` en vivo (`validate` contra `notes` de `InputHub`) y `expected`, que el componente pasa a `InputHub.expect`. Ya cuenta con `loops`, `beat` y `phase` para registrar intentos por compás.
- **Reloj.** `SongTransport` (`src/engines/band/`) programa clic y banda contra el reloj del audio y avisa de cada pulso (`BeatInfo`) con el pulso de la canción, la cuenta previa y las vueltas. `position()` da el pulso exacto. Para el modo estricto hará falta una pausa que sostenga el acorde sin cortar la banda: el transporte no la tiene todavía (ver "Decisiones abiertas").
- **Biblioteca.** Dexie va por la versión 5 (`songs`). La versión 6 es de las sesiones de práctica.
- **Rampa.** La rampa continua (`rampFromBpm`, `rampBeats`) ya existe; la de esta fase sube el tempo entre pasadas.

## Contratos

- El validador (`src/core/practice/validator.ts`) no sabe de dónde vienen las notas ni de qué canción; el alineador tampoco.
- Un intento es un acorde de la canción y una vuelta: `Attempt` guarda el índice del evento, el veredicto, la desviación en ms, las notas que faltan y sobran, y la fuente.
- Sin pantallas nuevas: el marcador, el modo y el resumen entran en el Escenario.
- La puntuación se documenta en un ADR con sus pesos antes de usarla en la interfaz.

## Criterios de aceptación

- [x] El alineador supera interpretaciones simuladas: perfectas, con retrasos, con acordes saltados, con acordes repetidos y con pérdida y recuperación (`tests/unit/aligner.test.ts`).
- [x] En modo estricto la banda espera sin cortes audibles: el transporte repite el acorde con el reloj continuo (`song-transport.test.ts`, `stage-practice.test.ts`, ADR 0026).
- [x] La puntuación de una sesión simulada coincide con el cálculo manual (`tests/unit/score.test.ts`, ADR 0027).
- [x] Con MIDI y con micrófono calibrado se puede tocar una canción de 4 acordes de principio a fin y obtener un resumen coherente. Comprobado con MIDI simulado (`stage-practice.test.ts`) y con el teclado del ordenador en el navegador (`tests/e2e/fase6.spec.ts`); el micrófono entra por el mismo `InputHub`. La prueba en el Android real queda en #89.

## Cómo arrancar

1. Comprueba que `main` contiene la Fase 5 (`git log --oneline origin/main` debe mostrar el squash "Fase 5: Canciones, banda fantasma y metrónomo").
2. Crea la rama de la fase desde `origin/main`.
3. Verifica el entorno: `npm run lint && npm run check && npm test`.
4. Cambia el **Estado** de este archivo a "en curso".
5. Empieza por el alineador (#55) y la puntuación (#58): el resto depende de ellos.

## Decisiones abiertas (registrar en ADR antes de implementar)

- **Modo estricto:** cómo espera la canción. Pausar el transporte (hay que añadir una pausa que conserve la posición y sostenga lo que suena) o mantener el pulso y repetir el compás en bucle hasta acertar.
- **Fórmula de la puntuación:** pesos de precisión, puntualidad, limpieza y racha, y cómo tratan los parciales.
- **Modelo de `PracticeSession` y `Attempt`:** un registro por sesión con los intentos dentro o tablas separadas (el resumen y el mapa de calor leen por compás).

## Al terminar

1. Criterios marcados y **Estado** en "en revisión".
2. `lint`, `check`, `test`, `build` y `test:e2e` en verde.
3. `CLAUDE.md` y README actualizados.
4. Crear `FASE_7.md` a partir del apartado 7 (Fase 7) del plan, con sus issues en el milestone `Fase 7: Progreso y pulido`.
5. Handoff en `docs/dev/handoff/` y prompt de arranque `docs/dev/prompts/fase-7.md`.
6. `npm version 0.6.0 --no-git-tag-version`, PR a `main` cerrando los issues, CI en verde, squash, milestone cerrado y fase activa de `CLAUDE.md` cambiada a la Fase 7.

## Issues

1. #55 Alineador de acordes tocados y esperados en tiempo real (Opus).
2. #56 Modos de validación estricto, fluido y personalizado (Opus).
3. #58 Cuantificación y puntuación de la sesión (Opus).
4. #57 Práctica por manos: solo bajo, solo acorde y ambas (Sonnet).
5. #59 Marcador en vivo e indicación visual de aciertos y fallos (Sonnet).
6. #60 Rampa de tempo por pasadas con umbral de precisión (Sonnet).
7. #62 Persistencia de PracticeSession y Attempt y actualización de ChordMastery (Sonnet).
8. #61 Resumen de sesión: mapa de calor y acordes a repasar (Sonnet).
