import { expect, test, type Page } from './fixtures';

/** En escritorio los modos van bajo Laboratorio en el menú lateral; en móvil, en la página. */
async function openTocar(page: Page) {
  const link = page
    .getByRole('list', { name: 'Modos del Laboratorio' })
    .getByRole('link', { name: 'Tocar' });
  if (await link.isVisible()) await link.click();
  else await page.getByRole('radio', { name: 'Tocar' }).check({ force: true });
  await expect(page.getByTestId('play-mode')).toBeVisible();
}

/** Tecla del ordenador de cada clase de nota en la octava de Do4 (ver PC_KEY_OFFSETS). */
const PC_CODES = [
  'KeyA',
  'KeyW',
  'KeyS',
  'KeyE',
  'KeyD',
  'KeyF',
  'KeyT',
  'KeyG',
  'KeyY',
  'KeyH',
  'KeyU',
  'KeyJ',
];

/** Clases de nota que faltan en el teclado según la ayuda. */
async function missingPitchClasses(page: Page): Promise<number[]> {
  return page
    .locator('[data-key-midi][aria-label*="nota que falta"]')
    .evaluateAll((keys) => keys.map((key) => Number(key.getAttribute('data-key-midi')) % 12));
}

test('el modo Tocar valida un acorde con el teclado del ordenador', async ({ page }) => {
  await page.goto('/');
  await openTocar(page);

  const verdict = page.getByTestId('verdict');
  await expect(verdict).toHaveAttribute('data-status', 'empty');
  const pitchClasses = await missingPitchClasses(page);
  expect(pitchClasses).toHaveLength(3);

  const [first, ...rest] = pitchClasses as [number, ...number[]];
  await page.keyboard.down(PC_CODES[first] as string);
  await expect(verdict).toHaveAttribute('data-status', 'partial');
  await expect(verdict).toContainText('Faltan:');

  for (const pc of rest) await page.keyboard.down(PC_CODES[pc] as string);
  await expect(verdict).toHaveAttribute('data-status', 'ok');
  await expect(verdict).toContainText('Correcto');
  await expect(page.getByTestId('play-score')).toContainText('Acertados: 1 de 1');

  // Una nota que no es del acorde sobra y baja el veredicto, con ✕ además de color.
  const foreign = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].find((pc) => !pitchClasses.includes(pc));
  await page.keyboard.down(PC_CODES[foreign as number] as string);
  await expect(verdict).toHaveAttribute('data-status', 'partial');
  await expect(verdict).toContainText('Sobran:');
  await expect(page.locator('[data-key-midi][aria-label*="nota que sobra"]')).toHaveCount(1);

  for (const pc of [...pitchClasses, foreign as number]) {
    await page.keyboard.up(PC_CODES[pc] as string);
  }
  await page.getByRole('button', { name: 'Siguiente acorde' }).click();
  await expect(page.getByTestId('play-score')).toContainText('de 2');
});

