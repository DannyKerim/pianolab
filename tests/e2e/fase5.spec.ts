import { expect, test, type Page } from './fixtures';

async function openEscenario(page: Page) {
  await page.goto('/#/escenario');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Escenario');
}

async function openWithExamples(page: Page) {
  await openEscenario(page);
  // La biblioteca se lee de IndexedDB: se espera a que el botón de los ejemplos esté usable.
  await page.getByRole('button', { name: 'Probar con canciones de ejemplo' }).click();
  await expect(page.getByTestId('stage-title')).not.toHaveText('Ninguna canción abierta');
}

test('abre una canción de ejemplo con carril, letra y acordes con función', async ({ page }) => {
  await openWithExamples(page);
  const rail = page.getByTestId('chord-rail');
  await expect(rail).toBeVisible();
  // Cada acorde lleva número romano y el nombre de su función, no solo color.
  await expect(rail.getByText('Tónica').first()).toBeVisible();
  await expect(page.getByTestId('lyrics')).toBeVisible();
  await expect(page.getByTestId('stage-next')).toBeVisible();
});

test('reproduce con cuenta previa, avanza por los acordes y se detiene', async ({ page }) => {
  await openWithExamples(page);
  await page.getByTestId('stage-play').dispatchEvent('click');
  await expect(page.getByTestId('stage-status')).toContainText('Cuenta previa');
  // Tras el compás de cuenta, suena el primer acorde y el siguiente ya está a la vista.
  await expect(page.getByTestId('stage-status')).toContainText('Compás 1 de', { timeout: 15_000 });
  await expect(page.getByTestId('stage-symbol')).not.toHaveText('–');
  await expect(page.getByTestId('stage-next-symbol')).not.toHaveText('–');
  await expect(page.getByTestId('chord-rail').locator('[data-current="true"]')).toHaveCount(1);
  await page.getByTestId('stage-play').dispatchEvent('click');
  await expect(page.getByTestId('stage-status')).toHaveText('Parado');
});

test('transporta la canción y guarda la versión en la biblioteca', async ({ page }) => {
  await openWithExamples(page);
  const first = await page
    .getByTestId('chord-rail')
    .locator('[data-event="0"]')
    .locator('span.text-lg')
    .innerText();
  await page.getByRole('button', { name: 'Subir la tonalidad un semitono' }).click();
  await expect(page.getByTestId('transpose-note')).toContainText('+1 semitonos');
  const moved = await page
    .getByTestId('chord-rail')
    .locator('[data-event="0"]')
    .locator('span.text-lg')
    .innerText();
  expect(moved).not.toBe(first);

  await page.getByRole('button', { name: 'Guardar esta versión' }).click();
  await page.getByRole('button', { name: 'Canciones', exact: true }).click();
  await expect(page.getByTestId('song-library')).toContainText('Transportada +1');
});

test('el editor señala los errores con su línea y no pierde el texto', async ({ page }) => {
  await openEscenario(page);
  await page.getByRole('button', { name: 'Escribir o importar una canción' }).click();
  const text = page.getByRole('textbox', { name: 'Texto de la canción' });
  const source = '{title: Prueba}\n{key: Q}\n[C]uno [Xyz]dos [G]tres\n| C | G |';
  await text.fill(source);
  await expect(page.getByTestId('song-error-count')).toContainText('1 error y 1 aviso');
  await expect(page.getByTestId('song-errors')).toContainText('Línea 2');
  await expect(page.getByTestId('song-errors')).toContainText('Línea 3');
  await expect(text).toHaveValue(source);

  // Cerrar el panel y volver a abrirlo conserva el texto.
  await page.getByRole('button', { name: 'Cerrar canciones' }).click();
  await page.getByRole('button', { name: 'Canciones', exact: true }).click();
  await page.getByRole('tab', { name: 'Editor' }).click();
  await expect(page.getByRole('textbox', { name: 'Texto de la canción' })).toHaveValue(source);

  // Tampoco se pierde al recargar la página.
  await page.reload();
  await expect(page.getByTestId('draft-note')).toBeVisible();
  await page.getByRole('button', { name: 'Seguir editando' }).click();
  await expect(page.getByRole('textbox', { name: 'Texto de la canción' })).toHaveValue(source);
});

