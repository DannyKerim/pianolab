# Fase 7: Progreso, retos y pulido para la 1.0

- **Estado:** completada (`v1.0.0`; quedan al usuario las medidas en el Android real, la prueba con TalkBack y las etiquetas, ver el issue #89)
- **Modelo:** Haiku 5.5 para tareas acotadas (accesibilidad, bienvenida, guía); Sonnet 5.5 para la integración (dominio, objetivo, historial, copia de seguridad, bundle y release)
- **Referencia:** apartados 3.4, 4.6, 6.4, 7 (Fase 7) y 9.3 de `docs/PLAN_DE_DESARROLLO.md`
- **Milestone:** `Fase 7: Progreso y pulido`
- **Rama:** `fase-7/progreso-y-pulido` (un único PR para toda la fase, con un commit por issue), o la que fije la sesión
- **Requisito previo:** el PR de la Fase 6 fusionado en `main`

## Objetivo

Cerrar el producto: progreso visible en contexto, motivación ligera, rendimiento, accesibilidad, respaldo de datos y una release limpia (`v1.0.0`).

## Alcance

1. **Indicadores de dominio** en el Laboratorio (nivel por acorde y por nivel de la ruta).
2. **Objetivo de sesión** (20 minutos por defecto) y **racha de días**, con recordatorio opcional por notificación local.
3. **Historial por canción** (evolución de la puntuación) en el panel de la canción.
4. **Exportar e importar** todos los datos en JSON versionado, con validación y opción de fusionar o reemplazar.
5. **Accesibilidad**: auditoría con axe y prueba manual con lector de pantalla.
6. **Optimización**: división de código, carga diferida del motor de escucha y de los samples, presupuesto de bundle.
7. **Bienvenida de primer uso** (tema, notación, ¿tienes MIDI?).
8. **Guía de usuario** en `docs/usuario/`.
9. **Limpieza para release** (apartado 9.3) y publicación de la `v1.0.0`.

## Fuera de alcance

Todo lo nuevo que surja va a la Fase 8 (experimental) o a issues sin milestone.

## Lo que deja hecho la Fase 6

- **Práctica guiada.** `src/core/practice/` suma el alineador (`FollowAligner`, `WaitAligner`, ADR 0025), los modos de validación (`modes.ts`, ADR 0026), la práctica por manos (`parts.ts`), la puntuación (`scoreSession`, ADR 0027), la rampa por pasadas (`ramp.ts`) y el resumen (`session.ts`: mapa de calor, acordes a repasar, comparación, respuestas para `ChordMastery`).
- **Escenario.** `StageState` registra los intentos de cada sesión (`attempts`), su puntuación en vivo (`metrics`), las marcas del carril (`marks`), la espera del modo estricto (`waiting`, `SongTransport.setHold`) y la sesión terminada (`session`, `previousSession`). `StageScore` y `SessionSummary` son el marcador y el resumen.
- **Datos.** Dexie va por la versión 6: `practiceSessions` (índice `[songId+startedAt]`) y `practiceAttempts` (ADR 0028). `createPracticeRepo` ya tiene `bySong` y `previous` para el historial por canción. Las preferencias de práctica viven en `settings.stagePractice`.
- **Dominio.** El Escenario responde una vez por acorde y sesión con ids `chord:<símbolo americano>` y tipo `chord`; Escuchar usa `quality:` y `degree:`. Los indicadores de dominio deben leer los tres tipos.
- **Laboratorio.** El modo Tocar acepta un acorde por la dirección (`#/laboratorio/tocar?acorde=Am`, `router.practiceChord`) y lo practica en bucle (`PlayState.practice`).

## Contratos

- La copia de seguridad incluye todas las tablas de Dexie (de la 1 a la 6) y los ajustes; la importación nunca deja la base a medias (una transacción).
- Las notificaciones y el permiso se piden solo al activar el recordatorio.
- Sin pantallas nuevas: el historial va en el panel de la canción, el objetivo y la racha en las superficies existentes, la bienvenida es un diálogo.
- Los colores solo desde los tokens; el estado nunca solo con color.

## Criterios de aceptación

- [x] Lighthouse 90 o más en rendimiento, accesibilidad, buenas prácticas y PWA (medido en local con Lighthouse 12: 94, 100 y 100; la categoría PWA ya no existe en esa versión y la instalabilidad se comprobó a mano).
- [x] Bundle inicial por debajo de 300 KB comprimido, sin contar samples (169 KB, `npm run budget`).
- [x] Exportar en un dispositivo e importar en otro restaura todo el estado (probado entre dos bases distintas, `tests/unit/backup.test.ts`).
- [x] Checklist de release del apartado 9.3 completado en lo que alcanza a un agente; lo demás (etiquetas, rama de archivo, medidas en el Android real, visibilidad del repositorio) lo hace el usuario.

## Cómo arrancar

1. Comprueba que `main` contiene la Fase 6 (`git log --oneline origin/main` debe mostrar el squash "Fase 6: Práctica guiada").
2. Crea la rama de la fase desde `origin/main`.
3. Verifica el entorno: `npm run lint && npm run check && npm test`.
4. Cambia el **Estado** de este archivo a "en curso".
5. Empieza por la copia de seguridad (#84) y el historial (#83): fijan cómo se leen los datos de las fases anteriores.

## Decisiones abiertas (registrar en ADR antes de implementar)

- **Formato de la copia de seguridad:** un JSON con todas las tablas y una versión de esquema, o un archivo por tabla; cómo se migra un respaldo de una versión anterior y qué gana al fusionar.
- **Recordatorio:** notificación programada por el service worker (Notification Triggers no está en Chrome estable) o aviso al abrir la app.
- **Presupuesto de bundle:** qué se comprueba en local y con qué herramienta (no hay CI, ADR 0030).

## Al terminar

1. Criterios marcados y **Estado** en "en revisión".
2. `lint`, `check`, `test`, `build` y `test:e2e` en verde en local.
3. `CLAUDE.md` y README actualizados (la limpieza del 9.3 los deja en su forma final).
4. Handoff final en `docs/dev/handoff/` (antes de archivarlas).
5. `npm version 1.0.0 --no-git-tag-version`, PR a `main` cerrando los issues, verificación local en verde, squash y milestone cerrado. La etiqueta `v1.0.0` la crea el usuario desde su equipo si la quiere.

## Issues

1. #84 Exportar e importar todos los datos en JSON versionado (Sonnet).
2. #83 Historial de puntuaciones por canción (Sonnet).
3. #81 Indicadores de dominio en el Laboratorio (Sonnet).
4. #82 Objetivo de sesión y racha de días de práctica (Sonnet).
5. #87 Bienvenida de primer uso (Haiku).
6. #86 Optimización del bundle y carga diferida (Sonnet).
7. #85 Revisión de accesibilidad con axe y lector de pantalla (Haiku).
8. #88 Guía de usuario en docs/usuario (Haiku).
9. #89 Limpieza para release y publicación de la v1.0.0 (Sonnet).
