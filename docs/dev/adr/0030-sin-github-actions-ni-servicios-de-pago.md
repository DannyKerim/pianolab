# ADR 0030: Sin GitHub Actions ni servicios con cuota

- **Estado:** aceptada
- **Fecha:** 2026-11-06
- **Fase:** 7 (petición del usuario)

## Contexto

El repositorio es privado. Hasta ahora tenía tres workflows de GitHub Actions: `ci.yml` (lint, tipos, pruebas, build y E2E en cada PR), `deploy.yml` (GitHub Pages, desactivado con una variable) y `post-fusion.yml` (etiqueta, release y borrado de ramas tras fusionar). En los repositorios privados Actions consume minutos de la cuota del plan, también del gratuito. El usuario recibió cobros de GitHub y pidió no usar nada que dependa de un plan, aunque sea el gratuito, ni GitHub Pages, y trabajar con push y pull convencionales.

## Decisión

- Se borran los tres workflows y se desactivan en GitHub. No se crean workflows nuevos.
- No se usan GitHub Pages, Codespaces, Copilot, Dependabot, Packages, LFS ni artefactos.
- La verificación pasa a ser local y obligatoria antes de cada push: `lint`, `check`, `test`, `build` y `test:e2e`. En las sesiones cloud los E2E usan el Chromium preinstalado mediante `PW_CHROMIUM_PATH`, que exporta el hook de inicio.
- Se siguen usando issues, pull requests, etiquetas y milestones, que no consumen cuota. El agente fusiona por REST con squash cuando la verificación local está en verde.
- Las etiquetas de versión y las releases dejan de ser automáticas: la versión vive en `package.json` y el usuario puede etiquetar desde su equipo. Las ramas fusionadas quedan en el remoto hasta que el usuario las borre, porque el proxy de las sesiones cloud no permite borrarlas.
- Vite deja de leer `BASE_PATH`, que solo servía para Pages: la app se sirve siempre desde `/`.

## Alternativas descartadas

- **Mantener el CI con menos trabajos (sin E2E):** sigue consumiendo minutos de la cuota.
- **Ejecutar el CI solo a mano (`workflow_dispatch`):** depende de que nadie lo dispare y no evita el consumo.
- **Hacer el repositorio público para tener Actions sin coste:** expone el código y las decisiones del proyecto; es decisión del usuario, no del agente.

## Consecuencias

- Un PR puede fusionarse sin una comprobación independiente de la del agente: la Definición de Hecho exige anotar en el PR el resultado de la verificación local.
- La entrega de la `v1.0.0` (Fase 7) no publica una release en GitHub; el checklist de release lo refleja.
- Si un agente o una herramienta propone añadir un workflow, la respuesta es no mientras este ADR siga vigente.
