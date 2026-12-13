import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MidiInput } from '../../src/engines/input';
import { db } from '../../src/data/db';
import { MidiState } from '../../src/state/midi.svelte';
import { settings } from '../../src/state/settings.svelte';
import MidiPanel from '../../src/ui/components/MidiPanel.svelte';
import { FakeMidiAccess, FakeMidiPort } from '../helpers/fake-midi';

beforeEach(async () => {
  await db.settings.clear();
  settings.midiDeviceId = 'all';
  settings.midiSound = false;
});

function supported() {
  const access = new FakeMidiAccess();
  const piano = access.add(new FakeMidiPort('p1', 'Digital Piano'));
  const state = new MidiState(new MidiInput({ requestAccess: async () => access.asAccess() }));
  return { access, piano, state };
}

describe('MidiState: conexión automática', () => {
  const permission = (state: string) =>
    vi.stubGlobal('navigator', {
      ...navigator,
      permissions: { query: async () => ({ state }) },
    });

  beforeEach(() => {
    settings.hasMidi = false;
  });

  it('no pide permiso en la primera visita', async () => {
    permission('prompt');
    const { state } = supported();
    await state.autoConnect();
    expect(state.status).toBe('idle');
    vi.unstubAllGlobals();
  });

  it('conecta sola si el navegador ya tiene el permiso concedido', async () => {
    permission('granted');
    const { state } = supported();
    await state.autoConnect();
    expect(state.status).toBe('ready');
    vi.unstubAllGlobals();
  });

  it('conecta si el usuario dijo que tiene un teclado MIDI', async () => {
    permission('prompt');
    settings.hasMidi = true;
    const { state } = supported();
    await state.autoConnect();
    expect(state.status).toBe('ready');
    vi.unstubAllGlobals();
  });

  it('el panel ofrece Conectar y pide el permiso solo al pulsarlo', async () => {
    const { state } = supported();
    render(MidiPanel, { midi: state, sound: false, onsound: () => {} });
    expect(screen.getByTestId('midi-status')).toHaveTextContent(/pedirá permiso/);
    await fireEvent.click(screen.getByTestId('midi-connect'));
    await waitFor(() => expect(state.status).toBe('ready'));
    expect(screen.queryByTestId('midi-connect')).toBeNull();
  });
});

describe('MidiState', () => {
  it('sin Web MIDI queda como no soportado', () => {
    const state = new MidiState(new MidiInput());
    expect(state.supported).toBe(false);
    expect(state.status).toBe('unsupported');
  });

  it('copia el estado de la fuente al conectar', async () => {
    const { state } = supported();
    await state.connect();
    expect(state.status).toBe('ready');
    expect(state.active).toBe(true);
    expect(state.devices.map((device) => device.name)).toEqual(['Digital Piano']);
  });

  it('recupera el dispositivo guardado si está conectado', async () => {
    const { access, state } = supported();
    access.add(new FakeMidiPort('p2', 'Otro'));
    settings.midiDeviceId = 'p2';
    await state.connect();
    expect(state.selectedId).toBe('p2');
  });

  it('si el dispositivo guardado no está, escucha todos en lugar de quedar mudo', async () => {
    const { piano, state } = supported();
    settings.midiDeviceId = 'ya-no-existe';
    await state.connect();
    expect(state.selectedId).toBe('all');
    const notes: number[][] = [];
    state.source.subscribe((frame) => notes.push([...frame.notes]));
    piano.noteOn(60);
    expect(notes.at(-1)).toEqual([60]);
  });

  it('al reaparecer el guardado vuelve a elegirlo', async () => {
    const { access, state } = supported();
    settings.midiDeviceId = 'p2';
    await state.connect();
    expect(state.selectedId).toBe('all');
    access.add(new FakeMidiPort('p2', 'Otro'));
    state.resync();
    expect(state.selectedId).toBe('p2');
  });

  it('elegir un dispositivo lo guarda en los ajustes', async () => {
    const { state } = supported();
    await state.connect();
    state.select('p1');
    expect(settings.midiDeviceId).toBe('p1');
    await vi.waitFor(async () => expect((await db.settings.get('app'))?.midiDeviceId).toBe('p1'));
  });
});

describe('MidiPanel', () => {
  it('sin Web MIDI oculta el selector y explica por qué', () => {
    const state = new MidiState(new MidiInput());
    render(MidiPanel, { midi: state, sound: false, onsound: () => {} });
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
    expect(screen.getByTestId('midi-unsupported')).toHaveTextContent(/Safari/);
    expect(screen.getByTestId('midi-unsupported')).toHaveTextContent(/teclado del ordenador/);
  });

  it('con Web MIDI muestra el selector con los dispositivos y el estado', async () => {
    const { state } = supported();
    await state.connect();
    render(MidiPanel, { midi: state, sound: false, onsound: () => {} });
    const select = screen.getByRole('combobox', { name: 'Dispositivo' });
    expect(select).toBeEnabled();
    expect(screen.getByRole('option', { name: 'Digital Piano' })).toBeInTheDocument();
    expect(screen.getByTestId('midi-status')).toHaveTextContent('Escuchando: Digital Piano');
    await fireEvent.change(select, { target: { value: 'p1' } });
    expect(state.selectedId).toBe('p1');
  });

  it('avisa cuando no hay dispositivos y cuando se rechaza el permiso', async () => {
    const empty = new MidiState(
      new MidiInput({ requestAccess: async () => new FakeMidiAccess().asAccess() }),
    );
    await empty.connect();
    render(MidiPanel, { midi: empty, sound: false, onsound: () => {} });
    expect(screen.getByTestId('midi-status')).toHaveTextContent(/No hay ningún teclado MIDI/);
  });

  it('el permiso rechazado se explica', async () => {
    const denied = new MidiState(
      new MidiInput({
        requestAccess: async () => {
          throw new DOMException('no', 'SecurityError');
        },
      }),
    );
    await denied.connect();
    render(MidiPanel, { midi: denied, sound: false, onsound: () => {} });
    await waitFor(() =>
      expect(screen.getByTestId('midi-status')).toHaveTextContent(/no dio permiso/),
    );
  });

  it('el interruptor de sonido avisa del cambio', async () => {
    const { state } = supported();
    const onsound = vi.fn();
    render(MidiPanel, { midi: state, sound: false, onsound });
    await fireEvent.click(screen.getByRole('switch', { name: 'Sonar las notas MIDI' }));
    expect(onsound).toHaveBeenCalledWith(true);
  });
});
