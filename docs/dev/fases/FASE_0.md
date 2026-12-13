# Fase 0: Cimientos y repositorio

- **Estado:** completada (PR #6, `v0.0.1`)
- **Modelo:** Sonnet 5.5 (ejecutada con Opus 5.5)
- **Referencia:** apartado 7, Fase 0, de `docs/PLAN_DE_DESARROLLO.md`

## Hecho

- [x] Repositorio `DannyKerim/pianolab` con el plan como primer commit en `main`.
- [x] Vite 8 + Svelte 5 + TypeScript estricto, ESLint, Prettier, svelte-check, Vitest, Playwright.
- [x] Tailwind v4 con tokens de diseño (superficies, teclado, intervalos, funciones, estados) en claro y oscuro.
- [x] Tema de tres estados (claro, oscuro, sistema) sin parpadeo, persistido en IndexedDB con caché en localStorage.
- [x] PWA: manifest en español, iconos (incluido maskable), service worker con aviso de actualización, funcionamiento offline.
- [x] Navegación: pestañas inferiores en móvil, riel lateral en escritorio, hoja de Ajustes con `<dialog>`.
- [x] Dexie con esquema v1 (`settings`) y convención de migraciones.
- [x] CI (lint, check, test, build; E2E en PR a `main`) y workflow de despliegue a GitHub Pages condicionado a `PAGES_ENABLED`.
- [x] Plantillas de PR e issues (funcionalidad, bug, checklist de release), `labels.yml`.
- [x] `CLAUDE.md`, `AGENTS.md`, ADR 0001 y 0002, plantilla de prompt, especificación y prompt de arranque de la Fase 1.
- [x] Hook `SessionStart` (`.claude/hooks/session-start.sh`) que instala dependencias en sesiones cloud.
- [x] Etiquetas, milestones de las 9 fases e issues de la Fase 1 (#1 a #5) creados en GitHub por API.

## Decisiones y pendientes

- [x] **Despliegue: no necesario por ahora.** El propietario usará la app en local (ver "Ejecutar en local" en el README; en Android, por USB con port forwarding de Chrome, que da contexto seguro para micrófono e instalación). El workflow de despliegue queda inactivo hasta crear la variable `PAGES_ENABLED=true`; si se activa con el repo privado, GitHub Pages exige un plan de pago.
- [x] **Protección de `main`: descartada.** GitHub no la ofrece en repos privados gratuitos; la regla "nunca fusionar con el CI en rojo" la aplican los agentes según `CLAUDE.md`.
- [x] PR #6 fusionado con squash por el agente. La etiqueta `v0.0.1` la crea el workflow `post-fusion.yml` al fusionar el PR de versionado automático.
- [ ] Instalar la PWA en el Android y comprobar instalación, tema y modo offline en el dispositivo real.

## Criterios de aceptación y verificación

| Criterio                                        | Cómo se verificó                                                                        |
| ----------------------------------------------- | --------------------------------------------------------------------------------------- |
| CI completo en verde                            | `npm run lint`, `check`, `test` (13 pruebas) y `build` en local                         |
| PWA instalable y offline                        | E2E: manifest válido, service worker activo y recarga sin red (escritorio y Pixel 7)    |
| Tema respeta el sistema y persiste sin parpadeo | E2E: modo sistema, cambio manual y recarga                                              |
| Lighthouse 90 o más                             | Pendiente: medir con `npm run build && npm run preview` y Lighthouse de Chrome DevTools |
