import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { describe, expect, it } from 'vitest';
import { MicInput } from '../../src/engines/input';
import { MicState } from '../../src/state/mic.svelte';
import MicPanel from '../../src/ui/components/MicPanel.svelte';
import { FakeMicBackend } from '../helpers/fake-mic';

function supported(startError: FakeMicBackend['startError'] = null) {
  const backend = new FakeMicBackend();
  backend.startError = startError;
  const state = new MicState(new MicInput(() => backend));
  return { backend, state };
}

describe('MicState', () => {
  it('sin las APIs de audio del navegador queda como no soportado', () => {
    const state = new MicState();
    expect(state.supported).toBe(false);
    expect(state.status).toBe('unsupported');
  });

  it('al activar escucha, copia el informe de la captura y lista los micrófonos', async () => {
    const { state } = supported();
    await state.enable();
    expect(state.listening).toBe(true);
    expect(state.report?.respected).toBe(true);
    expect(state.devices.map((device) => device.id)).toEqual(['interno', 'usb']);
    state.disable();
    expect(state.status).toBe('idle');
  });
});

describe('MicPanel', () => {
  it('explica para qué se usa el micrófono antes de pedir permiso', async () => {
    const { state } = supported();
    render(MicPanel, { mic: state, midiActive: false });
    expect(screen.getByText(/no se graba ni se envía/)).toBeInTheDocument();
    await fireEvent.click(screen.getByTestId('mic-enable'));
    await waitFor(() => expect(screen.getByTestId('mic-status')).toHaveTextContent('Escuchando'));
    expect(screen.getByRole('button', { name: 'Dejar de escuchar' })).toBeInTheDocument();
  });

  it('avisa si el permiso se rechaza', async () => {
    const { state } = supported('denied');
    render(MicPanel, { mic: state, midiActive: false });
    await fireEvent.click(screen.getByTestId('mic-enable'));
    await waitFor(() =>
      expect(screen.getByTestId('mic-status')).toHaveTextContent('no dio permiso'),
    );
  });

  it('con un MIDI activo dice que el micrófono solo aprende', async () => {
    const { state } = supported();
    await state.enable();
    render(MicPanel, { mic: state, midiActive: true });
    expect(screen.getByTestId('mic-status')).toHaveTextContent('solo aprende');
  });

  it('avisa si el navegador deja activados los filtros de voz', async () => {
    const { backend, state } = supported();
    const original = backend.start.bind(backend);
    backend.start = async () => {
      await original();
      backend.report = {
        ...(backend.report as NonNullable<typeof backend.report>),
        respected: false,
      };
    };
    await state.enable();
    render(MicPanel, { mic: state, midiActive: false });
    expect(screen.getByTestId('mic-filters')).toBeInTheDocument();
  });

  it('en un navegador sin soporte ofrece las otras entradas', () => {
    render(MicPanel, { mic: new MicState(), midiActive: false });
    expect(screen.getByTestId('mic-unsupported')).toBeInTheDocument();
  });
});
