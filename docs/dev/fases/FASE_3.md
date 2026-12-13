# Fase 3: Entrada MIDI y primer bucle de validación

- **Estado:** completada
- **Modelo:** Sonnet 5.5; Haiku 5.5 para la batería de pruebas del validador
- **Referencia:** apartados 4.3, 5.3, 3.1 y 7 (Fase 3) de `docs/PLAN_DE_DESARROLLO.md`
- **Milestone:** `Fase 3: MIDI y validación`
- **Rama:** `claude/nice-meitner-nhtxh2` (fijada por la sesión; un único PR para toda la fase, con un commit por issue)
- **Requisito previo:** el PR de la Fase 2 fusionado en `main`

## Objetivo

Validar acordes de forma exacta cuando hay un piano digital conectado y dejar construido el validador que luego usará el micrófono.

## Alcance

1. **Interfaz `InputSource` y evento `ChordFrame`** (apartado 4.3), en `src/engines/input/`. Fuentes de toque y de teclado del ordenador sobre la misma interfaz, y una fuente simulada para pruebas.
2. **Web MIDI**: selección de dispositivo, reconexión automática, velocidad y pedal de sustain. Sin Web MIDI (Safari) el selector se oculta y se explica por qué.
3. **Validador** (núcleo puro, `src/core/practice/`): compara las notas tocadas con un `ChordTarget` y devuelve un `Verdict` con notas correctas, faltantes y sobrantes, tolerando octavas y duplicaciones según la configuración.
4. **Modo Tocar** del Laboratorio (hoy deshabilitado): la app pide un acorde o una progresión con metrónomo; el teclado pinta lo correcto, lo que falta y lo que sobra, con icono además del color.
5. **Grabación opcional de sesiones MIDI** en Dexie (`this.version(3)`), para usarlas como datos de prueba.

## Fuera de alcance

Micrófono y calibración (Fase 4), canciones y banda fantasma (Fase 5).

## Contratos

- El validador es una función pura sobre `ChordTarget` y notas; no sabe de dónde vienen.
- Las entradas emiten `ChordFrame` (`t`, `source`, `notes`, `chroma`, `confidence`, `onset`); MIDI tiene prioridad sobre el micrófono.
- El Teclado sigue sin saber de teoría: el modo Tocar traduce el veredicto a roles y marcas por props (puede hacer falta un rol visual nuevo y un token de color en `src/ui/theme/tokens.css`).
- Los estados ok, parcial y error ya tienen tokens (`--pl-ok`, `--pl-partial`, `--pl-error`). Nunca se comunica el estado solo con color.
- El secuenciador de la Fase 2 (`src/engines/sequencer/`) sirve para el metrónomo del modo Tocar; si hace falta precisión de muestra se redacta un ADR que lo sustituya detrás de la misma interfaz (ver ADR 0005).
- Cambios de esquema de Dexie solo con una versión nueva en `src/data/db.ts` (la 2 ya existe con `chordMastery`).

## Criterios de aceptación

- [x] Con un teclado MIDI, el veredicto aparece en menos de 30 ms (prueba unitaria de `PlayState` y prueba E2E con un MIDI simulado que mide de la nota al cambio del DOM).
- [x] El validador tiene pruebas con secuencias simuladas que cubren inversiones, duplicaciones, notas extra y acordes incompletos (`tests/unit/validator-battery.test.ts`, a partir de la tabla `tests/unit/validator-cases.ts`).
- [x] El modo Tocar funciona también con el teclado del ordenador (para probar sin piano).
- [x] Sin Web MIDI el selector se oculta y se explica por qué.
- [x] Todo es usable por teclado y con lector de pantalla; el veredicto lleva icono o texto además de color.

## Cómo arrancar

1. Comprueba que `main` contiene la Fase 2 (`git log --oneline origin/main` debe mostrar el squash "Fase 2: Armonía funcional").
2. Crea la rama de la fase desde `origin/main`.
3. Verifica el entorno: `npm run lint && npm run check && npm test`.
4. Cambia el **Estado** de este archivo a "en curso".

## Decisiones abiertas (resueltas)

- **Forma de `ChordTarget` y `Verdict`:** resuelta en el ADR 0007.
- **Reloj de las entradas:** resuelta en el ADR 0008 (`t` en la línea de `performance.now()`).

## Al terminar

1. Criterios marcados y **Estado** en "en revisión".
2. `lint`, `check`, `test`, `build` y `test:e2e` en verde.
3. `CLAUDE.md` y README actualizados.
4. Crear `FASE_4.md` a partir del apartado 7 (Fase 4) del plan, con sus issues en el milestone `Fase 4: Escucha por micrófono`.
5. Handoff en `docs/dev/handoff/` y prompt de arranque `docs/dev/prompts/fase-4.md`.
6. `npm version 0.3.0 --no-git-tag-version`, PR a `main` cerrando los issues, CI en verde, squash, milestone cerrado y fase activa de `CLAUDE.md` cambiada a la Fase 4.

## Issues

1. #18 Interfaz InputSource y evento ChordFrame (Sonnet).
2. #19 Fuente Web MIDI (Sonnet).
3. #20 Validador de acordes (Sonnet).
4. #21 Batería de pruebas del validador (Haiku).
5. #22 Laboratorio, modo Tocar (Sonnet). Depende de los anteriores.
6. #23 Grabación de sesiones MIDI (Sonnet).
