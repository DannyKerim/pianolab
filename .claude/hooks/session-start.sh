#!/bin/bash
# Prepara las sesiones cloud de Claude Code: instala dependencias para que
# lint, check, test y test:e2e funcionen desde el primer comando.
set -euo pipefail

if [ "${CLAUDE_CODE_REMOTE:-}" != "true" ]; then
  exit 0
fi

cd "$CLAUDE_PROJECT_DIR"

# npm install (en lugar de npm ci) aprovecha node_modules si el contenedor ya lo tiene en caché.
npm install --no-audit --no-fund

# @playwright/test está fijado a la versión que coincide con el Chromium preinstalado
# en /opt/pw-browsers, así que no hace falta descargar navegadores.
# Esa versión espera un headless_shell que no viene instalado: los E2E usan el Chromium completo.
if [ -x /opt/pw-browsers/chromium ] && [ -n "${CLAUDE_ENV_FILE:-}" ]; then
  echo "export PW_CHROMIUM_PATH=/opt/pw-browsers/chromium" >> "$CLAUDE_ENV_FILE"
fi