test.describe('con un teclado MIDI simulado', () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      const input = {
        id: 'e2e-piano',
        name: 'Piano de prueba',
        manufacturer: 'PianoLab',
        state: 'connected',
        type: 'input',
        onmidimessage: null as ((event: unknown) => void) | null,
      };
      const access = { inputs: new Map([[input.id, input]]), onstatechange: null };
      Object.assign(window, { __midiInput: input });
      navigator.requestMIDIAccess = async () => access as unknown as MIDIAccess;
    });
    await page.goto('/');
    await openTocar(page);
  });

  test('aparece el dispositivo y el veredicto llega en menos de 30 ms', async ({ page }) => {
    await expect(page.getByRole('combobox', { name: 'Dispositivo' })).toBeVisible();
    await expect(page.getByTestId('midi-status')).toContainText('Escuchando: Piano de prueba');

    const elapsed = await page.evaluate(async () => {
      const keys = [
        ...document.querySelectorAll<HTMLElement>('[data-key-midi][aria-label*="nota que falta"]'),
      ].map((key) => Number(key.dataset.keyMidi));
      const verdict = document.querySelector('[data-testid="verdict"]') as HTMLElement;
      const input = (
        window as unknown as { __midiInput: { onmidimessage: (event: unknown) => void } }
      ).__midiInput;
      const send = (status: number, note: number, velocity: number) =>
        input.onmidimessage({
          data: new Uint8Array([status, note, velocity]),
          timeStamp: performance.now(),
        });
      for (const note of keys.slice(0, -1)) send(0x90, note, 100);
      return await new Promise<number>((resolve) => {
        const observer = new MutationObserver(() => {
          if (verdict.dataset.status === 'ok') {
            observer.disconnect();
            resolve(performance.now() - started);
          }
        });
        observer.observe(verdict, { attributes: true, attributeFilter: ['data-status'] });
        const started = performance.now();
        send(0x90, keys.at(-1) as number, 100);
      });
    });

    expect(elapsed).toBeLessThan(30);
    await expect(page.getByTestId('verdict')).toHaveAttribute('data-status', 'ok');
  });

  test('con el pedal pisado el acorde sigue válido al soltar las teclas', async ({ page }) => {
    await page.evaluate(() => {
      const keys = [
        ...document.querySelectorAll<HTMLElement>('[data-key-midi][aria-label*="nota que falta"]'),
      ].map((key) => Number(key.dataset.keyMidi));
      const input = (
        window as unknown as { __midiInput: { onmidimessage: (event: unknown) => void } }
      ).__midiInput;
      const send = (bytes: number[]) =>
        input.onmidimessage({ data: new Uint8Array(bytes), timeStamp: performance.now() });
      send([0xb0, 64, 127]);
      for (const note of keys) send([0x90, note, 90]);
      for (const note of keys) send([0x80, note, 0]);
    });
    await expect(page.getByTestId('verdict')).toHaveAttribute('data-status', 'ok');
  });
});

test('sin Web MIDI el selector se oculta y se explica por qué', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'requestMIDIAccess', { value: undefined });
  });
  await page.goto('/');
  await openTocar(page);
  await expect(page.getByRole('combobox', { name: 'Dispositivo' })).toHaveCount(0);
  await expect(page.getByTestId('midi-unsupported')).toContainText('Safari');
  await expect(page.getByTestId('midi-unsupported')).toContainText('teclado del ordenador');
});

test('una progresión con metrónomo puntúa cada compás', async ({ page }) => {
  await page.goto('/');
  await openTocar(page);
  // En móvil los controles quedan bajo el piano, tapados a ratos por la barra fija: se activa sin clic de ratón.
  await page.getByRole('radio', { name: 'Progresión' }).dispatchEvent('click');
  await page.getByLabel(/^Tempo/).fill('200');
  await page.getByRole('button', { name: 'Empezar' }).click();

  await expect(page.getByTestId('play-count')).toBeVisible();
  // Tras el compás de entrada (4 pulsos a 200 BPM, 1,2 s) se pide el primer acorde.
  await expect(page.getByTestId('play-symbol')).toBeVisible({ timeout: 4000 });
  const pitchClasses = await missingPitchClasses(page);
  for (const pc of pitchClasses) await page.keyboard.down(PC_CODES[pc] as string);
  await expect(page.getByTestId('verdict')).toHaveAttribute('data-status', 'ok');
  for (const pc of pitchClasses) await page.keyboard.up(PC_CODES[pc] as string);

  const steps = page.getByTestId('play-steps').getByRole('listitem');
  await expect(steps.nth(0)).toContainText('Correcto', { timeout: 4000 });
  await expect(steps.nth(1)).toHaveAttribute('aria-current', 'step');
  await page.getByRole('button', { name: 'Detener' }).click();
  await expect(page.getByRole('button', { name: 'Empezar' })).toBeVisible();
});

test('tras acertar un acorde, soltar las teclas lo deja en correcto', async ({ page }) => {
  await page.goto('/');
  await openTocar(page);
  const pitchClasses = await missingPitchClasses(page);
  for (const pc of pitchClasses) await page.keyboard.down(PC_CODES[pc] as string);
  await expect(page.getByTestId('verdict')).toHaveAttribute('data-status', 'ok');
  for (const pc of pitchClasses) await page.keyboard.up(PC_CODES[pc] as string);
  await expect(page.getByTestId('verdict')).toHaveAttribute('data-status', 'ok');

  // Con el avance automático, tras una breve espera pide otro acorde.
  await page
    .getByRole('switch', { name: 'Pasar al siguiente acorde al acertar' })
    .check({ force: true });
  await expect(page.getByTestId('verdict')).toHaveAttribute('data-status', 'empty', {
    timeout: 4000,
  });
  await expect(page.getByTestId('play-score')).toContainText('de 2');
});

