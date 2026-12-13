import { cleanup, fireEvent, render, screen } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import Keyboard from '../../src/ui/components/Keyboard.svelte';

function setup(extra: Record<string, unknown> = {}) {
  const onnoteon = vi.fn();
  const onnoteoff = vi.fn();
  render(Keyboard, { lowMidi: 48, highMidi: 84, onnoteon, onnoteoff, ...extra });
  return { onnoteon, onnoteoff };
}

describe('Keyboard: el piano completo', () => {
  it('sin rango explícito dibuja las 88 teclas, del La0 al Do8', () => {
    render(Keyboard);
    const notes = [...document.querySelectorAll('[data-key-midi]')].map((key) =>
      Number(key.getAttribute('data-key-midi')),
    );
    expect(notes).toHaveLength(88);
    expect(notes[0]).toBe(21);
    expect(notes.at(-1)).toBe(108);
    expect(screen.getByRole('button', { name: 'A0' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'C8' })).toBeInTheDocument();
  });

  it('cada tecla lleva el número MIDI de su nota, así que un teclado de 61 teclas coincide', () => {
    render(Keyboard, { externalPressed: [36, 60, 96] });
    expect(screen.getByRole('button', { name: 'C2' })).toHaveAttribute('data-key-midi', '36');
    expect(screen.getByRole('button', { name: 'C4' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'C7' })).toHaveAttribute('aria-pressed', 'true');
  });
});