test('guarda una canción escrita, la busca y la recupera tras recargar', async ({ page }) => {
  await openEscenario(page);
  await page.getByRole('button', { name: 'Escribir o importar una canción' }).click();
  await page
    .getByRole('textbox', { name: 'Texto de la canción' })
    .fill('{title: Zarzuela única}\n{artist: Prueba}\n{key: Am}\n| Am | Dm | E7 | Am |');
  await page.getByRole('button', { name: 'Guardar en la biblioteca' }).click();
  await expect(page.getByTestId('stage-title')).toHaveText('Zarzuela única');

  await page.reload();
  await expect(page.getByTestId('stage-title')).toHaveText('Zarzuela única');
  await page.getByRole('button', { name: 'Canciones', exact: true }).click();
  await page.getByRole('searchbox', { name: 'Buscar' }).fill('zarzuela');
  await expect(page.getByTestId('song-count')).toContainText('1 canción');
  await page.getByRole('searchbox', { name: 'Buscar' }).fill('inexistente');
  await expect(page.getByTestId('song-library')).toContainText('Ninguna canción coincide');
});

test('el bucle de una sección marca A y B en el carril', async ({ page }) => {
  await openWithExamples(page);
  await page.getByText('Bucle A-B', { exact: true }).click();
  await page.getByRole('radio', { name: 'Sección' }).check({ force: true });
  await expect(page.getByTestId('chord-rail').getByTitle('Inicio del bucle')).toBeVisible();
  await expect(page.getByTestId('chord-rail').getByTitle('Final del bucle')).toBeVisible();
  await expect(page.getByTestId('loop-note')).toContainText('sin hueco');
});

test('la banda y el metrónomo se configuran en el Escenario y en los Ajustes', async ({ page }) => {
  await openWithExamples(page);
  await page.getByText('Banda y metrónomo', { exact: true }).click();
  await page.getByLabel('Estilo').first().selectOption('vals');
  await expect(page.getByTestId('stage-controls').getByText('En tres')).toBeVisible();
  await page.getByRole('button', { name: 'Ajustes' }).click({ force: true });
  const settings = page.getByRole('dialog', { name: 'Ajustes' });
  // Los ajustes están agrupados: el audio y el Escenario viven en su propio grupo plegable.
  await expect(settings.getByLabel('Estilo')).toBeHidden();
  await settings.getByText('Audio y Escenario', { exact: true }).click();
  await expect(settings.getByLabel('Estilo')).toHaveValue('vals');
  await expect(settings.getByRole('slider', { name: 'Bajo' })).toBeVisible();
});

test('los ajustes se agrupan por funcionalidad y cada grupo se pliega y se despliega', async ({
  page,
}) => {
  await openEscenario(page);
  await page.getByRole('button', { name: 'Ajustes' }).click({ force: true });
  const settings = page.getByRole('dialog', { name: 'Ajustes' });
  const validation = settings.getByTestId('settings-group-validacion');
  await expect(settings.getByText('Exigir la octava exacta')).toBeHidden();
  await validation.getByText('Validación de acordes', { exact: true }).click();
  await expect(settings.getByText('Exigir la octava exacta')).toBeVisible();
  await validation.getByText('Validación de acordes', { exact: true }).click();
  await expect(settings.getByText('Exigir la octava exacta')).toBeHidden();

  await settings.getByTestId('settings-toggle-all').click();
  await expect(settings.getByText('Exigir la octava exacta')).toBeVisible();
  await expect(settings.getByText('Grabar mis sesiones MIDI')).toBeVisible();

  // Se recuerda al recargar.
  await page.reload();
  await page.getByRole('button', { name: 'Ajustes' }).click({ force: true });
  await expect(
    page.getByRole('dialog', { name: 'Ajustes' }).getByText('Exigir la octava exacta'),
  ).toBeVisible();
});

test('la biblioteca y la última canción siguen ahí sin conexión', async ({ page, context }) => {
  await openWithExamples(page);
  const title = await page.getByTestId('stage-title').innerText();
  // Sin conexión solo se recarga si el service worker ya terminó de precachear la app.
  await page.evaluate(() => navigator.serviceWorker.ready);
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByTestId('stage-title')).toHaveText(title);
  await context.setOffline(false);
});