test.describe('MIDI en el modo Explorar', () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      const input = {
        id: 'e2e-piano',
        name: 'Piano de prueba',
        manufacturer: 'PianoLab',
        state: 'connected',
        type: 'input',
        onmidimessage: null as ((event: unknown) => void) | null,
      };
      const access = { inputs: new Map([[input.id, input]]), onstatechange: null };
      Object.assign(window, {
        __send: (status: number, note: number) =>
          input.onmidimessage?.({
            data: new Uint8Array([status, note, 100]),
            timeStamp: performance.now(),
          }),
      });
      navigator.requestMIDIAccess = async () => access as unknown as MIDIAccess;
    });
    await page.goto('/');
  });

  test('las notas MIDI pulsan el teclado y en piano libre se reconoce el acorde', async ({
    page,
  }) => {
    await expect(page.getByTestId('midi-line')).toContainText('escuchando Piano de prueba');
    const send = (status: number, note: number) =>
      page.evaluate(
        ([s, n]) =>
          (window as unknown as { __send: (a: number, b: number) => void }).__send(
            s as number,
            n as number,
          ),
        [status, note],
      );

    await send(0x90, 60);
    await expect(page.locator('[data-key-midi="60"]')).toHaveAttribute('aria-pressed', 'true');
    await send(0x80, 60);
    await expect(page.locator('[data-key-midi="60"]')).toHaveAttribute('aria-pressed', 'false');

    await page.getByRole('radio', { name: 'Libre' }).check({ force: true });
    for (const note of [62, 65, 69]) await send(0x90, note);
    await expect(page.getByTestId('chord-symbol')).toHaveText('Dm');
    await expect(page.getByTestId('chord-name')).toContainText('D menor');
  });
});

test('a dos manos, con el teclado del ordenador: la izquierda con Mayús y la derecha sin ella', async ({
  page,
}) => {
  await page.goto('/');
  await openTocar(page);
  await page.getByRole('radio', { name: 'Progresión' }).dispatchEvent('click');
  await page.getByLabel(/^Tempo/).fill('40');
  await page.getByRole('switch', { name: 'Ejercicio a dos manos' }).check({ force: true });
  await expect(page.getByTestId('two-hands-ratio')).toContainText('3 contra 1');
  await page.getByRole('spinbutton', { name: 'Derecha' }).fill('1');
  await page.getByRole('spinbutton', { name: 'Derecha' }).blur();
  await expect(page.getByTestId('two-hands-ratio')).toContainText('1 contra 1');
  await page.getByRole('button', { name: 'Empezar' }).click();
  await expect(page.getByTestId('hit-lanes')).toBeVisible();
  // Con el primer acorde en marcha aparece un veredicto por mano.
  await expect(page.getByTestId('verdict')).toHaveCount(2, { timeout: 9000 });

  const pitchClasses = async (hand: 'izquierda' | 'derecha') =>
    page
      .locator(`[data-key-midi][aria-label*="nota que falta, mano ${hand}"]`)
      .evaluateAll((keys) => keys.map((key) => Number(key.getAttribute('data-key-midi')) % 12));
  const left = await pitchClasses('izquierda');
  const right = await pitchClasses('derecha');
  expect(left).toHaveLength(3);

  // Con el teclado del ordenador las dos manos comparten teclas: se toca una y después la otra.
  const panels = page.getByTestId('verdict');
  await expect(panels).toHaveCount(2);
  await page.keyboard.down('Shift');
  for (const pc of left) await page.keyboard.down(PC_CODES[pc] as string);
  await page.keyboard.up('Shift');
  await expect(panels.nth(1)).toHaveAttribute('data-status', 'ok');
  await expect(panels.nth(0)).toHaveAttribute('data-status', 'empty');
  for (const pc of left) await page.keyboard.up(PC_CODES[pc] as string);

  for (const pc of right) await page.keyboard.down(PC_CODES[pc] as string);
  await expect(panels.nth(0)).toHaveAttribute('data-status', 'ok');
  await expect(panels.nth(1)).toHaveAttribute('data-status', 'empty');
  for (const pc of right) await page.keyboard.up(PC_CODES[pc] as string);
  await page.getByRole('button', { name: 'Detener' }).click();
});