describe('Keyboard', () => {
  it('da nombre accesible a cada tecla', () => {
    setup();
    expect(screen.getByRole('group', { name: 'Teclado de piano' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'C4' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'C#4' })).toBeInTheDocument();
    expect(screen.getAllByRole('button').filter((b) => b.dataset.keyMidi)).toHaveLength(37);
  });

  it('emite pulsar y soltar con el puntero', async () => {
    const { onnoteon, onnoteoff } = setup();
    const key = screen.getByRole('button', { name: 'E4' });
    await fireEvent.pointerDown(key, { pointerId: 1, pointerType: 'touch' });
    expect(onnoteon).toHaveBeenCalledWith(64, 'touch');
    expect(key).toHaveAttribute('aria-pressed', 'true');
    await fireEvent.pointerUp(window, { pointerId: 1 });
    expect(onnoteoff).toHaveBeenCalledWith(64, 'touch');
    expect(key).toHaveAttribute('aria-pressed', 'false');
  });

  it('permite varios dedos a la vez', async () => {
    const { onnoteon, onnoteoff } = setup();
    await fireEvent.pointerDown(screen.getByRole('button', { name: 'C4' }), { pointerId: 1 });
    await fireEvent.pointerDown(screen.getByRole('button', { name: 'G4' }), { pointerId: 2 });
    expect(onnoteon).toHaveBeenCalledTimes(2);
    await fireEvent.pointerUp(window, { pointerId: 1 });
    expect(onnoteoff).toHaveBeenCalledTimes(1);
    expect(onnoteoff).toHaveBeenCalledWith(60, 'touch');
  });

  it('suena con el teclado del PC y suelta al levantar', async () => {
    const { onnoteon, onnoteoff } = setup();
    await fireEvent.keyDown(window, { code: 'KeyA' });
    await fireEvent.keyDown(window, { code: 'KeyW' });
    expect(onnoteon).toHaveBeenNthCalledWith(1, 60, 'pc-keyboard');
    expect(onnoteon).toHaveBeenNthCalledWith(2, 61, 'pc-keyboard');
    await fireEvent.keyUp(window, { code: 'KeyA' });
    expect(onnoteoff).toHaveBeenCalledWith(60, 'pc-keyboard');
  });

  it('con Mayús baja las notas del teclado del PC lo que pida pcLowerShift, para la mano izquierda', async () => {
    const { onnoteon, onnoteoff } = setup({ lowMidi: 36, pcBaseMidi: 60, pcLowerShift: 24 });
    await fireEvent.keyDown(window, { code: 'KeyA', shiftKey: true });
    await fireEvent.keyDown(window, { code: 'KeyD', shiftKey: true });
    expect(onnoteon).toHaveBeenNthCalledWith(1, 36, 'pc-keyboard');
    expect(onnoteon).toHaveBeenNthCalledWith(2, 40, 'pc-keyboard');
    await fireEvent.keyUp(window, { code: 'KeyA', shiftKey: false });
    expect(onnoteoff).toHaveBeenCalledWith(36, 'pc-keyboard');
    // Sin Mayús, la nota normal.
    await fireEvent.keyDown(window, { code: 'KeyA' });
    expect(onnoteon).toHaveBeenLastCalledWith(60, 'pc-keyboard');
  });

  it('sin pcLowerShift Mayús no cambia la nota', async () => {
    const { onnoteon } = setup();
    await fireEvent.keyDown(window, { code: 'KeyA', shiftKey: true });
    expect(onnoteon).toHaveBeenCalledWith(60, 'pc-keyboard');
  });

  it('no repite la nota al mantener la tecla ni con modificadores', async () => {
    const { onnoteon } = setup();
    await fireEvent.keyDown(window, { code: 'KeyA' });
    await fireEvent.keyDown(window, { code: 'KeyA', repeat: true });
    await fireEvent.keyDown(window, { code: 'KeyS', ctrlKey: true });
    expect(onnoteon).toHaveBeenCalledTimes(1);
  });

  it('ignora el teclado del PC al escribir en un campo', async () => {
    const { onnoteon } = setup();
    const input = document.createElement('input');
    document.body.append(input);
    await fireEvent.keyDown(input, { code: 'KeyA' });
    expect(onnoteon).not.toHaveBeenCalled();
    input.remove();
  });

  it('se puede desactivar el teclado del PC', async () => {
    const { onnoteon } = setup({ pcKeyboard: false });
    await fireEvent.keyDown(window, { code: 'KeyA' });
    expect(onnoteon).not.toHaveBeenCalled();
  });

  it('funciona con Enter y mueve el foco con las flechas', async () => {
    const { onnoteon, onnoteoff } = setup({ highlights: [{ midi: 60, role: 'root' }] });
    const c4 = screen.getByRole('button', { name: 'C4' });
    expect(c4).toHaveAttribute('tabindex', '0');
    await fireEvent.keyDown(c4, { key: 'Enter' });
    expect(onnoteon).toHaveBeenCalledWith(60, 'keyboard');
    await fireEvent.keyUp(c4, { key: 'Enter' });
    expect(onnoteoff).toHaveBeenCalledWith(60, 'keyboard');

    await fireEvent.keyDown(c4, { key: 'ArrowRight' });
    await Promise.resolve();
    expect(screen.getByRole('button', { name: 'C#4' })).toHaveFocus();
  });

  it('describe las notas resaltadas sin depender del color', () => {
    setup({
      highlights: [
        { midi: 64, role: 'third', label: 'Mi', badge: '3', description: 'tercera del acorde' },
        { midi: 63, role: 'third', fromMidi: undefined },
      ],
    });
    const key = screen.getByRole('button', { name: 'E4, tercera del acorde' });
    expect(key).toHaveTextContent('3');
    expect(key).toHaveTextContent('Mi');
  });

  it('marca la posición anterior de una nota que se mueve', () => {
    setup({
      highlights: [{ midi: 63, role: 'third', fromMidi: 64, description: 'tercera' }],
    });
    expect(
      screen.getByRole('button', { name: 'E4, posición anterior de una nota' }),
    ).toBeInTheDocument();
  });
});

describe('Keyboard: foco en controles', () => {
  it('sigue tocando con el teclado del PC si el foco está en un radio, un deslizador o un botón', async () => {
    const { onnoteon } = setup();
    for (const type of ['radio', 'checkbox', 'range']) {
      const input = document.createElement('input');
      input.type = type;
      document.body.append(input);
      await fireEvent.keyDown(input, { code: 'KeyA' });
      await fireEvent.keyUp(input, { code: 'KeyA' });
      input.remove();
    }
    expect(onnoteon).toHaveBeenCalledTimes(3);
  });

  it('no toca si el foco está en un selector', async () => {
    const { onnoteon } = setup();
    const select = document.createElement('select');
    document.body.append(select);
    await fireEvent.keyDown(select, { code: 'KeyA' });
    expect(onnoteon).not.toHaveBeenCalled();
    select.remove();
  });
});

