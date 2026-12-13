import { expect, test } from '@playwright/test';

test('la primera vez sale la bienvenida, se puede saltar y no vuelve', async ({ page }) => {
  await page.goto('/');
  const dialog = page.getByRole('dialog', { name: 'Bienvenido a PianoLab' });
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: 'Saltar' }).click();
  await expect(dialog).toBeHidden();

  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Laboratorio de Acordes');
  await expect(page.getByTestId('welcome')).toBeHidden();
});

test('los tres pasos se hacen con el teclado y dejan lo elegido en Ajustes', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('/');
  await expect(page.getByRole('dialog', { name: 'Bienvenido a PianoLab' })).toBeVisible();
  // El diálogo se nombra con el título del paso, que cambia: se sigue por su identificador.
  const dialog = page.getByTestId('welcome');

  await dialog.getByText('Oscuro', { exact: true }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await dialog.getByRole('button', { name: 'Siguiente' }).press('Enter');
  await dialog.getByText('Latina', { exact: true }).click();
  await dialog.getByRole('button', { name: 'Siguiente' }).click();
  await expect(dialog.getByRole('heading', { name: '¿Tienes un teclado MIDI?' })).toBeFocused();
  await dialog.getByText('No por ahora').click();
  await dialog.getByRole('button', { name: 'Empezar' }).click();
  await expect(dialog).toBeHidden();

  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.getByRole('button', { name: 'Ajustes' }).click();
  const ajustes = page.getByRole('dialog', { name: 'Ajustes' });
  await expect(ajustes.getByRole('radio', { name: /Oscuro/ })).toBeChecked();
  await expect(ajustes.getByRole('radio', { name: /Latina/ })).toBeChecked();
});

test('Esc cierra la bienvenida y no vuelve a salir', async ({ page }) => {
  await page.goto('/');
  const dialog = page.getByRole('dialog', { name: 'Bienvenido a PianoLab' });
  await expect(dialog).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await page.reload();
  await expect(page.getByTestId('welcome')).toBeHidden();
});
