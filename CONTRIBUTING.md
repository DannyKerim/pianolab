# Contribuir a PianoLab

PianoLab es un proyecto personal. Estas notas explican cómo está organizado el trabajo por si quieres proponer un cambio.

## Preparar el entorno

Requisitos: Node 22 o superior.

```bash
npm install
npm run dev
```

## Antes de abrir un pull request

Todo cambio debe pasar en local, sin excepciones (el repositorio no usa GitHub Actions, [ADR 0030](docs/dev/adr/0030-sin-github-actions-ni-servicios-de-pago.md)):

```bash
npm run lint
npm run check
npm test
npm run build
npm run budget
npm run test:e2e
```

`npm run budget` falla si el bundle inicial supera los 300 KB comprimidos. En un entorno donde el Chromium de Playwright no está instalado, indica el del sistema con `PW_CHROMIUM_PATH=/ruta/a/chromium npm run test:e2e`.

## Convenciones

- Identificadores de código en inglés; textos de la interfaz, documentación y comentarios en español.
- Commits con [Conventional Commits](https://www.conventionalcommits.org/es/) en español (`feat: añade teclado interactivo`) y merge por squash.
- Comentarios solo donde el porqué no es evidente. Nada de `console.log`.
- Los colores salen siempre de los tokens de `src/ui/theme/tokens.css`. Todo debe poder usarse con el teclado y ningún estado se comunica solo con color.
- El núcleo (`src/core/`) no importa nada de la interfaz, los motores, el estado ni el navegador.
- Los cambios de esquema de Dexie añaden una versión nueva en `src/data/db.ts`; nunca se edita una publicada.
- La documentación afectada se actualiza en el mismo PR. Las decisiones de arquitectura con alternativas reales van en un ADR nuevo en `docs/dev/adr/`.

La estructura del código y las reglas de arquitectura están en [CLAUDE.md](CLAUDE.md). La guía para quien usa la app está en [docs/usuario](docs/usuario/README.md).

## Datos y derechos

El repositorio no incluye canciones con derechos de autor. Las canciones de ejemplo son piezas clásicas de dominio público (autores fallecidos hace más de 70 años) con cifrados propios; no añadas obras protegidas ni letras con derechos.

## Licencia de las contribuciones

PianoLab usa la [PolyForm Noncommercial License 1.0.0](LICENSE): se puede copiar, modificar y compartir, pero no vender ni usar con fines comerciales. Al enviar un pull request aceptas que tu contribución se distribuya bajo esa misma licencia.