describe('Keyboard: seguir lo tocado', () => {
  const track = () => document.querySelector<HTMLElement>('.track')!;
  const shift = () => Number.parseFloat(/-?[\d.]+/.exec(track().style.transform)?.[0] ?? '0');

  function tap(code: string) {
    return fireEvent.keyDown(window, { code }).then(() => fireEvent.keyUp(window, { code }));
  }

  it('con followPlayed la ventana se centra donde se tocó, al soltar', async () => {
    vi.useFakeTimers();
    try {
      render(Keyboard, {
        lowMidi: 36,
        highMidi: 96,
        followPlayed: true,
        pcBaseMidi: 84,
        fixedCenter: 48,
      });
      const before = shift();
      await tap('KeyA');
      await vi.advanceTimersByTimeAsync(400);
      expect(shift()).toBeLessThan(before);
    } finally {
      vi.useRealTimers();
    }
  });

  it('sin followPlayed no se mueve', async () => {
    vi.useFakeTimers();
    try {
      render(Keyboard, { lowMidi: 36, highMidi: 96, pcBaseMidi: 84, fixedCenter: 48 });
      const before = shift();
      await tap('KeyA');
      await vi.advanceTimersByTimeAsync(400);
      expect(shift()).toBe(before);
    } finally {
      vi.useRealTimers();
    }
  });

  it('a dos manos busca el punto medio entre las notas de ambas', async () => {
    vi.useFakeTimers();
    try {
      render(Keyboard, {
        lowMidi: 36,
        highMidi: 96,
        followPlayed: true,
        pcBaseMidi: 72,
        pcLowerShift: 24,
        fixedCenter: 90,
      });
      await fireEvent.keyDown(window, { code: 'KeyA' });
      await fireEvent.keyDown(window, { code: 'KeyS', shiftKey: true });
      await fireEvent.keyUp(window, { code: 'KeyA' });
      await fireEvent.keyUp(window, { code: 'KeyS' });
      await vi.advanceTimersByTimeAsync(400);
      // Las notas son 72 y 50 (con Mayús): el centro cae en 61, igual que una sola nota ahí.
      const centered = shift();
      cleanup();
      const { rerender } = render(Keyboard, {
        lowMidi: 36,
        highMidi: 96,
        followPlayed: true,
        fixedCenter: 90,
        followNotes: [],
      });
      await rerender({ followNotes: [61] });
      await rerender({ followNotes: [] });
      await vi.advanceTimersByTimeAsync(400);
      expect(shift()).toBeCloseTo(centered, 5);
    } finally {
      vi.useRealTimers();
    }
  });

  it('un MIDI externo también mueve la ventana', async () => {
    vi.useFakeTimers();
    try {
      const { rerender } = render(Keyboard, {
        lowMidi: 36,
        highMidi: 96,
        followPlayed: true,
        fixedCenter: 48,
        followNotes: [],
      });
      const before = shift();
      await rerender({ followNotes: [88] });
      await rerender({ followNotes: [] });
      await vi.advanceTimersByTimeAsync(400);
      expect(shift()).toBeLessThan(before);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('Keyboard: chuleta en las teclas', () => {
  it('sin pegatinas no hay nombres al pie de las teclas', () => {
    setup();
    expect(screen.queryAllByTestId('key-sticker')).toHaveLength(0);
    cleanup();
  });

  it('pone el nombre de la nota en cada tecla blanca, en la notación pedida', () => {
    setup({ stickers: 'latina' });
    const stickers = screen.getAllByTestId('key-sticker');
    // Del Do3 al Do6: 22 teclas blancas y ninguna negra.
    expect(stickers).toHaveLength(22);
    expect(stickers.slice(0, 7).map((sticker) => sticker.textContent)).toEqual([
      'Do',
      'Re',
      'Mi',
      'Fa',
      'Sol',
      'La',
      'Si',
    ]);
    // Es decorativa: el nombre accesible de la tecla no cambia.
    expect(screen.getByRole('button', { name: 'C4' })).toBeInTheDocument();
    cleanup();
    setup({ stickers: 'americana' });
    expect(screen.getAllByTestId('key-sticker')[1]?.textContent).toBe('D');
  });
});
