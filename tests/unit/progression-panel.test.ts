import { fireEvent, render, screen, within } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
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
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
  engine.current.calls = [];
  settings.notation = 'americana';
  settings.showAltNotation = false;
});

afterEach(() => {
  vi.useRealTimers();
});

async function openLibrary() {
  await fireEvent.click(screen.getByRole('button', { name: /Biblioteca de progresiones/ }));
}

async function pick(name: RegExp) {
  await openLibrary();
  await fireEvent.click(screen.getByRole('button', { name }));
}

const chordCalls = () =>
  engine.current.calls.filter(
    (call): call is Extract<(typeof engine.current.calls)[number], { type: 'playChord' }> =>
      call.type === 'playChord',
  );

describe('biblioteca de progresiones', () => {
  it('está cerrada al empezar y lista las seis progresiones al abrirla', async () => {
    render(ExploreMode);
    const toggle = screen.getByRole('button', { name: /Biblioteca de progresiones/ });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByText('La de los 50')).not.toBeInTheDocument();
    await fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    for (const name of [
      'La de los 50',
      'Los cuatro acordes del pop',
      'Cadencia andaluza',
      'ii-V-I',
      'Canon de Pachelbel',
      'Blues de 12 compases',
    ]) {
      expect(screen.getByRole('button', { name: new RegExp(name) })).toBeInTheDocument();
    }
  });

  it('elegir una progresión activa Do mayor si no había tonalidad y muestra sus acordes', async () => {
    render(ExploreMode);
    await pick(/La de los 50/);
    expect(screen.getByRole('combobox', { name: 'Tonalidad' })).toHaveValue('major-0');
    const strip = screen.getByTestId('progression-strip');
    expect(
      within(strip)
        .getAllByRole('listitem')
        .map((li) => li.textContent?.replace(/\s+/g, ' ')),
    ).toEqual([
      expect.stringContaining('I C'),
      expect.stringContaining('vi Am'),
      expect.stringContaining('IV F'),
      expect.stringContaining('V G'),
    ]);
  });

  it('una progresión en menor cambia el modo de la tonalidad y lo avisa', async () => {
    render(ExploreMode);
    await pick(/Cadencia andaluza/);
    expect(screen.getByRole('combobox', { name: 'Tonalidad' })).toHaveValue('minor-9');
    expect(screen.getByTestId('progression-note')).toHaveTextContent('se toca en A menor');
    const items = within(screen.getByTestId('progression-strip')).getAllByRole('listitem');
    expect(items.map((li) => li.textContent)).toEqual([
      expect.stringContaining('Am'),
      expect.stringContaining('G'),
      expect.stringContaining('F'),
      expect.stringContaining('E'),
    ]);
  });

  it('mantiene la tónica elegida al cambiar de modo', async () => {
    render(ExploreMode);
    await fireEvent.change(screen.getByRole('combobox', { name: 'Tonalidad' }), {
      target: { value: 'major-2' },
    });
    await pick(/Cadencia andaluza/);
    expect(screen.getByRole('combobox', { name: 'Tonalidad' })).toHaveValue('minor-2');
  });

  it('reproduce a tempo: un acorde por compás y el activo se resalta en la tira y el teclado', async () => {
    render(ExploreMode);
    await pick(/Los cuatro acordes del pop/);
    expect(screen.getByTestId('tempo-value')).toHaveTextContent('100 BPM');
    await fireEvent.click(screen.getByRole('button', { name: 'Reproducir progresión' }));

    // Primer acorde: Do mayor.
    expect(chordCalls().at(-1)).toMatchObject({ midis: [60, 64, 67], mode: 'block' });
    const progression = within(screen.getByTestId('progression-strip')).getAllByRole('listitem');
    expect(progression[0]).toHaveAttribute('aria-current', 'step');
    expect(screen.getByTestId('chord-symbol')).toHaveTextContent('C');
    expect(screen.getByRole('button', { name: /^I: C mayor.*suena ahora/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.getByRole('button', { name: /^C 4, raíz del acorde/ })).toBeInTheDocument();

    // A 100 BPM un compás de 4 pulsos dura 2,4 s.
    await vi.advanceTimersByTimeAsync(2399);
    expect(chordCalls()).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(chordCalls()).toHaveLength(2);
    expect(chordCalls().at(-1)).toMatchObject({ midis: [67, 71, 74] });
    expect(screen.getByTestId('chord-symbol')).toHaveTextContent('G');
    expect(progression[1]).toHaveAttribute('aria-current', 'step');
    expect(progression[0]).not.toHaveAttribute('aria-current');
    expect(screen.getByRole('button', { name: /^V: G mayor.*suena ahora/ })).toBeInTheDocument();

    await vi.advanceTimersByTimeAsync(2400);
    expect(screen.getByTestId('chord-symbol')).toHaveTextContent('Am');
  });

  it('repite al terminar y se detiene con el botón', async () => {
    render(ExploreMode);
    await pick(/Los cuatro acordes del pop/);
    await fireEvent.click(screen.getByRole('button', { name: 'Reproducir progresión' }));
    await vi.advanceTimersByTimeAsync(2400 * 4);
    expect(chordCalls()).toHaveLength(5);
    expect(screen.getByTestId('chord-symbol')).toHaveTextContent('C');

    await fireEvent.click(screen.getByRole('button', { name: 'Detener' }));
    expect(engine.current.calls.at(-1)).toEqual({ type: 'stop' });
    const count = chordCalls().length;
    await vi.advanceTimersByTimeAsync(20_000);
    expect(chordCalls()).toHaveLength(count);
    expect(screen.getByRole('button', { name: 'Reproducir progresión' })).toBeInTheDocument();
  });

  it('sin repetir termina tras la última vuelta', async () => {
    render(ExploreMode);
    await pick(/ii-V-I/);
    await fireEvent.click(screen.getByRole('switch', { name: 'Repetir' }));
    await fireEvent.click(screen.getByRole('button', { name: 'Reproducir progresión' }));
    // ii7 (4 pulsos), V7 (4) e Imaj7 (8) a 96 BPM.
    await vi.advanceTimersByTimeAsync(60_000);
    expect(chordCalls()).toHaveLength(3);
    expect(chordCalls().map((call) => call.midis.length)).toEqual([4, 4, 4]);
    expect(screen.getByRole('button', { name: 'Reproducir progresión' })).toBeInTheDocument();
  });

  it('el tempo se puede cambiar y se aplica a los pasos siguientes', async () => {
    render(ExploreMode);
    await pick(/Los cuatro acordes del pop/);
    await fireEvent.input(screen.getByRole('slider', { name: /Tempo/ }), {
      target: { value: '60' },
    });
    expect(screen.getByTestId('tempo-value')).toHaveTextContent('60 BPM');
    await fireEvent.click(screen.getByRole('button', { name: 'Reproducir progresión' }));
    await vi.advanceTimersByTimeAsync(3999);
    expect(chordCalls()).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(chordCalls()).toHaveLength(2);
  });

  it('con la conducción de voces cada acorde toma la inversión más cercana', async () => {
    render(ExploreMode);
    await fireEvent.click(screen.getByRole('switch', { name: 'Conducción de voces' }));
    await pick(/La de los 50/);
    expect(screen.getByTestId('voice-status')).toHaveTextContent('activada');
    await fireEvent.click(screen.getByRole('button', { name: 'Reproducir progresión' }));
    await vi.advanceTimersByTimeAsync(3 * (60_000 / 84) * 4 + 10);
    const calls = chordCalls().map((call) => call.midis);
    // C, Am, F, G con las voces cercanas: C-E-G, C-E-A, C-F-A, B-D-G.
    expect(calls).toEqual([
      [60, 64, 67],
      [60, 64, 69],
      [60, 65, 69],
      [59, 62, 67],
    ]);
  });

  it('sin la conducción los acordes suenan en estado fundamental', async () => {
    render(ExploreMode);
    await pick(/La de los 50/);
    expect(screen.getByTestId('voice-status')).toHaveTextContent('desactivada');
    await fireEvent.click(screen.getByRole('button', { name: 'Reproducir progresión' }));
    await vi.advanceTimersByTimeAsync(3 * (60_000 / 84) * 4 + 10);
    expect(chordCalls().map((call) => call.midis)).toEqual([
      [60, 64, 67],
      [69, 72, 76],
      [65, 69, 72],
      [67, 71, 74],
    ]);
  });

  it('transponer cambia la tonalidad y sigue sonando', async () => {
    render(ExploreMode);
    await pick(/Los cuatro acordes del pop/);
    await fireEvent.click(screen.getByRole('button', { name: 'Reproducir progresión' }));
    await fireEvent.click(screen.getByRole('button', { name: 'Subir la tonalidad un semitono' }));
    expect(screen.getByTestId('progression-key')).toHaveTextContent('Db mayor');
    expect(screen.getByRole('combobox', { name: 'Tonalidad' })).toHaveValue('major-1');
    expect(screen.getByTestId('chord-symbol')).toHaveTextContent('Db');
    expect(screen.getByRole('button', { name: 'Detener' })).toBeInTheDocument();
  });

  it('elegir otro acorde interrumpe la progresión', async () => {
    render(ExploreMode);
    await pick(/Los cuatro acordes del pop/);
    await fireEvent.click(screen.getByRole('button', { name: 'Reproducir progresión' }));
    await fireEvent.click(screen.getByRole('radio', { name: 'E' }));
    expect(screen.getByRole('button', { name: 'Reproducir progresión' })).toBeInTheDocument();
    const count = chordCalls().length;
    await vi.advanceTimersByTimeAsync(10_000);
    expect(chordCalls()).toHaveLength(count);
  });

  it('cambiar de tonalidad interrumpe la progresión', async () => {
    render(ExploreMode);
    await pick(/Los cuatro acordes del pop/);
    await fireEvent.click(screen.getByRole('button', { name: 'Reproducir progresión' }));
    await fireEvent.change(screen.getByRole('combobox', { name: 'Tonalidad' }), {
      target: { value: 'major-7' },
    });
    expect(screen.getByRole('button', { name: 'Reproducir progresión' })).toBeInTheDocument();
    expect(engine.current.calls).toContainEqual({ type: 'stop' });
  });

  it('desmontar el Laboratorio detiene la progresión', async () => {
    const { unmount } = render(ExploreMode);
    await pick(/Los cuatro acordes del pop/);
    await fireEvent.click(screen.getByRole('button', { name: 'Reproducir progresión' }));
    const count = chordCalls().length;
    unmount();
    await vi.advanceTimersByTimeAsync(20_000);
    expect(chordCalls()).toHaveLength(count);
  });

  it('el blues de 12 compases recorre doce acordes con séptima', async () => {
    render(ExploreMode);
    await pick(/Blues de 12 compases/);
    await fireEvent.click(screen.getByRole('switch', { name: 'Repetir' }));
    await fireEvent.click(screen.getByRole('button', { name: 'Reproducir progresión' }));
    await vi.advanceTimersByTimeAsync(60_000);
    expect(chordCalls()).toHaveLength(12);
    expect(within(screen.getByTestId('progression-strip')).getAllByRole('listitem')).toHaveLength(
      12,
    );
  });
});
