import { fireEvent, render, screen, within } from '@testing-library/svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { circleOfFifths, keySignature } from '../../src/core/theory';
import { SilentAudioOut } from '../../src/engines/audio-out';

const engine = vi.hoisted(() => ({ current: null as unknown as SilentAudioOut }));

vi.mock('../../src/state/audio.svelte', async () => {
  const { SilentAudioOut } = await import('../../src/engines/audio-out');
  engine.current = new SilentAudioOut();
  return { audio: { engine: engine.current, status: 'idle' } };
});

const { settings } = await import('../../src/state/settings.svelte');
const { default: ExploreMode } = await import('../../src/ui/components/ExploreMode.svelte');

beforeEach(() => {
  engine.current.calls = [];
  settings.notation = 'americana';
  settings.showAltNotation = false;
});

async function selectKey(value: string) {
  await fireEvent.change(screen.getByRole('combobox', { name: 'Tonalidad' }), {
    target: { value },
  });
}

describe('círculo de quintas (núcleo)', () => {
  it('cada paso añade un sostenido o quita un bemol', () => {
    const counts = circleOfFifths().map((position) => {
      const { kind, count } = keySignature(position.major);
      return kind === 'flats' ? -count : count;
    });
    expect(counts).toEqual([0, 1, 2, 3, 4, 5, 6, -5, -4, -3, -2, -1]);
  });

  it('el anillo interior tiene la relativa menor', () => {
    const [first, second] = circleOfFifths();
    expect(first?.minor.tonic).toBe('A');
    expect(second?.minor.tonic).toBe('E');
  });
});

describe('selector de tonalidad y tira', () => {
  it('sin tonalidad invita a elegir una', () => {
    render(ExploreMode);
    expect(screen.queryByTestId('key-strip')).not.toBeInTheDocument();
    expect(screen.getByText(/Elige una tonalidad/)).toBeInTheDocument();
  });

  it('muestra los siete acordes de Do mayor con número romano y función en texto', async () => {
    render(ExploreMode);
    await selectKey('major-0');
    const strip = screen.getByTestId('key-strip');
    const buttons = within(strip).getAllByRole('button');
    expect(buttons).toHaveLength(7);
    expect(buttons.map((button) => button.getAttribute('aria-label'))).toEqual([
      'I: C mayor, Tónica',
      'ii: D menor, Subdominante',
      'iii: E menor, Relativo',
      'IV: F mayor, Subdominante',
      'V: G mayor, Dominante',
      'vi: A menor, Relativo',
      'vii°: B disminuida, Dominante',
    ]);
    // La función no depende del color: hay forma y palabra visibles.
    expect(within(buttons[4] as HTMLElement).getByText('Dominante')).toBeInTheDocument();
    expect(within(buttons[4] as HTMLElement).getByText('■')).toHaveAttribute('aria-hidden', 'true');
    expect(screen.getByTestId('key-signature')).toHaveTextContent('C mayor: sin alteraciones');
  });

  it('tocar un acorde de la tira lo carga en el teclado y lo toca', async () => {
    render(ExploreMode);
    await selectKey('major-0');
    await fireEvent.click(screen.getByRole('button', { name: /^vi: A menor/ }));
    expect(screen.getByTestId('chord-symbol')).toHaveTextContent('Am');
    expect(screen.getByRole('button', { name: /^A 4, raíz del acorde/ })).toBeInTheDocument();
    expect(engine.current.calls.at(-1)).toMatchObject({ midis: [69, 72, 76] });
    expect(screen.getByRole('button', { name: /^vi: A menor/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.getByRole('button', { name: /^I: C mayor/ })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
  });

  it('los acordes conservan la ortografía de la tonalidad', async () => {
    render(ExploreMode);
    await selectKey('major-6');
    await fireEvent.click(screen.getByRole('button', { name: /^vii°/ }));
    expect(screen.getByTestId('chord-symbol')).toHaveTextContent('E#dim');
  });

  it('las raíces del selector siguen la escala de la tonalidad', async () => {
    render(ExploreMode);
    await selectKey('major-10');
    expect(screen.getByRole('radio', { name: 'E bemol' })).toBeInTheDocument();
    expect(screen.queryByRole('radio', { name: 'D sostenido' })).not.toBeInTheDocument();
  });

  it('con séptimas muestra cuatriadas', async () => {
    render(ExploreMode);
    await selectKey('major-0');
    await fireEvent.click(screen.getByRole('switch', { name: 'Con séptimas' }));
    expect(screen.getByRole('button', { name: /^V7: G séptima de dominante/ })).toBeInTheDocument();
    await fireEvent.click(screen.getByRole('button', { name: /^V7/ }));
    expect(screen.getByTestId('chord-symbol')).toHaveTextContent('G7');
  });

  it('usa la notación latina', async () => {
    settings.notation = 'latina';
    render(ExploreMode);
    await selectKey('minor-9');
    expect(screen.getByRole('button', { name: /^i: La menor/ })).toBeInTheDocument();
    expect(screen.getByTestId('key-signature')).toHaveTextContent('La menor: sin alteraciones');
  });

  it('volver a "Sin tonalidad" quita la tira', async () => {
    render(ExploreMode);
    await selectKey('major-0');
    await selectKey('none');
    expect(screen.queryByTestId('key-strip')).not.toBeInTheDocument();
  });
});

describe('círculo de quintas (interfaz)', () => {
  it('se abre en un popover, elige tonalidad y se cierra', async () => {
    render(ExploreMode);
    const trigger = screen.getByRole('button', { name: 'Círculo de quintas' });
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    await fireEvent.click(trigger);
    expect(trigger).toHaveAttribute('aria-expanded', 'true');

    const popover = screen.getByTestId('circle-popover');
    await fireEvent.click(within(popover).getByRole('button', { name: 'G mayor, 1 sostenido' }));
    expect(screen.queryByTestId('circle-popover')).not.toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Tonalidad' })).toHaveValue('major-7');
    expect(within(screen.getByTestId('key-strip')).getAllByRole('button')[0]).toHaveAccessibleName(
      /^I: G mayor/,
    );
  });

  it('el anillo interior elige la menor relativa', async () => {
    render(ExploreMode);
    await fireEvent.click(screen.getByRole('button', { name: 'Círculo de quintas' }));
    await fireEvent.click(
      within(screen.getByTestId('circle-popover')).getByRole('button', {
        name: 'A menor, sin alteraciones',
      }),
    );
    expect(screen.getByRole('combobox', { name: 'Tonalidad' })).toHaveValue('minor-9');
  });

  it('Escape lo cierra y devuelve el foco', async () => {
    render(ExploreMode);
    const trigger = screen.getByRole('button', { name: 'Círculo de quintas' });
    await fireEvent.click(trigger);
    await fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByTestId('circle-popover')).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });

  it('un clic fuera lo cierra', async () => {
    render(ExploreMode);
    await fireEvent.click(screen.getByRole('button', { name: 'Círculo de quintas' }));
    await fireEvent.pointerDown(document.body);
    expect(screen.queryByTestId('circle-popover')).not.toBeInTheDocument();
  });

  it('marca la tonalidad activa', async () => {
    render(ExploreMode);
    await selectKey('major-2');
    await fireEvent.click(screen.getByRole('button', { name: 'Círculo de quintas' }));
    expect(
      within(screen.getByTestId('circle-popover')).getByRole('button', {
        name: 'D mayor, 2 sostenidos',
      }),
    ).toHaveAttribute('aria-pressed', 'true');
  });
});
