import { createRequire } from 'node:module';
import { expect, test, type Page } from './fixtures';

const AXE_PATH = createRequire(import.meta.url).resolve('axe-core');

interface Violation {
  id: string;
  impact: string | null;
  help: string;
  nodes: { target: unknown[]; html: string }[];
}

/** Pasa axe por la página y falla ante cualquier infracción seria o crítica (#85). */
async function audit(page: Page, label: string, include?: string) {
  await page.addScriptTag({ path: AXE_PATH });
  const violations = await page.evaluate(async (scope) => {
    const axe = (
      window as unknown as { axe: { run(ctx: unknown): Promise<{ violations: Violation[] }> } }
    ).axe;
    const result = await axe.run(scope ? { include: [[scope]] } : document);
    return result.violations;
  }, include);
  const serious = violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
  const detail = serious
    .map(
      (v) =>
        `${v.id} (${v.impact}): ${v.help}\n` +
        v.nodes
          .slice(0, 3)
          .map((n) => `   ${JSON.stringify(n.target)} ${n.html.slice(0, 120)}`)
          .join('\n'),
    )
    .join('\n');
  expect(serious.length, `${label}\n${detail}`).toBe(0);
}

async function inTheme(page: Page, theme: 'light' | 'dark') {
  await page.emulateMedia({ colorScheme: theme });
  await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
}

for (const theme of ['light', 'dark'] as const) {
  test.describe(`axe, tema ${theme}`, () => {
    test('Laboratorio: Explorar, Escuchar y Tocar', async ({ page }) => {
      await page.emulateMedia({ colorScheme: theme });
      await page.goto('/#/laboratorio');
      await inTheme(page, theme);
      await expect(page.getByRole('heading', { level: 1 })).toHaveText('Laboratorio de Acordes');
      await audit(page, `Explorar (${theme})`);
      await page.goto('/#/laboratorio/escuchar');
      await expect(page.getByTestId('ear-mode')).toBeVisible();
      await audit(page, `Escuchar (${theme})`);
      await page.goto('/#/laboratorio/tocar');
      await expect(page.getByTestId('play-mode')).toBeVisible();
      await audit(page, `Tocar (${theme})`);
    });

    test('Escenario: vacío, con canción y panel de canciones', async ({ page }) => {
      await page.emulateMedia({ colorScheme: theme });
      await page.goto('/#/escenario');
      await inTheme(page, theme);
      await expect(page.getByTestId('stage-empty')).toBeVisible();
      await audit(page, `Escenario vacío (${theme})`);

      await page.getByRole('button', { name: 'Escribir o importar una canción' }).click();
      await page
        .getByRole('textbox', { name: 'Texto de la canción' })
        .fill('{title: Prueba de accesibilidad}\n{tempo: 120}\n{time: 4/4}\n| C | Am | F | G |');
      await page.getByRole('button', { name: 'Guardar en la biblioteca' }).click();
      await expect(page.getByTestId('stage-title')).toHaveText('Prueba de accesibilidad');
      await audit(page, `Escenario con canción (${theme})`);

      await page
        .getByRole('button', { name: /Canciones/ })
        .first()
        .click();
      const panel = page.getByTestId('song-panel');
      await expect(panel).toBeVisible();
      await panel.getByRole('button', { name: 'Historial de Prueba de accesibilidad' }).click();
      await expect(panel.getByTestId('song-history')).toBeVisible();
      await audit(page, `Panel de canciones (${theme})`, '[data-testid="song-panel"]');
    });

    test('Ajustes con todos los grupos desplegados', async ({ page }) => {
      await page.emulateMedia({ colorScheme: theme });
      await page.goto('/');
      await inTheme(page, theme);
      await page.getByRole('button', { name: 'Ajustes' }).click();
      const dialog = page.getByRole('dialog', { name: 'Ajustes' });
      await expect(dialog).toBeVisible();
      const toggle = dialog.getByTestId('settings-toggle-all');
      if ((await toggle.textContent())?.includes('Desplegar')) await toggle.click();
      await audit(page, `Ajustes (${theme})`, 'dialog[open]');
    });
  });
}

test('el resumen de sesión del Escenario no tiene infracciones', async ({ page }) => {
  await page.goto('/#/escenario');
  await page.getByRole('button', { name: 'Escribir o importar una canción' }).click();
  await page
    .getByRole('textbox', { name: 'Texto de la canción' })
    .fill('{title: Resumen}\n{tempo: 220}\n{time: 4/4}\n| C | Am | F | G |');
  await page.getByRole('button', { name: 'Guardar en la biblioteca' }).click();
  await expect(page.getByTestId('stage-title')).toHaveText('Resumen');
  await page.getByRole('radio', { name: 'Fluido' }).check({ force: true });
  await page.getByTestId('stage-play').dispatchEvent('click');
  await expect(page.getByTestId('session-summary')).toBeVisible({ timeout: 25_000 });
  await audit(page, 'Resumen de sesión');
});

test('la bienvenida no tiene infracciones y se maneja con el teclado', async ({ browser }) => {
  // Sin el fixture: es la primera visita.
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto('/');
  const dialog = page.getByTestId('welcome');
  await expect(dialog).toBeVisible();
  await audit(page, 'Bienvenida', '[data-testid="welcome"]');
  // El foco queda dentro del diálogo modal.
  await page.keyboard.press('Tab');
  await expect(dialog.locator(':focus')).toHaveCount(1);
  await context.close();
});

test('los veredictos se anuncian en una región en vivo', async ({ page }) => {
  await page.goto('/#/laboratorio/tocar');
  // El veredicto del acorde pedido es una región en vivo educada: el lector anuncia cada cambio.
  const verdict = page.getByTestId('verdict').first();
  await expect(verdict).toBeAttached();
  await expect(verdict).toHaveAttribute('aria-live', 'polite');
  await expect(verdict).toHaveAttribute('role', 'status');
});
