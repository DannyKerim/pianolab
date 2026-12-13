import { expect, test } from './fixtures';

test('elige un acorde, cambia de calidad y de notación', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByTestId('chord-symbol')).toHaveText('C');

  await page.getByRole('radio', { name: 'E', exact: true }).check({ force: true });
  await expect(page.getByTestId('chord-symbol')).toHaveText('E');
  await expect(page.getByTestId('chord-name')).toHaveText('E mayor');

  await page.getByRole('radio', { name: 'Menor' }).check({ force: true });
  await expect(page.getByTestId('chord-symbol')).toHaveText('Em');
  await expect(page.getByTestId('morph-text')).toHaveText(
    'La tercera baja de G# a G: de 4 a 3 semitonos.',
  );
  await expect(page.getByRole('button', { name: /^G 4, tercera del acorde/ })).toBeVisible();
  await expect(
    page.getByRole('button', { name: /^G sostenido 4, posición anterior/ }),
  ).toBeVisible();

  await page.getByRole('button', { name: 'Ajustes' }).click();
  const dialog = page.getByRole('dialog', { name: 'Ajustes' });
  await dialog.getByText('Latina', { exact: true }).click();
  await page.keyboard.press('Escape');

  await expect(page.getByTestId('chord-symbol')).toHaveText('Mim');
  await expect(page.getByTestId('chord-name')).toHaveText('Mi menor');
  await expect(page.getByTestId('morph-text')).toHaveText(
    'La tercera baja de Sol# a Sol: de 4 a 3 semitonos.',
  );
});

test('muestra estructura y sensación del acorde', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByText('1-3-5')).toBeVisible();
  await expect(page.getByText('4 semitonos (tercera mayor)')).toBeVisible();

  await expect(page.getByText('Let It Be')).toBeVisible();
  await page.getByRole('button', { name: 'C frente a aumentada' }).click();
  await expect(page.getByText(/la quinta sube de G a G#: de 7 a 8 semitonos/)).toBeVisible();
});

test('el teclado del ordenador toca el piano', async ({ page, isMobile }) => {
  test.skip(isMobile, 'El teclado físico solo aplica en escritorio.');
  await page.goto('/');
  // El Laboratorio se descarga bajo demanda: se espera a que esté pintado antes de pulsar.
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Laboratorio de Acordes');
  await page.keyboard.down('KeyA');
  await expect(page.getByRole('button', { name: /^C 4/ })).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.up('KeyA');
  await expect(page.getByRole('button', { name: /^C 4/ })).toHaveAttribute('aria-pressed', 'false');
});

test('el piano se descarga, queda en caché y suena sin conexión', async ({ page, context }) => {
  await page.goto('/');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);

  await page.getByRole('button', { name: 'Reproducir' }).click();
  // Tone.js se descarga bajo demanda: el primer acorde espera a tenerlo y no se pierde.
  const status = page.getByTestId('audio-status');
  await expect(status).toContainText('Piano listo', { timeout: 30_000 });

  const cached = await page.evaluate(
    async () => (await (await caches.open('pianolab-samples')).keys()).length,
  );
  expect(cached).toBeGreaterThan(10);

  await context.setOffline(true);
  await page.reload();
  await page.getByRole('button', { name: 'Reproducir' }).click();
  await expect(page.getByTestId('audio-status')).toContainText('Piano listo', { timeout: 30_000 });
  await context.setOffline(false);
});

test('muestra la otra notación junto al acorde si se activa en Ajustes', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Ajustes' }).click();
  const dialog = page.getByRole('dialog', { name: 'Ajustes' });
  await dialog.getByText('Latina', { exact: true }).click();
  await dialog
    .getByRole('switch', { name: 'Mostrar también la otra notación' })
    .check({ force: true });
  await page.keyboard.press('Escape');

  await page.getByRole('radio', { name: 'Menor' }).check({ force: true });
  await page.getByRole('radio', { name: 'Re', exact: true }).check({ force: true });
  const symbol = page.getByTestId('chord-symbol');
  await expect(symbol).toContainText('Rem');
  await expect(symbol.getByTestId('alt-name')).toHaveText('Dm');

  await page.reload();
  await page.getByRole('radio', { name: 'Re', exact: true }).check({ force: true });
  await expect(page.getByTestId('chord-symbol').getByTestId('alt-name')).toHaveText('D');
});

