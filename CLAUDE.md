# PianoLab: contexto para agentes

PWA personal para aprender piano con acordes, basada en los principios didácticos de Musihacks. Funciona en Chrome Android y navegadores de escritorio, sin conexión y con datos solo en el dispositivo.

Este archivo es un índice. El plan completo está en `docs/PLAN_DE_DESARROLLO.md`; no dupliques aquí lo que ya está allí.

## Antes de empezar una tarea

1. Lee el apartado del plan que afecte a la tarea (`docs/PLAN_DE_DESARROLLO.md`) y, si existe, la especificación de su fase en `docs/dev/fases/` (todas están completadas; son contexto histórico).
2. Revisa los ADR de `docs/dev/adr/` que afecten a los módulos que vas a tocar.
3. Si hay una nota de traspaso en `docs/dev/handoff/`, léela: recoge lo que quedó pendiente.
4. En sesiones cloud, el hook `.claude/hooks/session-start.sh` ya instaló las dependencias. Si `node_modules` no existe, ejecuta `npm install`.

La versión 1.0 está publicada en https://pianolab-dzb.pages.dev (ADR 0034). Lo siguiente es la Fase 8 (experimental, apartado 7 del plan): solo arranca si el usuario lo pide y cada idea empieza con un ADR. Pregunta solo si hay una decisión de producto que no esté resuelta en el plan.

## Sin servicios con cuota ni de pago (obligatorio)

El repositorio es público (ADR 0035), pero no usa nada de GitHub que consuma un plan o una cuota, aunque sea la gratuita (ADR 0030):

- **Sin GitHub Actions:** no hay `.github/workflows/` y no se crean workflows. Los workflows del repositorio están desactivados.
- **Sin GitHub Pages, Codespaces, Copilot, Dependabot, Packages, LFS ni artefactos.**
- No crees ni relances ejecuciones de workflows, ni actives nada en los ajustes del repositorio.

Única excepción: la publicación manual de `dist/` en Cloudflare Pages (plan gratuito, subida directa con wrangler y sin integración con GitHub), que el usuario ejecuta desde su equipo con `npm run deploy`. Complementa al ADR 0030 y se documenta en el [ADR 0034](docs/dev/adr/0034-publicacion-en-cloudflare-pages.md). Las sesiones cloud no publican: el login de wrangler abre el navegador del usuario y la red de esas sesiones no llega a Cloudflare.

Issues, pull requests, etiquetas y milestones sí se usan: forman parte de cualquier repositorio y no consumen cuota.

## Flujo de entrega (obligatorio)

El usuario **no interviene en GitHub**: no revisa, no aprueba ni fusiona. El agente hace todo el ciclo con git convencional y todo trabajo termina fusionado en `main`. La verificación es **local**: no hay CI.

1. `git checkout main && git pull origin main` y crea la rama `fase-N/<tema-corto>` (o la que fije la sesión).
2. Commits con Conventional Commits.
3. Antes de subir, en local y en verde: `npm run lint`, `npm run check`, `npm test`, `npm run build`, `npm run budget` y `npm run test:e2e`. En sesiones cloud el hook de inicio exporta `PW_CHROMIUM_PATH` para que los E2E usen el Chromium preinstalado; si no está, ejecuta `PW_CHROMIUM_PATH=/opt/pw-browsers/chromium npm run test:e2e`. Si algo falla, corrige antes de subir; nunca subas ni fusiones en rojo.
4. `git push -u origin <rama>`.
5. Abre el PR con la plantilla `.github/pull_request_template.md` rellenada, enlazando los issues (`Cierra #N`), con las etiquetas de fase, tipo y modelo y con el resultado de la verificación local. En sesiones cloud `gh pr create` falla porque GraphQL no está disponible: usa la API REST (`gh api -X POST repos/DannyKerim/pianolab/pulls` y después `.../issues/<n>/labels`). Lo mismo para crear issues.
6. Fusiona con squash por REST: `gh api -X PUT repos/DannyKerim/pianolab/pulls/<n>/merge -f merge_method=squash`. Después `git checkout main && git pull origin main` y borra la rama local. El proxy de las sesiones cloud no deja borrar ramas remotas: quedan en GitHub hasta que el usuario las borre.
7. Si el PR cierra una versión: dentro del mismo PR sube la versión con `npm version X.Y.Z --no-git-tag-version`, actualiza `CHANGELOG.md` y cierra el milestone (`gh api -X PATCH repos/DannyKerim/pianolab/milestones/<n> -f state=closed`). La etiqueta `vX.Y.Z` es opcional y la crea el usuario desde su equipo (`git tag vX.Y.Z && git push origin vX.Y.Z`): el proxy de las sesiones cloud no deja crear etiquetas ni releases.

El proxy de las sesiones cloud también bloquea proteger ramas y cambiar ajustes del repositorio. No lo intentes.

## Comandos

