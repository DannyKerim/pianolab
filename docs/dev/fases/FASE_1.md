# Fase 1: Laboratorio de Acordes I (triadas e intervalos)

- **Estado:** completada
- **Modelo:** Sonnet 5.5 para teclado, motor teórico y audio; Haiku 5.5 para el catálogo de emociones y las tablas de pruebas
- **Referencia:** apartados 2, 3.1, 4 y 7 (Fase 1) de `docs/PLAN_DE_DESARROLLO.md`
- **Milestone:** `Fase 1: Laboratorio I`
- **Rama:** `fase-1/laboratorio` (un único PR para toda la fase, con un commit por issue)
- **Requisito previo:** el PR de la Fase 0 fusionado en `main`

## Objetivo

El usuario elige cualquier triada, la ve en el teclado, la oye, entiende su estructura de intervalos y su sensación, y compara mayor, menor, disminuida y aumentada.

## Alcance

1. **Motor teórico** en `src/core/theory/` (sin DOM), envolviendo Tonal.js para no acoplar la app a la librería:
   - Notas, clases de nota, intervalos con nombre y semitonos.
   - Construcción de triadas (mayor, menor, disminuida, aumentada) sobre las 12 raíces.
   - Nombres en notación americana y latina, con enarmonía correcta según la raíz (Sib mayor se escribe Sib-Re-Fa, no La#-Re-Fa).
   - Diferencia entre dos acordes: qué nota cambia y cuántos semitonos.
2. **Catálogo de sensaciones** en `src/content/`: descripción emocional breve por calidad, con referencias propias (sin textos de Musihacks).
3. **Componente Teclado** en `src/ui/components/`: rango configurable y responsivo (1,5 a 2 octavas en móvil vertical, 4 en escritorio), entrada táctil, ratón y teclado del PC (A-S-D-F blancas, W-E-T-Y-U negras), resaltado por intervalo con los tokens `--pl-int-*`, animación de transición respetando `prefers-reduced-motion`, accesible (cada tecla con nombre de nota).
4. **Audio de salida** en `src/engines/audio-out/` con Tone.js: tocar en bloque o arpegiado; samples de piano con licencia libre cargados bajo demanda y cacheados por el service worker; sintetizador de reserva mientras cargan; desbloqueo del AudioContext en el primer gesto.
5. **Superficie Laboratorio, modo Explorar:** selector de raíz y calidad, teclado, panel con pestañas _Estructura_ y _Sensación_, botón de reproducir y animación de "morfosis" al cambiar de calidad.
6. **Notación**: usar `settings.notation` en todos los nombres de notas y acordes.
7. **Dexie:** sin cambios de esquema previstos.

## Fuera de alcance

Tonalidades, grados, inversiones, séptimas, progresiones y modo Escuchar (Fase 2). MIDI y modo Tocar (Fase 3).

## Contratos

- `src/core/theory/` exporta funciones puras; las pruebas cubren las 48 triadas (12 raíces por 4 calidades) en ambas notaciones.
- El Teclado recibe por props las notas a resaltar con su rol (raíz, tercera, quinta) y emite eventos de nota pulsada y soltada. No sabe nada de teoría.
- El motor de audio expone una interfaz pequeña (cargar, tocar acorde, tocar nota, detener) para poder simularlo en pruebas.

## Criterios de aceptación

- [x] Las 48 triadas se construyen, nombran y suenan correctamente (pruebas unitarias).
- [x] Cambiar de calidad anima la nota que cambia y lo explica en texto ("la tercera baja de Mi a Mib: de 4 a 3 semitonos").
- [ ] El teclado responde al toque en menos de 50 ms en Android. El código toca la nota de forma síncrona en `pointerdown` y el contexto usa `latencyHint: 'interactive'`; falta medirlo en el dispositivo real.
- [x] Funciona sin conexión una vez descargados los samples.
- [x] Usable por teclado del PC y con lector de pantalla.
- [x] Bundle inicial sin samples por debajo de 300 KB comprimido (unos 82 KB: JS 72 KB, CSS 6 KB, resto 4 KB; Tone.js, 79 KB, es un chunk aparte que se carga bajo demanda).

## Cómo arrancar

1. Comprueba que `main` contiene la Fase 0 (`git log --oneline origin/main` debe mostrar el squash "Fase 0: cimientos y repositorio"). Si el PR #6 siguiera abierto, espera su CI en verde y fusiónalo tú según el flujo de entrega de `CLAUDE.md`.
2. `git checkout -b fase-1/laboratorio origin/main`.
3. Verifica el entorno: `npm run lint && npm run check && npm test`.
4. Cambia el **Estado** de este archivo a "en curso".

## Decisiones (resueltas)

- **ADR 0003, samples de piano** (aceptada): origen (por ejemplo Salamander Grand Piano, licencia CC BY 3.0), cuántas notas incluir (una cada tercera mayor y transponer el resto), si se sirven desde `public/samples/` o se descargan de un CDN, y cómo los cachea Workbox (`runtimeCaching` cache-first) sin inflar el precache. Incluir el crédito de la licencia en el README.
- **Envoltura de Tonal.js** (resuelta en el ADR 0003): qué tipos propios expone `src/core/theory/` para que el resto de la app no dependa de la librería.

## Dependencias nuevas previstas

`tonal` y `tone`. Cualquier otra se justifica en el PR.

## Al terminar

1. Criterios de aceptación marcados en este archivo y **Estado** en "en revisión".
2. `lint`, `check`, `test`, `build` y `test:e2e` en verde.
3. `CLAUDE.md` actualizado si cambian comandos, carpetas o reglas (por ejemplo, quitar "(se crea en F1)" del mapa de carpetas).
4. Crear `docs/dev/fases/FASE_2.md` a partir del apartado 7 (Fase 2) del plan, con el mismo formato que este archivo, y los issues de la Fase 2 en el milestone `Fase 2: Armonía funcional`.
5. Nota de handoff en `docs/dev/handoff/` y prompt de arranque `docs/dev/prompts/fase-2.md`.
6. Versión `0.1.0` en `package.json` (`npm version 0.1.0 --no-git-tag-version`), PR a `main` con "Cierra #1 ... #5", CI en verde, fusión con squash, milestone cerrado y fase activa de `CLAUDE.md` cambiada a la Fase 2 (flujo de entrega de `CLAUDE.md`). La etiqueta `v0.1.0` la crea el workflow `post-fusion.yml`.

## Issues

1. #1 Motor teórico de triadas e intervalos (Sonnet).
2. #2 Catálogo de sensaciones por calidad (Haiku).
3. #3 Componente Teclado interactivo (Sonnet).
4. #4 Motor de audio de salida con Tone.js (Sonnet).
5. #5 Laboratorio, modo Explorar (Sonnet). Depende de los cuatro anteriores.

## Resultado

- Rama de trabajo de la sesión: `claude/gracious-ritchie-x97h8q` (la sesión cloud fijó esa rama en lugar de `fase-1/laboratorio`).
- Un commit por issue (#1 a #5) más el de cierre de fase.
- Pruebas: 125 unitarias (48 triadas en ambas notaciones, diferencias, Teclado, audio con Tone simulado, modo Explorar) y 19 E2E en escritorio y Pixel 7, incluida la descarga de samples, su caché y el sonido sin conexión.
- Pendiente de verificar en dispositivo: latencia de toque en Android (criterio sin marcar) y Lighthouse.
