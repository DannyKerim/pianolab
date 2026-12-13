import { expect, test, type Page } from './fixtures';

/** En escritorio los modos van bajo Laboratorio en el menú lateral; en móvil, en la página. */
async function openMode(page: Page, mode: 'Explorar' | 'Escuchar') {
  const link = page
    .getByRole('list', { name: 'Modos del Laboratorio' })
    .getByRole('link', { name: mode });
  if (await link.isVisible()) await link.click();
  else await page.getByRole('radio', { name: mode }).check({ force: true });
}

test('de explorar Am a Am como vi en Do mayor a tocar la progresión de los 50, sin salir del Laboratorio', async ({
  page,
}) => {
  await page.goto('/');
  await page.getByRole('radio', { name: 'A', exact: true }).check({ force: true });
  await page.getByRole('radio', { name: 'Menor' }).check({ force: true });
  await expect(page.getByTestId('chord-symbol')).toHaveText('Am');

  await expect(page.getByTestId('function-panel')).toContainText('Elige una en el selector');
  await page.getByRole('button', { name: /Usar C mayor: Am es vi/ }).click();
  await expect(page.getByTestId('function-numeral')).toHaveText('vi');
  await expect(page.getByTestId('function-name')).toHaveText('Tónica');
  await expect(page.getByRole('button', { name: /^vi: A menor, Relativo/ })).toHaveAttribute(
    'aria-pressed',
    'true',
  );

  await page.getByRole('button', { name: /Biblioteca de progresiones/ }).click();
  await page.getByRole('button', { name: /La de los 50/ }).click();
  await page.getByRole('button', { name: 'Reproducir progresión' }).click();

  const strip = page.getByTestId('progression-strip').getByRole('listitem');
  await expect(strip.nth(0)).toHaveAttribute('aria-current', 'step');
  await expect(page.getByTestId('chord-symbol')).toHaveText('C');
  // A 84 BPM cada compás dura unos 2,9 s.
  await expect(strip.nth(1)).toHaveAttribute('aria-current', 'step', { timeout: 6000 });
  await expect(page.getByTestId('chord-symbol')).toHaveText('Am');
  await expect(page.getByRole('button', { name: /^C 4|^A 4/ }).first()).toBeVisible();

  await page.getByRole('button', { name: 'Detener' }).click();
  await expect(page.getByRole('button', { name: 'Reproducir progresión' })).toBeVisible();
  await expect(page).toHaveURL(/#\/laboratorio$|\/$/);
});

test('la tira de tonalidad y el círculo de quintas cargan acordes en el teclado', async ({
  page,
}) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Círculo de quintas' }).click();
  await page.getByRole('button', { name: 'G mayor, 1 sostenido' }).click();
  await expect(page.getByRole('combobox', { name: 'Tonalidad' })).toHaveValue('major-7');

  await page.getByRole('button', { name: /^V: D mayor, Dominante/ }).click();
  await expect(page.getByTestId('chord-symbol')).toHaveText('D');
  await expect(page.getByRole('button', { name: /^D 4, raíz del acorde/ })).toBeVisible();
  // La función no depende solo del color: lleva palabra.
  await expect(page.getByRole('button', { name: /^V: D mayor/ })).toContainText('Dominante');
});

test('la inversión mueve la nota más grave y sugiere la de menor movimiento', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('slider', { name: 'Inversión del acorde' }).fill('1');
  await expect(page.getByTestId('inversion-label')).toHaveText('1.ª inversión');
  await expect(
    page.getByRole('button', { name: /^C 5, raíz del acorde, la nota que pasa arriba/ }),
  ).toBeVisible();

  await page.getByRole('radio', { name: 'F', exact: true }).check({ force: true });
  await page.getByRole('button', { name: /Sugerir la inversión más cercana/ }).click();
  // Partiendo de Do en primera inversión (Mi-Sol-Do), lo más cercano para Fa es el estado fundamental.
  await expect(page.getByTestId('inversion-suggestion')).toContainText(
    /fundamental.*3\s+semitonos/s,
  );
});