| Comando                             | Para qué                                                |
| ----------------------------------- | ------------------------------------------------------- |
| `npm run dev`                       | Servidor de desarrollo                                  |
| `npm run build` / `npm run preview` | Build de producción y servirlo en local                 |
| `npm run budget`                    | Presupuesto del bundle inicial (300 KB gzip, ADR 0033)  |
| `npm run deploy`                    | Compila, comprueba el presupuesto y publica (ADR 0034)  |
| `npm run lint`                      | ESLint y Prettier en modo comprobación                  |
| `npm run format`                    | Formatea todo con Prettier                              |
| `npm run check`                     | `svelte-check` (tipos de TS y Svelte)                   |
| `npm test`                          | Pruebas unitarias con Vitest (jsdom + fake-indexeddb)   |
| `npm run test:e2e`                  | Playwright y axe contra el build (escritorio y Pixel 7) |
| `npm run icons`                     | Regenera los iconos PWA desde `public/icon.svg`         |
| `npx jiti scripts/listen-spike.ts`  | Repite el spike del detector por micrófono (ADR 0009)   |

Todo PR debe pasar en local `lint`, `check`, `test`, `build`, `budget` y `test:e2e` antes de subirse.

## Stack

TypeScript estricto, Vite 8, Svelte 5 (runes), Tailwind CSS v4, vite-plugin-pwa (Workbox, `registerType: 'prompt'`), Dexie 4. Tonal.js y Tone.js (F1, Tone se carga bajo demanda). Web MIDI (F3). Micrófono con AudioWorklet y Worker unidos por `MessageChannel` (F4, ADR 0009 a 0012). El secuenciador de progresiones (F2) usa un temporizador propio (ADR 0005). Las canciones (F5) suenan con `SongTransport`, que programa contra `AudioContext.currentTime` (ADR 0013); en el modo estricto (F6) espera repitiendo el acorde con `setHold` (ADR 0026). La práctica guiada (F6) alinea lo tocado con el alineador del núcleo (ADR 0025) y puntúa con `scoreSession` (ADR 0027). Las partes por mano admiten figuras (arpegios, patrones y notas sueltas) y la vista en pentagrama es un SVG propio sin dependencias (ADR 0029). La copia de seguridad es un JSON versionado de las nueve tablas de Dexie, con validación previa y fusión o reemplazo en una transacción (ADR 0031). El objetivo diario y la racha salen de la tabla `practiceDays` y el recordatorio avisa al abrir la app (ADR 0032). Cada superficie se carga bajo demanda, Tone.js se prepara con el primer gesto y el bundle inicial se vigila con `npm run budget` (ADR 0033). Versiones fijadas por compatibilidad: TypeScript `~6.0` (límite de typescript-eslint y svelte-check) y `@playwright/test` `1.56.1` (coincide con el Chromium preinstalado en las sesiones cloud).

## Mapa de carpetas

