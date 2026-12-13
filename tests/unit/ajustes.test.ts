import { fireEvent, render, screen, within } from '@testing-library/svelte';
import { tick } from 'svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { db } from '../../src/data/db';
import { recording } from '../../src/state/recording.svelte';
import { settings } from '../../src/state/settings.svelte';
import Ajustes from '../../src/ui/surfaces/Ajustes.svelte';

beforeEach(async () => {
  await db.settings.clear();
  settings.strictOctave = false;
  settings.strictDuplicates = false;
  settings.strictInversion = false;
  settings.recordMidi = false;
  await db.midiSessions.clear();
  HTMLDialogElement.prototype.showModal ??= vi.fn();
  HTMLDialogElement.prototype.close ??= vi.fn();
});

describe('Ajustes: validación de acordes', () => {
  it('ofrece las tres tolerancias, apagadas por defecto', () => {
    render(Ajustes, { open: false });
    for (const name of [
      'Exigir la octava exacta',
      'Contar las notas repetidas como sobrantes',
      'Exigir la inversión pedida',
    ]) {
      expect(screen.getByRole('switch', { name, hidden: true })).not.toBeChecked();
    }
    expect(settings.validation).toEqual({ octave: 'any', duplicates: 'allow', inversion: 'any' });
  });

  it('cada interruptor cambia la validación y se guarda', async () => {
    render(Ajustes, { open: false });
    await fireEvent.click(
      screen.getByRole('switch', { name: 'Exigir la octava exacta', hidden: true }),
    );
    await fireEvent.click(
      screen.getByRole('switch', {
        name: 'Contar las notas repetidas como sobrantes',
        hidden: true,
      }),
    );
    await fireEvent.click(
      screen.getByRole('switch', { name: 'Exigir la inversión pedida', hidden: true }),
    );
    expect(settings.validation).toEqual({
      octave: 'exact',
      duplicates: 'strict',
      inversion: 'exact',
    });
    await vi.waitFor(async () =>
      expect(await db.settings.get('app')).toMatchObject({
        strictOctave: true,
        strictDuplicates: true,
        strictInversion: true,
      }),
    );
  });
});

describe('Ajustes: sesiones MIDI', () => {
  it('la grabación está apagada por defecto y se enciende con el interruptor', async () => {
    render(Ajustes, { open: false });
    const toggle = screen.getByRole('switch', { name: 'Grabar mis sesiones MIDI', hidden: true });
    expect(toggle).not.toBeChecked();
    expect(screen.getByTestId('recording-count')).toHaveTextContent('Todavía no hay sesiones');
    await fireEvent.click(toggle);
    expect(settings.recordMidi).toBe(true);
    await vi.waitFor(() => expect(recording.recording).toBe(true));
    await fireEvent.click(toggle);
    await vi.waitFor(() => expect(recording.recording).toBe(false));
  });

  it('cuenta las sesiones guardadas y deja exportarlas y borrarlas', async () => {
    await db.midiSessions.put({
      id: 's1',
      startedAt: 1,
      device: 'Piano',
      durationMs: 10,
      events: [
        { t: 0, kind: 'on', midi: 60, velocity: 1 },
        { t: 10, kind: 'off', midi: 60 },
      ],
    });
    render(Ajustes, { open: true });
    await vi.waitFor(() =>
      expect(screen.getByTestId('recording-count')).toHaveTextContent(
        '1 sesión guardada (1 notas)',
      ),
    );
    expect(screen.getByRole('button', { name: 'Exportar en JSON', hidden: true })).toBeEnabled();
    vi.stubGlobal('confirm', () => true);
    await fireEvent.click(screen.getByRole('button', { name: 'Borrar sesiones', hidden: true }));
    await vi.waitFor(() =>
      expect(screen.getByTestId('recording-count')).toHaveTextContent('Todavía no hay sesiones'),
    );
    vi.unstubAllGlobals();
  });
});