test('el reto auditivo guarda el resultado y lo recuerda tras recargar', async ({ page }) => {
  await page.goto('/');
  await openMode(page, 'Escuchar');
  await page.getByRole('button', { name: 'Empezar', exact: true }).click();
  await page.getByTestId('ear-options').getByRole('button').first().click();
  await expect(page.getByTestId('ear-feedback')).not.toBeEmpty();
  await expect(page.getByTestId('ear-score')).toContainText('de 1');

  // El resultado llega a IndexedDB antes de recargar.
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          new Promise<number>((resolve) => {
            const open = indexedDB.open('pianolab');
            open.onsuccess = () => {
              const request = open.result
                .transaction('chordMastery')
                .objectStore('chordMastery')
                .count();
              request.onsuccess = () => resolve(request.result);
            };
          }),
      ),
    )
    .toBe(1);

  await page.reload();
  await openMode(page, 'Escuchar');
  await expect(page.getByTestId('ear-mastery')).toContainText(/Nivel 1 de 5|1 fallo/);
});

test('tras responder el piano se colorea y se pueden comparar las respuestas', async ({ page }) => {
  await page.goto('/');
  await openMode(page, 'Escuchar');
  await page.getByRole('button', { name: 'Empezar', exact: true }).click();

  const piano = page.getByRole('group', { name: 'Piano para buscar el acorde de oído' });
  await expect(piano).toBeVisible();
  await expect(piano.getByRole('button', { name: /nota del acorde/ })).toHaveCount(0);

  await page.getByTestId('ear-options').getByRole('button').first().click();
  await expect(page.getByRole('group', { name: 'Así se ve el acorde' })).toBeVisible();
  await expect(
    page.getByRole('group', { name: 'Así se ve el acorde' }).getByRole('button', {
      name: /nota del acorde/,
    }),
  ).toHaveCount(3);

  const compare = page.getByTestId('ear-compare-options');
  await expect(compare.getByRole('button')).toHaveCount(2);
  await compare.getByRole('button').nth(1).click();
  await expect(compare.getByRole('button').nth(1)).toHaveAttribute('aria-pressed', 'true');
});

test('el reto auditivo no cae en el patrón mayor, menor, mayor, menor', async ({ page }) => {
  await page.goto('/');
  await openMode(page, 'Escuchar');
  await page.getByRole('button', { name: 'Empezar', exact: true }).click();
  const seen: string[] = [];
  for (let index = 0; index < 12; index++) {
    await page.getByTestId('ear-options').getByRole('button').first().click();
    const feedback = (await page.getByTestId('ear-feedback').textContent()) ?? '';
    // Siempre se responde Mayor: acierta cuando el acorde era mayor.
    seen.push(feedback.startsWith('Correcto') ? 'M' : 'm');
    await page.getByRole('button', { name: 'Siguiente' }).click();
  }
  const alternating = seen.every((value, i) => i === 0 || value !== seen[i - 1]);
  expect(alternating, seen.join('')).toBe(false);
});

test('la progresión y el reto auditivo funcionan sin conexión', async ({ page, context }) => {
  await page.goto('/');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);

  await context.setOffline(true);
  await page.reload();
  await page.getByRole('button', { name: /Biblioteca de progresiones/ }).click();
  await page.getByRole('button', { name: /ii-V-I/ }).click();
  await expect(page.getByTestId('progression-strip').getByRole('listitem')).toHaveCount(3);
  await openMode(page, 'Escuchar');
  await page.getByRole('button', { name: 'Empezar', exact: true }).click();
  await expect(page.getByTestId('ear-options')).toBeVisible();
  await context.setOffline(false);
});

test('el teclado del ordenador sigue tocando con una tonalidad activa', async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, 'El teclado físico solo aplica en escritorio.');
  await page.goto('/');
  await page.getByRole('combobox', { name: 'Tonalidad' }).selectOption('major-0');
  await page.keyboard.down('KeyA');
  await expect(page.getByRole('button', { name: /^C 4/ })).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.up('KeyA');
});
