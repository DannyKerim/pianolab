# ADR 0001: Stack tecnológico

- **Estado:** aceptada
- **Fecha:** 2026-10-21
- **Fase:** 0

## Contexto

PianoLab es una PWA que debe funcionar en Chrome Android y escritorio, offline, con un teclado y un carril de acordes que se redibujan decenas de veces por segundo y, más adelante, análisis de audio en tiempo real. El código lo generarán sobre todo agentes de IA, así que conviene un stack con tipos estrictos y mucha documentación pública.

## Decisión

- **TypeScript estricto** (`~6.0`, el máximo que admiten typescript-eslint 8 y svelte-check 4 a fecha de la decisión).
- **Vite 8** como build.
- **Svelte 5** con runes, sin SvelteKit: es una SPA de dos superficies y no necesita SSR ni enrutado de archivos. El enrutado es por hash.
- **Tailwind CSS v4** con tokens propios en variables CSS (`src/ui/theme/tokens.css`) expuestos con `@theme inline`.
- **vite-plugin-pwa** con `registerType: 'prompt'` para no recargar en mitad de una práctica.
- **Dexie 4** sobre IndexedDB.
- **Vitest 5** + Testing Library + fake-indexeddb, y **Playwright** para E2E.

## Alternativas descartadas

- **React:** ecosistema más grande, pero el coste del DOM virtual en componentes que se actualizan a alta frecuencia y un bundle mayor no compensan en una app pequeña.
- **SvelteKit:** añade enrutado de servidor y adaptadores que no se usan.
- **Vanilla TS:** más código propio para reactividad y componentes.

## Consecuencias

- El estado global vive en clases con runes dentro de archivos `*.svelte.ts`.
- Las pruebas de componentes necesitan `resolve.conditions: ['browser']` en Vitest (ya configurado en `vite.config.ts`).
- Subir TypeScript a 7.x queda bloqueado hasta que typescript-eslint y svelte-check lo admitan.
