import { expect, test, type Page } from './fixtures';
import { CHROMIUM_PATH } from '../../playwright.config';

// Chromium sustituye el micrófono por un pitido sintético y concede el permiso sin preguntar.
test.use({
  launchOptions: {
    ...(CHROMIUM_PATH ? { executablePath: CHROMIUM_PATH } : {}),
    args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'],
  },
  permissions: ['microphone'],
});

async function openTocar(page: Page) {
  const link = page
    .getByRole('list', { name: 'Modos del Laboratorio' })
    .getByRole('link', { name: 'Tocar' });
  if (await link.isVisible()) await link.click();
  else await page.getByRole('radio', { name: 'Tocar' }).check({ force: true });
  await expect(page.getByTestId('play-mode')).toBeVisible();
}

test('escucha con el micrófono: worklet, Worker y 60 fps en el hilo principal', async ({
  page,
}) => {
  await page.goto('/');
  await openTocar(page);
  // En móvil la barra fija tapa los controles de abajo: se pulsa sin depender de la posición.
  await page.getByTestId('mic-enable').dispatchEvent('click');
  await expect(page.getByTestId('mic-status')).toContainText('Escuchando');
  // El Worker manda ventanas: el nivel deja el valor inicial (-90 dB) en cuanto llega la primera.
  await expect(page.getByTestId('listen-indicator')).toBeVisible();
  await expect
    .poll(async () => page.getByRole('meter').getAttribute('aria-valuenow'))
    .not.toBe('-90');

  // Fotogramas de render durante dos segundos con la escucha activa.
  const intervals = await page.evaluate(
    () =>
      new Promise<number[]>((resolve) => {
        const times: number[] = [];
        const step = (time: number) => {
          times.push(time);
          if (time - (times[0] as number) < 2000) requestAnimationFrame(step);
          else resolve(times.slice(1).map((value, index) => value - (times[index] as number)));
        };
        requestAnimationFrame(step);
      }),
  );
  const sorted = [...intervals].sort((a, b) => a - b);
  const median = sorted[Math.floor(sorted.length / 2)] as number;
  expect(median).toBeLessThan(20);
  expect(intervals.length).toBeGreaterThan(90);

  await page.getByRole('button', { name: 'Dejar de escuchar' }).dispatchEvent('click');
  await expect(page.getByTestId('mic-enable')).toBeVisible();
});
