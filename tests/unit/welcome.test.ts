import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { db } from '../../src/data/db';
import { settings } from '../../src/state/settings.svelte';
import Welcome from '../../src/ui/components/Welcome.svelte';

beforeEach(async () => {
  await db.settings.clear();
  localStorage.clear();
  settings.loaded = true;
  settings.onboardingDone = false;
  settings.hasMidi = false;
  settings.theme = 'system';
  settings.notation = 'americana';
  HTMLDialogElement.prototype.showModal = vi.fn(function (this: HTMLDialogElement) {
    this.setAttribute('open', '');
  });
  HTMLDialogElement.prototype.close = vi.fn(function (this: HTMLDialogElement) {
    this.removeAttribute('open');
  });
});

describe('Bienvenida de primer uso', () => {
  it('sale la primera vez, con tres pasos', async () => {
    render(Welcome, { midi: { connect: vi.fn() } });
    expect(HTMLDialogElement.prototype.showModal).toHaveBeenCalled();
    expect(screen.getByTestId('welcome-step')).toHaveTextContent('Paso 1 de 3');
    expect(screen.getByRole('heading', { name: 'Bienvenido a PianoLab' })).toBeInTheDocument();
    await fireEvent.click(screen.getByTestId('welcome-next'));
    expect(screen.getByTestId('welcome-step')).toHaveTextContent('Paso 2 de 3');
    await fireEvent.click(screen.getByTestId('welcome-next'));
    expect(screen.getByRole('heading', { name: '¿Tienes un teclado MIDI?' })).toBeInTheDocument();
    expect(screen.getByTestId('welcome-finish')).toBeInTheDocument();
  });

  it('no sale si ya se vio', () => {
    settings.onboardingDone = true;
    render(Welcome, { midi: { connect: vi.fn() } });
    expect(HTMLDialogElement.prototype.showModal).not.toHaveBeenCalled();
  });

  it('no sale hasta que los ajustes se han leído', () => {
    settings.loaded = false;
    render(Welcome, { midi: { connect: vi.fn() } });
    expect(HTMLDialogElement.prototype.showModal).not.toHaveBeenCalled();
  });

  it('lo elegido queda en los ajustes y se conecta el MIDI al terminar', async () => {
    const connect = vi.fn();
    render(Welcome, { midi: { connect } });
    await fireEvent.click(screen.getByRole('radio', { name: 'Oscuro' }));
    await fireEvent.click(screen.getByTestId('welcome-next'));
    await fireEvent.click(screen.getByRole('radio', { name: /Latina/ }));
    await fireEvent.click(screen.getByTestId('welcome-next'));
    await fireEvent.click(screen.getByRole('radio', { name: /Sí, tengo uno/ }));
    await fireEvent.click(screen.getByTestId('welcome-finish'));

    await waitFor(async () => expect((await db.settings.get('app'))?.onboardingDone).toBe(true));
    expect(await db.settings.get('app')).toMatchObject({
      theme: 'dark',
      notation: 'latina',
      hasMidi: true,
    });
    expect(connect).toHaveBeenCalledTimes(1);
    expect(localStorage.getItem('pianolab:welcome')).toBe('done');
  });

  it('saltar la cierra para siempre sin cambiar nada', async () => {
    const connect = vi.fn();
    render(Welcome, { midi: { connect } });
    await fireEvent.click(screen.getByTestId('welcome-skip'));
    await waitFor(() => expect(settings.onboardingDone).toBe(true));
    expect(await db.settings.get('app')).toMatchObject({ onboardingDone: true, theme: 'system' });
    expect(connect).not.toHaveBeenCalled();
  });

  it('Esc equivale a saltar', async () => {
    render(Welcome, { midi: { connect: vi.fn() } });
    await fireEvent(screen.getByTestId('welcome'), new Event('cancel', { cancelable: true }));
    await waitFor(() => expect(settings.onboardingDone).toBe(true));
  });

  it('el foco pasa al título al cambiar de paso', async () => {
    render(Welcome, { midi: { connect: vi.fn() } });
    await fireEvent.click(screen.getByTestId('welcome-next'));
    await waitFor(() =>
      expect(screen.getByRole('heading', { name: '¿Cómo quieres ver los acordes?' })).toHaveFocus(),
    );
  });
});
