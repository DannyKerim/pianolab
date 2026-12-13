# ADR 0003: Samples de piano y caché offline

- **Estado:** aceptada
- **Fecha:** 2026-10-21
- **Fase:** 1

## Contexto

El audio de salida necesita un piano creíble y debe funcionar sin conexión. Los samples pesan megabytes, así que no pueden entrar en el bundle inicial ni en el precache del shell. La Fase 1 también debe decidir qué tipos expone el motor teórico para no acoplar la app a Tonal.js (ver "Envoltura de Tonal.js" más abajo).

## Decisión

**Origen y licencia.** Salamander Grand Piano V3 de Alexander Holm, licencia CC BY 3.0, en la recopilación MP3 que mantiene el proyecto Tone.js (`tonejs/audio`, carpeta `salamander`). El crédito va en el README.

**Cuántas notas.** Una cada tercera menor (Do, Re#, Fa# y La) entre Do2 y Do6: 17 archivos, 1,3 MB en total. El plan sugería una cada tercera mayor, pero la recopilación libre solo publica esta rejilla, y es mejor: el `Sampler` de Tone transpone como máximo un semitono, con menos artefactos que con dos.

**Dónde se sirven.** Desde `public/samples/piano/`, con el mismo origen que la app. Un CDN añadiría un punto de fallo offline y otro dominio que permitir en el service worker. Se copian tal cual a `dist/`.

**Caché.** Los samples quedan fuera del precache (`globPatterns` no incluye `mp3`). Workbox los guarda con `runtimeCaching` y estrategia `CacheFirst` en la caché `pianolab-samples`, con `CacheableResponse` para 0 y 200. Se descargan la primera vez que el usuario interactúa con el Laboratorio y desde entonces suenan sin red.

**Motor.** `src/engines/audio-out/` carga Tone.js con `import()` dinámico, así que ni la librería ni los samples cuentan en el bundle inicial. Mientras los samples bajan (o si fallan) suena un `PolySynth` de reserva. El `AudioContext` se crea con `latencyHint: 'interactive'` y se reanuda en el primer gesto.

**Envoltura de Tonal.js.** `src/core/theory/` solo expone tipos propios (`TriadQuality`, `TriadNote`, `Triad`, `TriadChange`, `Notation`). Tonal queda como detalle interno del módulo; el resto de la app no lo importa.

## Alternativas descartadas

- **CDN (tonejs.github.io):** menos peso en el repositorio, pero sin garantías de disponibilidad ni de CORS y sin offline en la primera visita.
- **Precache de todos los samples:** el primer arranque del service worker descargaría 1,3 MB aunque el usuario nunca abra el audio.
- **Un solo sintetizador:** cero peso, pero un sonido que no sirve para educar el oído.
- **Rejilla de terceras mayores:** no existe en la distribución libre de Tone.js y exigiría remuestrear el piano.

## Consecuencias

- 1,3 MB más en el repositorio y en `dist/`, pero fuera del precache.
- La primera reproducción sin conexión usa el sintetizador de reserva si los samples nunca se descargaron.
- El README acredita a Alexander Holm y la licencia CC BY 3.0.
- Subir de rango (Do7 o notas graves) implica añadir archivos a `public/samples/piano/` y a la tabla `SAMPLE_URLS`.
