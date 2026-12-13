# ADR 0034: Publicación en Cloudflare Pages

- **Estado:** aceptada
- **Fecha:** 2026-12-13
- **Fase:** 7 (#89)

## Contexto

La versión 1.0.0 está terminada y fusionada en `main`. Es una PWA estática: sin servidor, navegación por hash y sin `base`, de modo que funciona desde la raíz de cualquier host. El usuario quiere instalarla en su Android desde una dirección con HTTPS, requisito del service worker, de la instalación y del micrófono.

El repositorio es privado y el ADR 0030 descarta GitHub Actions, GitHub Pages y cualquier servicio que dependa de un plan o de una cuota. Hace falta un host fuera de GitHub que sirva el contenido de `dist/` sin tarjeta, sin conectarse al repositorio y sin obligar a hacerlo público.

## Decisión

- **Servicio:** Cloudflare Pages, plan gratuito.
- **Método:** subida directa de `dist/` con wrangler desde el equipo del usuario. El proyecto de Cloudflare no se conecta a GitHub, no hay integración ni webhooks.
- **Proyecto:** `pianolab`. Cloudflare asignó la dirección `https://pianolab-dzb.pages.dev`, porque `pianolab.pages.dev` ya estaba tomada.
- **Comando:** `npm run deploy` compila, comprueba el presupuesto del ADR 0033 y sube `dist/` a la rama de producción `main`. Wrangler no es una dependencia del proyecto: se ejecuta con `npx`.
- **Autenticación:** `npx wrangler login` con permisos recortados (`--scopes account:read user:read pages:write`). El token vive en la configuración de wrangler del usuario, fuera del repositorio. No se crean tokens de API ni se guardan identificadores de cuenta en el repositorio.
- **Qué se publica:** solo el contenido de `dist/`. El código fuente, los ADR y el resto del repositorio no se suben.
- **Encabezados:** los de Cloudflare por defecto bastan. `sw.js`, `manifest.webmanifest` y el resto de archivos se sirven con `Cache-Control: public, max-age=0, must-revalidate`, así que el navegador revalida el service worker en cada visita. No hace falta un `public/_headers`.
- **Relación con el ADR 0030:** este ADR lo complementa y no lo sustituye. Sigue sin haber GitHub Actions, GitHub Pages ni servicios con cuota ligados al repositorio. La publicación manual en Cloudflare Pages, en el plan gratuito y sin integración, es la única excepción.

## Alternativas descartadas

- **GitHub Pages:** en el plan gratuito exige un repositorio público, y el ADR 0030 excluye tanto Pages como hacer público el repositorio.
- **Netlify:** el plan gratuito funciona con créditos mensuales, es decir, con una cuota que se puede agotar.
- **Vercel (Hobby):** el plan Hobby es solo para uso no comercial, una condición que limita el uso futuro de la app.
- **Firebase Hosting:** obliga a crear un proyecto de Google y a usar su CLI, más piezas de las que necesita una carpeta estática.

## Consecuencias

- La publicación es manual: cada versión se sube desde el equipo del usuario con `npm run deploy`. Las sesiones cloud de los agentes no publican, porque el login de wrangler abre el navegador del usuario y la red de esas sesiones no llega a Cloudflare.
- Los datos siguen solo en cada dispositivo (ADR 0002). Publicar la app no añade cuentas, servidor ni sincronización.
- El código fuente no se publica; solo viaja el resultado del build.
- Una versión nueva llega a los dispositivos instalados con el aviso de actualización del service worker (`registerType: 'prompt'`).
- Si Cloudflare cambia las condiciones del plan gratuito, la app es un directorio estático y se puede mover a otro host sin cambiar código.
