# PianoLab

PWA para aprender piano con acordes, basada en los principios didácticos del método Musihacks: ver el acorde en el teclado, entender por qué suena como suena, tocarlo y que la app lo escuche.

Funciona en Chrome para Android y en navegadores de escritorio, se instala como app, trabaja sin conexión y guarda todos los datos en el dispositivo. No hay cuentas ni servidores.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/usuario/img/tocar-dark.png">
  <img src="docs/usuario/img/tocar-light.png" alt="Modo Tocar del Laboratorio con el nivel de dominio de cada acorde">
</picture>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/usuario/img/escenario-dark.png">
  <img src="docs/usuario/img/escenario-light.png" alt="Escenario con una canción de cuatro acordes">
</picture>

## Qué hace

- **Laboratorio de Acordes.** Explora acordes de doce calidades con bajo e inversiones, míralos dentro de una tonalidad con su número romano y su función (color, forma y texto), toca progresiones famosas, entrena el oído con repetición espaciada y practica acordes y progresiones con metrónomo mientras la app corrige lo que tocas.
- **Escenario.** Abre canciones en cifrado de acordes (ChordPro, rejilla de compases o acordes sobre la letra) con carril de acordes, letra sincronizada, teclado guía, banda fantasma (siete estilos), metrónomo con cuenta previa, bucle A-B, transposición, pentagrama y una biblioteca local con búsqueda. Trae tres piezas clásicas de dominio público para empezar: el Canon en Re de Pachelbel, la Oda a la alegría y el esquema armónico de Para Elisa de Beethoven.
- **Práctica guiada.** Modo estricto (la canción espera cada acorde) o fluido (sigue al tempo), práctica por manos, puntuación de 0 a 100, rampa de tempo por pasadas y un resumen con mapa de calor y los acordes a repasar.
- **Progreso en contexto.** Nivel de dominio de cada acorde, historial de puntuaciones por canción, objetivo diario con racha y recordatorio opcional.
- **Entradas.** Teclado MIDI, micrófono con calibración (piano acústico o digital), teclado del ordenador y pantalla táctil.
- **Copia de seguridad.** Exporta e importa todos tus datos en un archivo JSON, con fusión o reemplazo.
- Tema claro y oscuro, notación americana o latina, accesible por teclado y con lector de pantalla.

## Instalar

PianoLab está publicada en **https://pianolab-dzb.pages.dev**. Es una PWA: se instala desde el navegador y, tras la primera carga, funciona sin conexión.

- **Android (Chrome):** abre la dirección, pulsa el menú de tres puntos y elige **Instalar aplicación**.
- **Ordenador (Chrome o Edge):** usa el icono de instalación de la barra de direcciones.

