import { expect, test, type Page } from './fixtures';

/** Escribe una canción de cuatro acordes en el editor, la guarda y la deja abierta. */
async function openFourChords(page: Page, tempo: number) {
  await page.goto('/#/escenario');
  await page.getByRole('button', { name: 'Escribir o importar una canción' }).click();
  await page
    .getByRole('textbox', { name: 'Texto de la canción' })
    .fill(`{title: Cuatro acordes}\n{tempo: ${tempo}}\n{time: 4/4}\n| C | Am | F | G |`);
  // Al guardar, el panel se cierra y la canción queda abierta en el Escenario.
  await page.getByRole('button', { name: 'Guardar en la biblioteca' }).click();
  await expect(page.getByTestId('stage-title')).toHaveText('Cuatro acordes');
}

async function chooseMode(page: Page, name: 'Estricto' | 'Fluido') {
  await page.getByRole('radio', { name }).check({ force: true });
  await expect(page.getByTestId('mode-help')).toContainText(
    name === 'Estricto' ? 'La canción espera' : 'sigue al tempo',
  );
}

/** Pulsa y suelta un acorde con el teclado del ordenador (A = Do4, D = Mi4...). */
async function strum(page: Page, codes: string[]) {
  for (const code of codes) await page.keyboard.down(code);
  await page.waitForTimeout(120);
  for (const code of codes) await page.keyboard.up(code);
}

test('en fluido la canción sigue sola y el resumen lleva a practicar un acorde', async ({
  page,
}) => {
  await openFourChords(page, 200);
  await chooseMode(page, 'Fluido');
  await page.getByTestId('stage-play').dispatchEvent('click');
  await expect(page.getByTestId('stage-score')).toBeVisible();
  // Sin tocar nada, la canción termina y el resumen marca los cuatro compases como sin acertar.
  const summary = page.getByTestId('session-summary');
  await expect(summary).toBeVisible({ timeout: 20_000 });
  await expect(page.getByTestId('summary-heat').getByRole('listitem')).toHaveCount(4);
  await expect(page.getByTestId('summary-accuracy')).toContainText('0 %');
  await expect(page.getByTestId('chord-rail').locator('[data-mark="empty"]')).toHaveCount(4);
  await summary.getByRole('button', { name: 'Practicar C en el Laboratorio' }).click();
  await expect(page).toHaveURL(/#\/laboratorio\/tocar$/);
  await expect(page.getByTestId('play-focus')).toContainText('Practicando C');
});

test('en estricto la canción espera cada acorde y el resumen cuenta los fallos', async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, 'El teclado del ordenador solo aplica en escritorio.');
  await openFourChords(page, 120);
  await chooseMode(page, 'Estricto');
  await page.getByTestId('stage-play').dispatchEvent('click');
  const status = page.getByTestId('stage-status');
  await expect(status).toContainText('Compás 1 de 4', { timeout: 15_000 });
  await expect(page.getByTestId('stage-waiting')).toContainText('toca C');
  // Un intento fallido (Do menor) y después el acorde bueno.
  await strum(page, ['KeyA', 'KeyE', 'KeyG']);
  await strum(page, ['KeyA', 'KeyD', 'KeyG']);
  await expect(page.getByTestId('score-timing')).toContainText('tras 1 fallo');
  await expect(status).toContainText('Compás 2 de 4', { timeout: 10_000 });
  await strum(page, ['KeyH', 'KeyA', 'KeyD']);
  await expect(status).toContainText('Compás 3 de 4', { timeout: 10_000 });
  await strum(page, ['KeyF', 'KeyH', 'KeyA']);
  await expect(status).toContainText('Compás 4 de 4', { timeout: 10_000 });
  await strum(page, ['KeyG', 'KeyJ', 'KeyS']);
  const summary = page.getByTestId('session-summary');
  await expect(summary).toBeVisible({ timeout: 10_000 });
  // Tres a la primera y uno tras fallar (parcial): (3 + 0,5) / 4.
  await expect(page.getByTestId('summary-accuracy')).toContainText('88 %');
  await expect(page.getByTestId('summary-review')).toContainText('falló 1 de 1 vez');
  await expect(page.getByTestId('summary-comparison')).toContainText('primera sesión');
});
