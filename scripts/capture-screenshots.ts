/**
 * Genera las capturas de la guía de usuario y del README en tema claro y oscuro (docs/usuario/img).
 *
 * Uso, con el build servido en local:
 *   npm run build && npm run preview -- --port 4173 &
 *   PW_CHROMIUM_PATH=/opt/pw-browsers/chromium node scripts/capture-screenshots.ts
 */
import { mkdirSync } from 'node:fs';
import { chromium, type Page } from '@playwright/test';

const BASE = process.env.BASE_URL ?? 'http://localhost:4173';
const OUT = 'docs/usuario/img';
const CHORDS = '{title: Mi progresión}\n{tempo: 120}\n{time: 4/4}\n| C | Am | F | G |';

mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch(
  process.env.PW_CHROMIUM_PATH ? { executablePath: process.env.PW_CHROMIUM_PATH } : {},
);

async function strum(page: Page, codes: string[]) {
  for (const code of codes) await page.keyboard.down(code);
  await page.waitForTimeout(120);
  for (const code of codes) await page.keyboard.up(code);
}

for (const theme of ['light', 'dark'] as const) {
  const shot = async (page: Page, name: string, element?: string) => {
    // El aviso «ya funciona sin conexión» tapa la esquina; se espera a que se retire solo.
    await page
      .getByText('PianoLab ya funciona sin conexión.')
      .waitFor({ state: 'hidden', timeout: 8000 })
      .catch(() => {});
    await (element ? page.locator(element) : page).screenshot({
      path: `${OUT}/${name}-${theme}.png`,
    });
  };

  // Primera visita: la bienvenida.
  const first = await browser.newContext({
    viewport: { width: 1280, height: 800 },
    colorScheme: theme,
  });
  const welcome = await first.newPage();
  await welcome.goto(BASE);
  await welcome.getByTestId('welcome').waitFor();
  await welcome.waitForTimeout(300);
  await shot(welcome, 'bienvenida');
  await first.close();

  // Uso habitual: la bienvenida ya vista y el permiso de MIDI concedido.
  const context = await browser.newContext({
    viewport: { width: 1280, height: 800 },
    colorScheme: theme,
  });
  await context.grantPermissions(['midi']);
  await context.addInitScript(() => localStorage.setItem('pianolab:welcome', 'done'));
  const page = await context.newPage();

  // Escenario: una canción de cuatro acordes tocada en modo estricto.
  await page.goto(`${BASE}/#/escenario`);
  await page.getByRole('button', { name: 'Escribir o importar una canción' }).click();
  await page.getByRole('textbox', { name: 'Texto de la canción' }).fill(CHORDS);
  await page.getByRole('button', { name: 'Guardar en la biblioteca' }).click();
  await page.getByTestId('stage-title').waitFor();
  await page.getByRole('radio', { name: 'Estricto' }).check({ force: true });
  await page.waitForTimeout(400);
  await shot(page, 'escenario');
  await page.getByTestId('stage-play').dispatchEvent('click');
  const status = page.getByTestId('stage-status');
  await status.getByText('Compás 1 de 4').waitFor({ timeout: 15_000 });
  await strum(page, ['KeyA', 'KeyD', 'KeyG']);
  await status.getByText('Compás 2 de 4').waitFor({ timeout: 10_000 });
  await strum(page, ['KeyH', 'KeyA', 'KeyD']);
  await status.getByText('Compás 3 de 4').waitFor({ timeout: 10_000 });
  await strum(page, ['KeyF', 'KeyH', 'KeyA']);
  await status.getByText('Compás 4 de 4').waitFor({ timeout: 10_000 });
  await strum(page, ['KeyG', 'KeyJ', 'KeyS']);
  await page.getByTestId('session-summary').waitFor({ timeout: 10_000 });
  await page.getByTestId('session-summary').scrollIntoViewIfNeeded();
  await page.waitForTimeout(300);
  await shot(page, 'resumen', '[data-testid="session-summary"]');

  // Historial por canción.
  await page
    .getByRole('button', { name: /Canciones/ })
    .first()
    .click();
  const panel = page.getByTestId('song-panel');
  await panel.getByRole('button', { name: 'Historial de Mi progresión' }).click();
  await panel.getByTestId('song-history').waitFor();
  await page.waitForTimeout(300);
  await shot(page, 'historial', '[data-testid="song-panel"]');
  await page.keyboard.press('Escape');

  // Laboratorio: los tres modos.
  await page.goto(`${BASE}/#/laboratorio`);
  await page.getByRole('radio', { name: 'Menor' }).check({ force: true });
  await page.getByRole('radio', { name: 'A', exact: true }).check({ force: true });
  await page.waitForTimeout(400);
  await shot(page, 'explorar');
  await page.goto(`${BASE}/#/laboratorio/escuchar`);
  await page.getByTestId('ear-mode').waitFor();
  await page.waitForTimeout(400);
  await shot(page, 'escuchar');
  await page.goto(`${BASE}/#/laboratorio/tocar`);
  await page.getByTestId('play-mode').waitFor();
  await page.getByText('Dominio por acorde').click();
  await page.waitForTimeout(400);
  await shot(page, 'tocar');

  // Ajustes con todos los grupos desplegados.
  await page.getByRole('button', { name: 'Ajustes' }).click();
  const dialog = page.getByRole('dialog', { name: 'Ajustes' });
  const toggle = dialog.getByTestId('settings-toggle-all');
  if ((await toggle.textContent())?.includes('Desplegar')) await toggle.click();
  await dialog.getByTestId('backup-settings').scrollIntoViewIfNeeded();
  await page.waitForTimeout(300);
  await shot(page, 'ajustes');
  await context.close();
}

await browser.close();
