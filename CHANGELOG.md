# Cambios

Todos los cambios importantes de PianoLab. El formato sigue [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/) y las versiones siguen [SemVer](https://semver.org/lang/es/). Cada fase del [plan de desarrollo](docs/PLAN_DE_DESARROLLO.md) cerró con una versión `0.N.0`.

## [1.0.1] - 2026-12-13

### Añadido

- **Repositorio público con licencia no comercial** ([PolyForm Noncommercial 1.0.0](LICENSE)): se puede copiar, modificar y compartir, pero no vender ni usar con fines comerciales (ADR 0035). El README explica los términos y los créditos de los samples.
- **Publicación en Cloudflare Pages** (plan gratuito, subida directa sin integración con GitHub) en https://pianolab-dzb.pages.dev, con `npm run deploy` y el ADR 0034, que complementa al ADR 0030.

### Cambiado

- **Canciones de ejemplo:** la biblioteca trae solo tres piezas clásicas de dominio público: el Canon en Re de Pachelbel, la Oda a la alegría y un esquema armónico de Para Elisa de Beethoven. La Oda es nueva y, como el Canon, lleva una parte para cada mano.
- El README, `CLAUDE.md` y la guía de usuario indican la dirección de la app y cómo instalarla en Android y en el ordenador.

## [1.0.0] - 2026-11-09

### Añadido

- **Copia de seguridad.** Exportar e importar todos los datos (ajustes, canciones, sesiones e intentos, dominio, días de práctica, perfiles de calibración y grabaciones) en un único JSON versionado. La importación valida el archivo antes de tocar nada, fusiona sin duplicar o reemplaza, y es todo o nada (ADR 0031).
- **Historial por canción** en el panel de canciones: evolución de la puntuación por modo (estricto y fluido por separado), tabla de sesiones y borrado del historial.
- **Indicadores de dominio** en Explorar, Escuchar y Tocar: nivel de cada acorde y de cada nivel de la ruta, con casillas, número y nombre. El modo Tocar registra sus aciertos y fallos en el dominio, igual que el Escenario.
- **Objetivo diario y racha de días**, con cinta de avance en el Laboratorio y el Escenario y recordatorio opcional al abrir la app (ADR 0032).
- **Bienvenida de primer uso** de tres pasos (tema, notación y teclado MIDI).
- **Guía de usuario** en `docs/usuario/` con capturas en claro y oscuro.
- Auditoría de accesibilidad con axe-core en los E2E, en tema claro y oscuro y en escritorio y móvil.
- `npm run budget` comprueba el presupuesto del bundle inicial (ADR 0033).

### Cambiado

- Cada superficie, Ajustes y la bienvenida se cargan bajo demanda, y la primera pantalla se precarga. Tone.js y los samples se preparan con el primer gesto o tras unos segundos. El bundle inicial pesa unos 170 KB comprimidos.
- El primer acorde pedido antes de que Tone.js esté listo suena en cuanto lo está, en lugar de perderse.
- Web MIDI ya no pide permiso sin que el usuario lo pida: la app conecta sola si el navegador ya lo concedió o si el usuario dijo que tiene teclado, y el panel MIDI ofrece **Conectar teclado MIDI**.
- Dexie sube a la versión 7 (tabla `practiceDays`).

### Corregido

- Contraste insuficiente de la pista de las opciones segmentadas.

### Eliminado

- Código muerto: el componente `FeatureCard` y varias funciones y exportaciones sin uso.

## [0.6.0] - 2026-11-03

Fase 6: práctica guiada, validación y cuantificación. Modos estricto y fluido, práctica por manos, puntuación de 0 a 100, marcador en vivo, rampa de tempo por pasadas, sesiones e intentos guardados y resumen con mapa de calor (ADR 0025 a 0028). Después, partitura en pentagrama, figuras por mano y repositorio sin GitHub Actions (ADR 0029 y 0030).

## [0.5.0] - 2026-10-22

Fase 5: canciones, banda fantasma y metrónomo. Formatos ChordPro, rejilla y acordes sobre la letra, biblioteca local, carril de acordes, siete estilos de banda, cuenta previa, bucle A-B y transposición (ADR 0013 a 0024).

## [0.4.0] - 2026-10-21

Fase 4: escucha por micrófono con AudioWorklet y Worker, detector de acordes, calibración de seis pasos y perfiles (ADR 0009 a 0012).

## [0.3.0] - 2026-10-21

Fase 3: entrada MIDI, validador de acordes y primer bucle de práctica en el modo Tocar (ADR 0007 y 0008).

## [0.2.0] - 2026-10-21

Fase 2: armonía funcional, progresiones, inversiones y reto auditivo con repetición espaciada (ADR 0004 a 0006).

## [0.1.0] - 2026-10-21

Fase 1: Laboratorio de Acordes con triadas e intervalos, notación americana y latina, piano interactivo y sonido de piano con samples (ADR 0001 a 0003).

## [0.0.1] - 2026-10-21

Fase 0: cimientos del repositorio, PWA instalable, temas claro y oscuro y persistencia local.
