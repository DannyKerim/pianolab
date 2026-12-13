import { test as base } from '@playwright/test';

export { expect, type Page } from '@playwright/test';

/**
 * Todos los E2E parten con la bienvenida de primer uso ya vista, como un usuario que vuelve; la
 * propia bienvenida se prueba en `bienvenida.spec.ts`, que usa el `test` de Playwright.
 */
export const test = base.extend({
  page: async ({ page, context }, use) => {
    // El permiso de MIDI ya concedido: la app conecta sola, como para quien ya lo aceptó antes.
    await context.grantPermissions(['midi']);
    await page.addInitScript(() => {
      try {
        localStorage.setItem('pianolab:welcome', 'done');
      } catch {
        // Sin almacenamiento la bienvenida saldría; el test lo notaría.
      }
    });
    await use(page);
  },
});
