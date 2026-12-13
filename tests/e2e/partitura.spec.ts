import { expect, test, type Page } from './fixtures';

async function enableStaff(page: Page) {
  await page.getByRole('button', { name: 'Ajustes' }).click();
  const dialog = page.getByRole('dialog', { name: 'Ajustes' });
  await dialog.getByText('Partitura y teclado').click();
  await dialog
    .getByRole('switch', { name: 'Ver los acordes en pentagrama' })
    .check({ force: true });
  await dialog
    .getByRole('switch', { name: 'Pegatinas con el nombre de las teclas' })
    .check({ force: true });
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
}

test('el Escenario muestra la canción en partitura a dos manos con la barra que avanza', async ({
  page,
}) => {
  await page.goto('/#/escenario');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Escenario');
  await page.getByRole('button', { name: 'Probar con canciones de ejemplo' }).click();
  await expect(page.getByTestId('stage-title')).not.toHaveText('Ninguna canción abierta');
  await enableStaff(page);

  await page.getByRole('button', { name: 'Canciones', exact: true }).click();
  await page.getByRole('button', { name: 'Abrir Canon en Re' }).click();
  const staff = page.getByTestId('staff');
  await expect(staff).toBeVisible();
  await expect(page.getByTestId('chord-rail')).toHaveCount(0);
  await expect(staff.getByRole('group', { name: /Partitura: 16 compases/ })).toBeVisible();
  // La chuleta del teclado está en las teclas blancas.
  await expect(page.getByTestId('key-sticker').first()).toBeVisible();

  await page.locator('summary', { hasText: 'Manos' }).click();
  await page.getByRole('switch', { name: 'Tocar a dos manos' }).check({ force: true });
  await expect(staff).toHaveAttribute('aria-label', 'Partitura a dos manos');

  await page.getByTestId('stage-preview').dispatchEvent('click');
  await expect(page.getByTestId('staff-playhead')).toBeVisible({ timeout: 15_000 });
  await expect(staff.locator('[data-active="true"]').first()).toBeAttached();
  await page.getByTestId('stage-play').dispatchEvent('click');
  await expect(page.getByTestId('staff-playhead')).toHaveCount(0);
});

test('Tocar dibuja la progresión en partitura', async ({ page }) => {
  await page.goto('/#/laboratorio/tocar');
  await enableStaff(page);
  await page.getByRole('radio', { name: 'Progresión' }).dispatchEvent('click');
  const staff = page.getByTestId('staff');
  await expect(staff).toBeVisible();
  await expect(page.getByTestId('play-steps')).toHaveCount(0);
  await expect(staff.getByRole('button', { name: /^Ver y oír / }).first()).toBeVisible();
});