describe('Ajustes: salida de audio', () => {
  it('el mantenimiento de la salida está activado por defecto y se puede apagar', async () => {
    settings.keepAudioAwake = true;
    render(Ajustes, { open: false });
    const toggle = screen.getByRole('switch', {
      name: 'Mantener despierta la salida de audio',
      hidden: true,
    });
    expect(toggle).toBeChecked();
    await fireEvent.click(toggle);
    expect(settings.keepAudioAwake).toBe(false);
    await fireEvent.click(toggle);
    expect(settings.keepAudioAwake).toBe(true);
  });

  it('el nivel del tono se elige y se guarda', async () => {
    render(Ajustes, { open: false });
    expect(settings.keepAudioAwakeLevel).toBe('normal');
    await fireEvent.click(screen.getByRole('radio', { name: /Alto/, hidden: true }));
    expect(settings.keepAudioAwakeLevel).toBe('alto');
    expect((await db.settings.get('app'))?.keepAudioAwakeLevel).toBe('alto');
    await fireEvent.click(
      screen.getByRole('radio', { name: /^Normal casi inaudible/, hidden: true }),
    );
    expect(settings.keepAudioAwakeLevel).toBe('normal');
  });
});

describe('Ajustes: grupos plegables', () => {
  const ids = ['apariencia', 'validacion', 'audio', 'microfono', 'datos'];
  const group = (id: string) => screen.getByTestId(`settings-group-${id}`) as HTMLDetailsElement;

  beforeEach(() => localStorage.removeItem('pianolab:settings-groups'));

  it('agrupa los ajustes por funcionalidad, con solo el primer grupo desplegado', () => {
    render(Ajustes, { open: false });
    for (const id of ids) expect(group(id)).toBeInTheDocument();
    expect(ids.map((id) => group(id).open)).toEqual([true, false, false, false, false]);
    expect(
      within(group('apariencia')).getByRole('radio', { name: /Oscuro/, hidden: true }),
    ).toBeInTheDocument();
    expect(within(group('validacion')).getByText('Exigir la octava exacta')).toBeInTheDocument();
    expect(
      within(group('audio')).getByText('Mantener despierta la salida de audio'),
    ).toBeInTheDocument();
    expect(within(group('audio')).getByText('Banda fantasma')).toBeInTheDocument();
    expect(within(group('microfono')).getAllByText(/Micrófono/).length).toBeGreaterThan(0);
    expect(within(group('datos')).getByText('Grabar mis sesiones MIDI')).toBeInTheDocument();
  });

  it('cada grupo se pliega y se despliega desde su cabecera', async () => {
    render(Ajustes, { open: false });
    const summary = group('validacion').querySelector('summary') as HTMLElement;
    expect(within(summary).getByText('Validación de acordes')).toBeInTheDocument();
    group('validacion').open = true;
    await fireEvent(group('validacion'), new Event('toggle'));
    expect(group('validacion').open).toBe(true);
    group('apariencia').open = false;
    await fireEvent(group('apariencia'), new Event('toggle'));
    expect(group('apariencia').open).toBe(false);
  });

  it('desplegar o plegar todo con un botón', async () => {
    render(Ajustes, { open: false });
    const button = screen.getByTestId('settings-toggle-all');
    expect(button).toHaveTextContent('Desplegar todo');
    await fireEvent.click(button);
    expect(ids.every((id) => group(id).open)).toBe(true);
    expect(button).toHaveTextContent('Plegar todo');
    await fireEvent.click(button);
    expect(ids.some((id) => group(id).open)).toBe(false);
  });

  it('recuerda qué grupos estaban desplegados', async () => {
    const { unmount } = render(Ajustes, { open: false });
    await fireEvent.click(screen.getByTestId('settings-toggle-all'));
    await fireEvent.click(screen.getByTestId('settings-toggle-all'));
    group('audio').open = true;
    await fireEvent(group('audio'), new Event('toggle'));
    await tick();
    unmount();
    render(Ajustes, { open: false });
    expect(ids.map((id) => group(id).open)).toEqual([false, false, true, false, false]);
  });

  it('con un almacenamiento roto vuelve a los valores por defecto', () => {
    localStorage.setItem('pianolab:settings-groups', '{no es json');
    render(Ajustes, { open: false });
    expect(ids.map((id) => group(id).open)).toEqual([true, false, false, false, false]);
  });
});
