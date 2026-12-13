# Fase 2: Armonía funcional, progresiones e inversiones

- **Estado:** completada
- **Modelo:** Sonnet 5.5; Haiku 5.5 para la barra de la ruta sugerida
- **Referencia:** apartados 2.3, 3.1, 4 y 7 (Fase 2) de `docs/PLAN_DE_DESARROLLO.md`
- **Milestone:** `Fase 2: Armonía funcional`
- **Rama:** `claude/fase-2-ejecucion-l98yoh` (fijada por la sesión; un único PR para toda la fase, con un commit por issue)
- **Requisito previo:** el PR de la Fase 1 fusionado en `main`

## Objetivo

Pasar del acorde aislado al acorde dentro de una tonalidad: grados, funciones con colores, progresiones famosas, inversiones y acordes de cuatro notas.

## Alcance

1. **Motor teórico ampliado** en `src/core/theory/`: tonalidades mayores y menores, siete acordes diatónicos con número romano y función; acordes 7, maj7, m7, m7b5, dim7, sus2, sus4, add9 y con bajo (slash). Los tipos actuales (`Triad`, `TriadQuality`) crecerán hacia un `Chord` general sin romper los contratos de la Fase 1.
2. **Selector de tonalidad y tira de tonalidad** con los siete acordes diatónicos, color por función (tokens `--pl-fn-*`) y círculo de quintas como popover alternativo dentro del Laboratorio.
3. **Panel Función** en las pestañas del Laboratorio: papel del acorde, resoluciones habituales y a dónde quiere ir.
4. **Biblioteca de progresiones** en `src/content/`: los 50 (I-vi-IV-V), pop (I-V-vi-IV), andaluza, ii-V-I, canon y blues de 12 compases; reproducción a tempo con el motor de audio, resaltado del acorde activo y transposición a cualquier tonalidad.
5. **Inversiones**: control deslizante y sugerencia de la inversión con menor movimiento de voces entre dos acordes.
6. **Modo Escuchar**: reto auditivo de calidad y de grado con la primera versión de `ChordMastery` (repetición espaciada, sistema Leitner) en Dexie.
7. **Ruta sugerida** (apartado 2.3) como barra de niveles.

## Fuera de alcance

MIDI y modo Tocar (Fase 3), micrófono (Fase 4), canciones (Fase 5).

## Contratos

- Nuevas tablas de Dexie solo con `this.version(2)` en `src/data/db.ts`; no se edita la versión 1.
- El motor de audio se amplía con reproducción a tempo sin cambiar la interfaz `AudioOut` existente (`prepare`, `load`, `noteOn`, `noteOff`, `playNote`, `playChord`, `stop`); el secuenciado vive fuera de ella.
- El Teclado sigue sin saber de teoría: las inversiones y la conducción de voces se traducen en notas y roles por props.
- Nada de pantallas nuevas: todo entra en el Laboratorio como modos y paneles.

## Criterios de aceptación

- [x] Las funciones y grados son correctos en las 24 tonalidades (pruebas unitarias en `tests/unit/theory-keys.test.ts`, con las 24 tablas escritas a mano).
- [x] Al tocar una progresión, el teclado muestra la conducción de voces con la inversión más cercana si está activada.
- [x] El reto auditivo registra aciertos en IndexedDB y prioriza lo fallado.
- [x] El usuario puede pasar de "explorar Am" a "Am como vi en Do mayor" a "tocar la progresión de los 50" sin salir del Laboratorio.
- [x] Funciona sin conexión, con teclado del PC y con lector de pantalla, y el color por función va siempre acompañado de texto o forma (palabra y glifo: ● tónica, ▲ subdominante, ■ dominante, ◆ relativo, ★ prestado).

## Cómo arrancar

1. Comprueba que `main` contiene la Fase 1 (`git log --oneline origin/main` debe mostrar el squash "Fase 1: Laboratorio de Acordes I").
2. Crea la rama `fase-2/armonia` desde `origin/main` (o la rama que fije la sesión).
3. Verifica el entorno: `npm run lint && npm run check && npm test`.
4. Cambia el **Estado** de este archivo a "en curso".

## Decisiones (resueltas)

- **Modelo de `Chord`** (ADR 0004): cómo generalizar `Triad` a acordes de cuatro notas e inversiones, y qué se hace con `ChordQuality` frente a `TriadQuality`.
- **Reloj de la progresión** (ADR 0005): `Tone.Transport` o temporizador propio, y cómo se cancela al cambiar de acorde.
- **Algoritmo de conducción de voces** (ADR 0006): coste mínimo por permutación de inversiones (pedir revisión puntual a Opus si no convence).

## Al terminar

1. Criterios marcados y **Estado** en "en revisión".
2. `lint`, `check`, `test`, `build` y `test:e2e` en verde.
3. `CLAUDE.md` y README actualizados.
4. Crear `FASE_3.md` a partir del apartado 7 (Fase 3) del plan, con sus issues en el milestone `Fase 3: MIDI y validación`.
5. Handoff en `docs/dev/handoff/` y prompt de arranque `docs/dev/prompts/fase-3.md`.
6. `npm version 0.2.0 --no-git-tag-version`, PR a `main` cerrando los issues, CI en verde, squash, milestone cerrado y fase activa de `CLAUDE.md` cambiada a la Fase 3.

## Issues

1. #8 Tonalidades, grados y funciones armónicas (Sonnet).
2. #9 Acordes ampliados: séptimas, sus, add9 y bajo (Sonnet).
3. #10 Inversiones y conducción de voces (Sonnet).
4. #11 Selector de tonalidad, tira de tonalidad y círculo de quintas (Sonnet).
5. #12 Panel Función (Sonnet).
6. #13 Biblioteca de progresiones y transposición (Sonnet).
7. #14 Modo Escuchar y ChordMastery (Sonnet).
8. #15 Ruta sugerida como barra de niveles (Haiku).

## Resultado

- Orden de los commits: #8, #9, #10, #11, #12, #13, #14, #15, uno por issue, más los tres ADR al principio.
- Las 24 tonalidades usan la ortografía Fa# mayor y Re# menor (ADR 0004); la progresión andaluza en Re# menor lleva un Do doble sostenido en el V, correcto en teoría.
- Los grados de modo menor se miden contra la escala menor natural (i, ii°, III, iv, v, VI, VII). El V mayor de la armónica se acepta como dominante y se marca como no diatónico.
- Los números romanos de una progresión se miden contra la tonalidad activa. Una progresión escrita en otro modo suena con las notas de la relativa.
- `ChordMastery` (Dexie v2) usa `id` como símbolo normalizado: `quality:<calidad>:<white|all>`, `degree:<modo>:<grado>` y `skill:<habilidad>`. El nivel 8 de la ruta no se mide todavía (dominantes secundarias y prestados).