test('los modos viven bajo Laboratorio en el menú lateral y se pliegan', async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, 'El menú lateral solo existe en escritorio.');
  await page.goto('/');
  const modes = page.getByRole('list', { name: 'Modos del Laboratorio' });
  await expect(modes.getByRole('link', { name: 'Explorar' })).toHaveAttribute(
    'aria-current',
    'true',
  );

  await modes.getByRole('link', { name: 'Escuchar' }).click();
  await expect(page).toHaveURL(/#\/laboratorio\/escuchar$/);
  await expect(page.getByTestId('ear-mode')).toBeVisible();

  await page.getByRole('link', { name: /^Laboratorio/ }).click();
  await expect(modes).toBeHidden();
  await page.getByRole('link', { name: /^Laboratorio/ }).click();
  await expect(modes).toBeVisible();
});

test('la ruta sugerida ya no existe', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByTestId('route-bar')).toHaveCount(0);
  await expect(page.getByText('Ruta sugerida')).toHaveCount(0);
});

test('sin raíz el piano es libre y dice qué acorde se toca', async ({ page, isMobile }) => {
  test.skip(isMobile, 'Usa el teclado físico.');
  await page.goto('/');
  await page.getByRole('radio', { name: 'Libre' }).check({ force: true });
  await expect(page.getByTestId('chord-symbol')).toHaveText('Libre');

  await page.keyboard.down('KeyA');
  await page.keyboard.down('KeyD');
  await page.keyboard.down('KeyG');
  await expect(page.getByTestId('chord-symbol')).toHaveText('C');
  await expect(page.getByTestId('chord-name')).toHaveText('C mayor');
  await page.keyboard.up('KeyA');
  await page.keyboard.up('KeyD');
  await page.keyboard.up('KeyG');
  await expect(page.getByTestId('chord-symbol')).toHaveText('C');

  await page.getByRole('radio', { name: 'D', exact: true }).check({ force: true });
  await expect(page.getByTestId('free-badge')).toHaveCount(0);
});

test('al cambiar de calidad el selector marca de dónde se viene', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('radio', { name: 'Menor' }).check({ force: true });
  const quality = page.getByRole('group', { name: 'Calidad' });
  await expect(quality.getByText('antes')).toHaveCount(0);
  await expect(quality.getByRole('radio', { name: 'Mayor' })).toHaveAttribute(
    'title',
    'Calidad anterior',
  );
  await expect(page.getByRole('button', { name: /posición anterior/ })).toBeVisible();
});

test('en piano libre el piano no sube ni baja al tocar notas, intervalos o acordes', async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, 'Usa el teclado físico.');
  await page.goto('/');
  await page.getByRole('radio', { name: 'Libre' }).check({ force: true });
  const piano = page.getByRole('group', { name: 'Teclado de piano' });
  const top = async () => (await piano.boundingBox())!.y;
  const initial = await top();

  const steps: [string, string][] = [
    ['KeyA', 'una nota'],
    ['KeyS', 'dos notas sin acorde'],
    ['KeyD', 'un acorde'],
    ['KeyG', 'un acorde de cuatro notas'],
    ['KeyJ', 'cinco notas sin acorde'],
  ];
  for (const [code, step] of steps) {
    await page.keyboard.down(code);
    expect(await top(), step).toBe(initial);
  }
  for (const [code] of steps) await page.keyboard.up(code);
  expect(await top()).toBe(initial);
});

test('el recuadro del acorde es compacto y mide lo mismo en cualquier estado', async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, 'Mide el layout de escritorio.');
  await page.setViewportSize({ width: 1366, height: 700 });
  await page.goto('/');
  const box = page.locator('section[aria-labelledby="acorde-actual"]');
  const height = async () => Math.round((await box.boundingBox())!.height);

  const normal = await height();
  expect(normal).toBeLessThanOrEqual(125);

  await page.getByRole('combobox', { name: 'Tonalidad' }).selectOption('major-0');
  const withKey = await height();
  expect(withKey).toBeLessThanOrEqual(135);

  await page.getByRole('radio', { name: 'Libre' }).check({ force: true });
  const free = await height();
  expect(free).toBeLessThanOrEqual(135);
  for (const code of ['KeyA', 'KeyD', 'KeyG']) {
    await page.keyboard.down(code);
    expect(await height()).toBe(free);
  }
});
