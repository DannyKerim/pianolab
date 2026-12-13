# ADR 0033: Presupuesto de bundle y carga diferida

- **Estado:** aceptada
- **Fecha:** 2026-11-09
- **Fase:** 7 (#86)

## Contexto

El criterio de la Fase 7 pide un bundle inicial por debajo de 300 KB comprimido, sin contar los samples, y Lighthouse con 90 o más. No hay CI (ADR 0030), así que el presupuesto se comprueba en local. Con `vite build` el JS de entrada pesaba unos 215 KB en gzip en un solo archivo; Tone.js ya salía en un trozo aparte, pero se descargaba al montar el primer modo. Faltaba fijar qué es «inicial» y vigilarlo.

## Decisión

- **Qué cuenta como inicial:** lo que el navegador descarga para pintar `index.html`: el script de entrada, las hojas de estilo, los `modulepreload` y los archivos que ellos importan de forma estática, medido en gzip. No cuenta lo que se carga con `import()` (Tone.js, el Worker de DSP, el AudioWorklet), el service worker ni los samples.
- **Herramienta:** `scripts/check-bundle.ts`, sin dependencias nuevas (`node:zlib`, Node 22 ejecuta TypeScript directamente). Lee `dist/index.html`, sigue las importaciones estáticas de cada trozo, comprime y sale con código 1 si el total supera 300 KB o si un trozo que debe ser diferido (Tone.js, el Worker, el Worklet, el Escenario, Ajustes y la bienvenida) aparece en el grupo inicial. Se ejecuta con `npm run budget` después de `npm run build`.
- **División de código:** `App.svelte` carga con `import()` cada superficie, la hoja de Ajustes (la primera vez que se abre) y la bienvenida (solo si falta verla). El Escenario, Ajustes y la bienvenida quedan fuera del grupo inicial; el Laboratorio, que es la pantalla de entrada, se descarga aparte pero se precarga.
- **Precarga de la primera pantalla:** un pequeño plugin de Vite (`preloadFirstScreen`, en `vite.config.ts`) añade a `index.html` los `modulepreload` del Laboratorio y sus dependencias. Sin ellos el navegador descubre los trozos uno tras otro y la primera pintura espera varias idas y vueltas de red.
- **Tone.js y los samples:** `warmUpAudio` los prepara con el primer gesto del usuario o, si no lo hay, tras 3 s de calma. Antes se descargaban al montar cada modo y competían con la primera pintura. Reproducir un acorde sigue llamando a `prepare()` por su cuenta, así que el primer sonido nunca depende del calentamiento.
- **Motor de escucha:** el Worker de DSP y el AudioWorklet son archivos aparte que solo se descargan al encender el micrófono. El código de análisis compartido (`core/listen`, unos 13 KB) queda en el grupo inicial porque lo importan los perfiles de calibración.
- **MIDI:** los modos ya no piden el permiso de Web MIDI al abrirse. Conectan solos si el navegador ya lo concedió o si el usuario dijo en la bienvenida que tiene un teclado; en otro caso el panel MIDI ofrece «Conectar». Pedir un permiso sin gesto es un aviso de Chrome (Lighthouse lo cuenta en buenas prácticas) y además resultaba intrusivo en la primera visita.
- **Precache:** los trozos diferidos se precachean igualmente para que la app funcione sin conexión; lo diferido es la descarga y el análisis en la primera visita, no la disponibilidad.
- **Lighthouse:** se mide en local contra `vite preview` con `npx lighthouse@12` y el Chromium preinstalado (`CHROME_PATH`), sin añadirlo a las dependencias. La versión 12 ya no incluye la categoría PWA: la instalabilidad se comprueba a mano (manifest, iconos maskable, service worker con `registerType: 'prompt'`).

Resultado de la medición del 2026-11-09 (móvil simulado, primera visita): rendimiento 94, accesibilidad 100, buenas prácticas 100, SEO 100. Bundle inicial: 169 KB gzip (el grupo inicial incluye el Laboratorio precargado).

## Alternativas descartadas

- **Medir con un plugin de Rollup/Vite que falle el build:** acopla el presupuesto al empaquetador y no ve los `modulepreload` que Vite añade al HTML.
- **Retrasar el Laboratorio sin precargarlo:** el rendimiento medido cayó a 87 por la cascada de descargas.
- **Presupuesto sobre el tamaño sin comprimir:** no refleja lo que viaja por la red.
- **No dividir las superficies, solo vigilar:** cabía, pero cada fase futura lo iría llenando; dividir ahora deja margen.

## Consecuencias

- `npm run budget` pasa a formar parte de la verificación local antes de cada PR, junto a `lint`, `check`, `test`, `build` y `test:e2e`.
- Una importación estática nueva de Tone.js o del motor de escucha desde el arranque hace fallar el presupuesto.