| Ruta                        | Contenido                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/core/`                 | Núcleo puro: teoría (`theory/`), práctica (`practice/`: Leitner, preguntas auditivas, validador, alineador, modos, manos, puntuación, rampa por pasadas, resumen de sesión, historial, dominio, objetivo y racha), copia de seguridad (`backup/`: formato, validación y migraciones), escucha (`listen/`: FFT, cromagrama, comparador, calibración, tomas), canciones (`song/`: parser, figuras, tonalidad, transposición, banda, línea de tiempo, bucle, búsqueda), partitura (`notation/`: duraciones, ortografía y disposición del pentagrama). **Sin DOM ni APIs del navegador.** |
| `src/engines/`              | Motores con E/S: audio de salida (F1, con `ReferenceTap`), secuenciador (F2), entradas `InputSource` en `input/` (toque, teclado, MIDI, micrófono, simulada), captura en `listen/`, transporte de canción y metrónomo en `band/`.                                                                                                                                                                                                                                                                                                                                                     |
| `src/data/`                 | Dexie (`db.ts`, versión 7), repositorios (incluye `songs-repo.ts`, `practice-repo.ts`, `days-repo.ts` y `backup-repo.ts`), persistencia                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `src/state/`                | Estado global con runes (`*.svelte.ts`): router por hash, ajustes, audio, dominio, progreso (objetivo y racha), copia de seguridad                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `src/ui/components/`        | Componentes reutilizables                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `src/ui/surfaces/`          | Las tres superficies: `Laboratorio`, `Escenario`, `Ajustes`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `src/ui/theme/`             | Tokens CSS y lógica de tema                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `src/content/`              | Catálogos de contenido: sensaciones (F1), funciones, progresiones y ruta (F2), estilos de la banda y canciones de ejemplo (F5).                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `tests/unit/`, `tests/e2e/` | Vitest, Playwright y axe-core; `tests/fixtures/audio/` tiene los samples a 16 kHz y las tomas etiquetadas del detector; `tests/fixtures/songs/` el corpus de 20 canciones con `expected.json`                                                                                                                                                                                                                                                                                                                                                                                         |
| `public/samples/piano/`     | Samples de piano (CC BY 3.0, ver ADR 0003); fuera del precache                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `docs/usuario/`             | Guía de usuario con capturas en claro y oscuro (`scripts/capture-screenshots.ts` las regenera)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `docs/dev/`                 | Documentación operativa para agentes (ver abajo)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |

## Reglas de arquitectura

- El núcleo (`src/core/`) no importa nada de `src/ui`, `src/engines`, `src/state` ni APIs del navegador. Se prueba sin DOM.
- La app tiene **dos superficies y una hoja de ajustes**. No añadas pantallas nuevas: añade modos o paneles dentro de las existentes.
- Todas las entradas (toque, teclado del PC, MIDI, micrófono) implementan una misma interfaz `InputSource` y emiten `ChordFrame` (apartado 4.3 del plan, ADR 0008 para el reloj). El validador (`src/core/practice/validator.ts`, ADR 0007) no sabe de dónde vienen las notas.
- La banda y el metrónomo se programan con `SongTransport` contra el reloj del audio, salen por el bus del piano (el que atenúa `AudioOut.duck`) y avisan de sus notas por `ReferenceTap` (ADR 0012 y 0013). Las canciones del usuario se guardan solo en su dispositivo; el repositorio no incluye canciones con derechos de autor.
- Los colores salen siempre de los tokens de `src/ui/theme/tokens.css` vía las utilidades de Tailwind (`bg-surface`, `text-muted`, `text-accent`...). Nada de colores sueltos en componentes. La mano derecha es naranja y la izquierda cian (`--pl-hand-*`, con `-ink` para texto); el pentagrama usa `--pl-staff-*`.
- Rendimiento: las superficies, Ajustes y la bienvenida se cargan con `import()` desde `App.svelte`; Tone.js y los samples los prepara `warmUpAudio` (primer gesto o idle). No importes Tone ni el motor de escucha desde el arranque: `npm run budget` falla si un trozo diferido entra en el grupo inicial (ADR 0033).
- Los permisos (micrófono, MIDI, notificaciones) se piden solo con un gesto del usuario: MIDI conecta solo si el navegador ya lo concedió o si `settings.hasMidi`, y en otro caso espera al botón Conectar.
- Las tablas de Dexie viajan en la copia de seguridad: una tabla nueva se añade a `BACKUP_TABLES`, a su validador y a su regla de fusión (ADR 0031).
- Cambios de esquema de Dexie: nuevo `this.version(n)` en `src/data/db.ts`; nunca se edita una versión publicada.
- El tema se pinta antes de cargar la app con el script inline de `index.html`; si cambias la lógica de `src/ui/theme/theme.ts`, actualiza ese script y `THEME_COLORS`.
- Navegación por hash (`#/laboratorio`, `#/escenario`) para que funcione en cualquier servidor estático sin configuración. Los modos del Laboratorio son subrutas (`#/laboratorio/escuchar`) y se eligen en el menú lateral, bajo Laboratorio; en móvil, en un selector dentro de la página.

## Convenciones

- Identificadores de código (variables, funciones, archivos) en inglés; textos de UI, documentación y comentarios en español.
- Comentarios solo donde el porqué no es evidente.
- Accesibilidad: todo usable por teclado, nunca comunicar estado solo con color, respetar `prefers-reduced-motion`.
- `console.log` prohibido (ESLint lo bloquea). Los TODO se convierten en issues de GitHub.
- Commits: Conventional Commits en español (`feat: añade teclado interactivo`). Merge por squash.
- Ramas: `fase-N/<tema-corto>` (o la que fije la sesión). Etiqueta `vX.Y.Z` al cerrar cada versión.
- Estilo de redacción en español: sin raya (—) para incisos, sin el carácter de sección, sin muletillas ni adjetivos inflados.

## Documentación para agentes

| Ubicación                                    | Qué es                                  | Cuándo se escribe                                 |
| -------------------------------------------- | --------------------------------------- | ------------------------------------------------- |
| `docs/dev/fases/FASE_N.md`                   | Especificación y estado de cada fase    | Al iniciar la fase; se actualiza al cerrar issues |
| `docs/dev/adr/NNNN-*.md`                     | Decisiones de arquitectura (inmutables) | Al tomar una decisión con alternativas reales     |
| `docs/dev/handoff/AAAA-MM-DD-fase-N-tema.md` | Nota de traspaso, máximo una página     | Al terminar cada sesión con trabajo pendiente     |
| `docs/dev/prompts/`                          | Plantillas de prompt                    | Cuando cambie la forma de encargar tareas         |

Actualiza la documentación afectada **en el mismo PR** que el código. Antes de cada release se ejecuta el checklist de limpieza (plantilla de issue `release-checklist`) y las notas de traspaso se retiran de `main` (quedan en su historial).

## Definición de Hecho

Ver `.github/pull_request_template.md`.