Los datos se guardan solo en tu dispositivo, sin cuentas ni servidores. La [guía de usuario](docs/usuario/README.md) explica cada función. Para ejecutar la app en local, mira [Ejecutar en local](#ejecutar-en-local).

## Documentación

| Documento                                                        | Contenido                                                         |
| ---------------------------------------------------------------- | ----------------------------------------------------------------- |
| [Guía de usuario](docs/usuario/README.md)                        | Instalar, Laboratorio, Escenario, MIDI, micrófono, copia          |
| [Formato de las canciones](docs/usuario/formato-de-canciones.md) | ChordPro, rejilla, dos manos y figuras                            |
| [Temas avanzados](docs/usuario/avanzado.md)                      | Bluetooth MIDI, latencia, tomas para el detector, salida de audio |
| [Plan de desarrollo](docs/PLAN_DE_DESARROLLO.md)                 | Visión, fases y decisiones de producto                            |
| [Decisiones de arquitectura](docs/dev/adr)                       | Un ADR por decisión con alternativas reales                       |
| [Cambios](CHANGELOG.md)                                          | Historial de versiones                                            |
| [Contribuir](CONTRIBUTING.md) y [CLAUDE.md](CLAUDE.md)           | Flujo de trabajo, convenciones y arquitectura                     |

## Desarrollo

Requisitos: Node 22 o superior.

```bash
npm install
npm run dev        # servidor de desarrollo
npm run lint       # ESLint y Prettier
npm run check      # tipos de TypeScript y Svelte
npm test           # pruebas unitarias (Vitest)
npm run build      # build de producción en dist/
npm run budget     # presupuesto del bundle inicial (300 KB comprimidos)
npm run test:e2e   # pruebas E2E y de accesibilidad (Playwright y axe)
npm run deploy     # compila, comprueba el presupuesto y publica dist/ en Cloudflare Pages
```

Todo cambio se verifica en local antes de subirse; el repositorio no usa GitHub Actions ni otros servicios con cuota (ADR 0030). La única excepción es la publicación manual en Cloudflare Pages, plan gratuito y sin integración con GitHub (ADR 0034): `npm run deploy` requiere `npx wrangler login` una vez y se ejecuta desde tu equipo. Más comandos y convenciones en [CLAUDE.md](CLAUDE.md) y [CONTRIBUTING.md](CONTRIBUTING.md).

### Ejecutar en local

No hace falta desplegar la app para usarla. El micrófono, el service worker y la instalación exigen un contexto seguro (HTTPS), y `localhost` cuenta como seguro.

**En el ordenador:**

```bash
npm run dev                          # desarrollo, en http://localhost:5173 (sin service worker)
npm run build && npm run preview     # versión instalable y offline, en http://localhost:4173
```

**En el Android, por cable USB** (recomendado; funcionan micrófono, instalación y modo offline):

1. En el móvil, activa las opciones de desarrollador y la depuración USB, y conéctalo al ordenador.
2. En Chrome de escritorio abre `chrome://inspect/#devices`, pulsa **Port forwarding** y añade `5173` → `localhost:5173` (y `4173` → `localhost:4173` para probar la versión instalable).
3. Con el servidor en marcha, abre `http://localhost:5173` en Chrome del Android.

**En el Android por Wi-Fi** (`npm run dev -- --host` y la IP del ordenador): sirve para ver la interfaz, pero al no ser HTTPS el navegador bloquea micrófono, instalación y modo offline.

## Stack

TypeScript, Vite, Svelte 5, Tailwind CSS v4, vite-plugin-pwa (Workbox), Dexie (IndexedDB), Tone.js, Tonal, Web MIDI, AudioWorklet y Web Worker para el micrófono, Vitest, Playwright y axe-core.

## Créditos

- **Samples de piano:** [Salamander Grand Piano V3](https://sfzinstruments.github.io/pianos/salamander/) de Alexander Holm, licencia [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/), en la recopilación MP3 del proyecto [Tone.js](https://github.com/Tonejs/audio). Están en `public/samples/piano/` (ver [ADR 0003](docs/dev/adr/0003-samples-de-piano.md)).
- **Samples de la banda:** contrabajo, violín, órgano, bajo eléctrico y guitarra acústica del repositorio [tonejs-instruments](https://github.com/nbrosowsky/tonejs-instruments) de Nicholas Brosowsky, licencia [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/), recodificados a mono y recortados. Sus fuentes son [Versilian Studios Community Orchestra 2](http://vis.versilstudios.net/vsco-community.html), [Karoryfer Samples](https://www.karoryfer.com/karoryfer-samples) y la [Universidad de Iowa](http://theremin.music.uiowa.edu/). Están en `public/samples/band/` (ver [ADR 0021](docs/dev/adr/0021-instrumentos-de-la-banda-por-estilo.md)).
- **Librerías de audio y teoría:** [Tone.js](https://tonejs.github.io/) y [Tonal](https://github.com/tonaljs/tonal), ambas con licencia MIT.
- **Canciones de ejemplo:** Johann Pachelbel (1653-1706) y Ludwig van Beethoven (1770-1827). Las obras son de dominio público; los cifrados y las partes por mano son propios.
- **Inspiración:** la metodología de los cursos de [Musihacks](https://www.musihacks.com/). Este proyecto no incluye ni reproduce material de esos cursos.

## Licencia

PianoLab se distribuye bajo la [PolyForm Noncommercial License 1.0.0](LICENSE). En lenguaje llano: puedes usarla, copiarla, modificarla, compartir tus cambios y crear obras derivadas **siempre que no sea con fines comerciales**. No puedes venderla, ni vender copias o versiones modificadas, ni usarla como parte de un producto o servicio de pago. Para cualquier otro uso comercial, pide permiso a quien la mantiene. Al compartir copias o cambios debes incluir el texto de la licencia y la línea `Required Notice` del archivo [LICENSE](LICENSE). El texto de la licencia es el único con validez legal.

Los samples de audio conservan la licencia de sus autores (CC BY 3.0, ver Créditos) y las librerías, la suya (MIT). La licencia de PianoLab cubre su código y su documentación.
