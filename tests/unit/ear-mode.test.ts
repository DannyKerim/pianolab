import { fireEvent, render, screen, within } from '@testing-library/svelte';
import { tick } from 'svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SilentAudioOut } from '../../src/engines/audio-out';

const engine = vi.hoisted(() => ({ current: null as unknown as SilentAudioOut }));

vi.mock('../../src/state/audio.svelte', async () => {
  const { SilentAudioOut } = await import('../../src/engines/audio-out');
  engine.current = new SilentAudioOut();
  return { audio: { engine: engine.current, status: 'idle' } };
});

const { db } = await import('../../src/data/db');
const { mastery, MasteryState } = await import('../../src/state/mastery.svelte');
const { createMasteryRepo } = await import('../../src/data/mastery-repo');
const { settings } = await import('../../src/state/settings.svelte');
const { midi } = await import('../../src/state/midi.svelte');
const { default: EarMode } = await import('../../src/ui/components/EarMode.svelte');

const chordCalls = () =>
  engine.current.calls.filter(
    (call): call is Extract<(typeof engine.current.calls)[number], { type: 'playChord' }> =>
      call.type === 'playChord',
  );

beforeEach(async () => {
  engine.current.calls = [];
  settings.notation = 'americana';
  settings.showAltNotation = false;
  settings.midiSound = false;
  midi.source.releaseAll();
  await db.chordMastery.clear();
  mastery.records.clear();
  mastery.loaded = false;
});

afterEach(() => {
  vi.useRealTimers();
});

const zero = () => 0;

const row = (id: string) => screen.getByTestId('ear-mastery').querySelector(`[data-item="${id}"]`);

async function start() {
  await fireEvent.click(screen.getByRole('button', { name: 'Empezar' }));
}

async function answer(name: string) {
  await fireEvent.click(within(screen.getByTestId('ear-options')).getByRole('button', { name }));
  await vi.waitFor(() => expect(screen.getByTestId('ear-feedback')).not.toBeEmptyDOMElement());
}

describe('modo Escuchar: piano siempre activo', () => {
  const key = (note: number) => document.querySelector(`[data-key-midi="${note}"]`) as HTMLElement;

  it('antes de empezar el reto el piano está completo y dibuja lo que se toca por MIDI', async () => {
    render(EarMode, { rng: zero });
    expect(screen.getByRole('button', { name: 'Empezar' })).toBeInTheDocument();
    expect(document.querySelectorAll('[data-key-midi]')).toHaveLength(88);
    for (const note of [36, 60, 84, 96]) {
      expect(key(note)).toHaveAttribute('aria-pressed', 'false');
      midi.source.noteOn(note, 0.8);
      await tick();
      expect(key(note)).toHaveAttribute('aria-pressed', 'true');
      midi.source.noteOff(note);
      await tick();
      expect(key(note)).toHaveAttribute('aria-pressed', 'false');
    }
  });

  it('con el reto en marcha también se ven y suenan solo si se activa el sonido MIDI', async () => {
    render(EarMode, { rng: zero });
    await start();
    midi.source.noteOn(72, 0.8);
    midi.source.noteOff(72);
    expect(engine.current.calls.filter((call) => call.type === 'noteOn')).toHaveLength(0);
    settings.midiSound = true;
    midi.source.noteOn(74, 0.8);
    await tick();
    expect(key(74)).toHaveAttribute('aria-pressed', 'true');
    expect(engine.current.calls).toContainEqual({ type: 'noteOn', midi: 74 });
    midi.source.noteOff(74);
  });

  it('el teclado del ordenador sigue sonando antes de empezar', async () => {
    render(EarMode, { rng: zero });
    await fireEvent.keyDown(window, { code: 'KeyA' });
    expect(engine.current.calls).toContainEqual({ type: 'noteOn', midi: 60 });
    await fireEvent.keyUp(window, { code: 'KeyA' });
  });
});

describe('modo Escuchar: calidad', () => {
  it('antes de empezar invita a empezar y no suena nada', () => {
    render(EarMode, { rng: zero });
    expect(screen.getByRole('button', { name: 'Empezar' })).toBeInTheDocument();
    expect(chordCalls()).toHaveLength(0);
  });

  it('empieza tocando un acorde y ofrece mayor y menor', async () => {
    render(EarMode, { rng: zero });
    await start();
    expect(chordCalls()).toEqual([{ type: 'playChord', midis: [60, 64, 67], mode: 'block' }]);
    expect(screen.getByTestId('ear-prompt')).toHaveTextContent('¿Qué calidad tiene este acorde?');
    const options = within(screen.getByTestId('ear-options')).getAllByRole('button');
    expect(options.map((button) => button.textContent?.trim())).toEqual(['Mayor', 'Menor']);
  });

  it('puede repetir el acorde', async () => {
    render(EarMode, { rng: zero });
    await start();
    await fireEvent.click(screen.getByRole('button', { name: 'Escuchar otra vez' }));
    expect(chordCalls()).toHaveLength(2);
  });

  it('un acierto se explica, cuenta en la sesión y sube el nivel', async () => {
    render(EarMode, { rng: zero });
    await start();
    await answer('Mayor');
    expect(screen.getByTestId('ear-feedback')).toHaveTextContent('Correcto: es C mayor.');
    expect(screen.getByTestId('ear-score')).toHaveTextContent('1 acierto de 1');
    expect(
      within(screen.getByTestId('ear-options')).getByRole('button', { name: /Mayor/ }),
    ).toBeDisabled();
    expect(screen.getByText('Respuesta correcta')).toBeInTheDocument();
    await vi.waitFor(() => expect(row('quality:major:white')).toHaveTextContent('Nivel 1 de 5'));
  });

  it('un fallo dice cuál era y deja el acorde pendiente de repaso', async () => {
    render(EarMode, { rng: zero });
    await start();
    await answer('Menor');
    expect(screen.getByTestId('ear-feedback')).toHaveTextContent('Era C mayor. Elegiste Menor.');
    expect(screen.getByText('Respuesta incorrecta')).toBeInTheDocument();
    expect(screen.getByTestId('ear-score')).toHaveTextContent('0 aciertos de 1');
    await vi.waitFor(() => expect(row('quality:major:white')).toHaveTextContent('1 fallo'));
    expect(row('quality:major:white')).toHaveTextContent('toca repasar');
  });

  it('el piano está siempre a la vista, sin colores hasta responder', async () => {
    render(EarMode, { rng: zero });
    expect(
      screen.getByRole('group', { name: 'Piano para buscar el acorde de oído' }),
    ).toBeVisible();
    await start();
    const piano = screen.getByRole('group', { name: 'Piano para buscar el acorde de oído' });
    // Antes de responder ninguna tecla dice que forma parte del acorde.
    expect(within(piano).queryByRole('button', { name: /nota del acorde/ })).toBeNull();
    await answer('Mayor');
    const revealed = screen.getByRole('group', { name: 'Así se ve el acorde' });
    expect(
      within(revealed).getByRole('button', { name: /^C 4, nota del acorde/ }),
    ).toBeInTheDocument();
    expect(within(revealed).getAllByRole('button', { name: /nota del acorde/ })).toHaveLength(3);
  });

  it('el piano no se mueve al revelar el acorde', async () => {
    render(EarMode, { rng: zero });
    await start();
    const track = () => document.querySelector('.track') as HTMLElement;
    const before = track().style.transform;
    await answer('Mayor');
    expect(track().style.transform).toBe(before);
  });

  it('lo fallado reaparece antes que lo que aún no se ha preguntado', async () => {
    render(EarMode, { rng: zero });
    await start();
    await answer('Menor'); // falla el mayor
    await fireEvent.click(screen.getByRole('button', { name: 'Siguiente' }));
    // El mayor fallado está pendiente y vuelve antes que el menor, que aún no se había visto.
    expect(chordCalls().at(-1)?.midis).toEqual([60, 64, 67]);
  });

  it('no fuerza la alternancia: el mismo acorde puede salir dos veces seguidas, pero no tres', async () => {
    render(EarMode, { rng: zero });
    await start();
    const played = [chordCalls().at(-1)?.midis.join()];
    for (let index = 0; index < 2; index++) {
      await answer('Menor'); // el mayor se falla y vuelve enseguida
      await fireEvent.click(screen.getByRole('button', { name: 'Siguiente' }));
      played.push(chordCalls().at(-1)?.midis.join());
    }
    expect(played).toEqual(['60,64,67', '60,64,67', '60,63,67']);
  });

  it('los resultados se guardan en IndexedDB y sobreviven a una recarga', async () => {
    const first = render(EarMode, { rng: zero });
    await start();
    await answer('Mayor');
    await vi.waitFor(async () =>
      expect(await db.chordMastery.get('quality:major:white')).toMatchObject({ level: 1, hits: 1 }),
    );
    first.unmount();

    // Recarga: la memoria se pierde y se vuelve a leer de la base de datos.
    mastery.records.clear();
    mastery.loaded = false;
    render(EarMode, { rng: zero });
    await vi.waitFor(() => expect(row('quality:major:white')).toHaveTextContent('Nivel 1 de 5'));
  });

  it('otro MasteryState lee lo mismo de la base de datos', async () => {
    render(EarMode, { rng: zero });
    await start();
    await answer('Menor');
    const other = new MasteryState(createMasteryRepo(db));
    await other.load();
    expect(other.records.get('quality:major:white')).toMatchObject({ level: 0, misses: 1 });
  });

  it('cambiar de ejercicio cambia las opciones', async () => {
    render(EarMode, { rng: zero });
    await fireEvent.change(screen.getByRole('combobox', { name: 'Ejercicio' }), {
      target: { value: 'triads-extra' },
    });
    await start();
    const options = within(screen.getByTestId('ear-options')).getAllByRole('button');
    expect(options.map((button) => button.textContent?.trim())).toEqual([
      'Mayor',
      'Menor',
      'Disminuida',
      'Aumentada',
    ]);
  });

  it('las séptimas explican cada opción', async () => {
    render(EarMode, { rng: zero });
    await fireEvent.change(screen.getByRole('combobox', { name: 'Ejercicio' }), {
      target: { value: 'extended' },
    });
    await start();
    const options = within(screen.getByTestId('ear-options')).getAllByRole('button');
    expect(options).toHaveLength(8);
    expect(options[1]).toHaveTextContent('maj7');
    expect(options[1]).toHaveTextContent('mayor con séptima mayor');
  });

  it('usa la notación latina en la explicación', async () => {
    settings.notation = 'latina';
    render(EarMode, { rng: zero });
    await start();
    await answer('Mayor');
    expect(screen.getByTestId('ear-feedback')).toHaveTextContent('Correcto: es Do mayor.');
  });
});

describe('modo Escuchar: grado', () => {
  it('toca la cadencia y después el acorde, y se responde con el grado', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
    render(EarMode, { rng: zero, poolId: 'degrees-major-basic' });
    await start();
    expect(screen.getByTestId('ear-prompt')).toHaveTextContent('qué grado es el último acorde');
    expect(chordCalls()).toHaveLength(1);

    // Cada acorde de la cadencia dura 2 pulsos a 96 BPM (1,25 s); el último, 4 pulsos.
    await vi.advanceTimersByTimeAsync(1250 * 4);
    expect(chordCalls()).toHaveLength(5);
    vi.useRealTimers();

    const options = within(screen.getByTestId('ear-options')).getAllByRole('button');
    expect(options.map((button) => button.textContent?.trim())).toEqual(['I', 'IV', 'V', 'vi']);

    await answer('I');
    expect(screen.getByTestId('ear-feedback')).toHaveTextContent(
      'Correcto: es el I (C en C mayor).',
    );
  });

  it('un fallo de grado indica cuál era y en qué tonalidad', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
    render(EarMode, { rng: zero, poolId: 'degrees-major-basic' });
    await start();
    vi.useRealTimers();
    await answer('V');
    expect(screen.getByTestId('ear-feedback')).toHaveTextContent(
      'Era el I (C en C mayor). Elegiste el V.',
    );
    await vi.waitFor(() => expect(row('degree:major:1')).toHaveTextContent('1 fallo'));
  });

  it('puede repetir la cadencia y el acorde por separado', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
    render(EarMode, { rng: zero, poolId: 'degrees-major-basic' });
    await start();
    await vi.advanceTimersByTimeAsync(1250 * 4);
    const total = chordCalls().length;

    await fireEvent.click(screen.getByRole('button', { name: 'Repetir el acorde' }));
    expect(chordCalls()).toHaveLength(total + 1);
    expect(chordCalls().at(-1)?.midis).toEqual(chordCalls()[4]?.midis);

    await fireEvent.click(screen.getByRole('button', { name: 'Repetir la cadencia' }));
    await vi.advanceTimersByTimeAsync(1250 * 3);
    expect(chordCalls()).toHaveLength(total + 1 + 4);
  });

  it('en menor las opciones son los siete grados con el V mayor', async () => {
    render(EarMode, { rng: zero, poolId: 'degrees-minor' });
    await start();
    const options = within(screen.getByTestId('ear-options')).getAllByRole('button');
    expect(options.map((button) => button.textContent?.trim())).toEqual([
      'i',
      'ii°',
      'III',
      'iv',
      'V',
      'VI',
      'VII',
    ]);
  });

  it('salir del modo corta el sonido', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
    const view = render(EarMode, { rng: zero, poolId: 'degrees-major-basic' });
    await start();
    view.unmount();
    const count = chordCalls().length;
    await vi.advanceTimersByTimeAsync(20_000);
    expect(chordCalls()).toHaveLength(count);
    expect(engine.current.calls.at(-1)).toEqual({ type: 'stop' });
  });
});

describe('modo Escuchar: comparar respuestas', () => {
  it('no hay comparación hasta responder', async () => {
    render(EarMode, { rng: zero });
    await start();
    expect(screen.queryByTestId('ear-compare')).toBeNull();
  });

  it('tras responder, cada opción se puede oír y contrastar, acierte o no', async () => {
    render(EarMode, { rng: zero });
    await start();
    await answer('Menor'); // se falla a propósito
    const compare = within(screen.getByTestId('ear-compare'));
    expect(compare.getByRole('button', { name: /Oír Mayor/ })).toHaveTextContent('correcta');
    expect(compare.getByRole('button', { name: /Oír Menor/ })).toHaveTextContent('tu respuesta');

    engine.current.calls = [];
    await fireEvent.click(compare.getByRole('button', { name: /Oír Menor/ }));
    expect(chordCalls().at(-1)?.midis).toEqual([60, 63, 67]);
    // El piano enseña las notas de la opción que suena.
    expect(screen.getByRole('button', { name: /^D# 4|^E bemol 4, nota del acorde/ })).toBeTruthy();
    await fireEvent.click(compare.getByRole('button', { name: /Oír Mayor/ }));
    expect(chordCalls().at(-1)?.midis).toEqual([60, 64, 67]);
  });

  it('comparar todas toca las opciones una tras otra', async () => {
    vi.useFakeTimers();
    render(EarMode, { rng: zero });
    await start();
    await answer('Mayor');
    engine.current.calls = [];
    await fireEvent.click(screen.getByRole('button', { name: 'Comparar todas en orden' }));
    expect(chordCalls().map((call) => call.midis)).toEqual([[60, 64, 67]]);
    await vi.advanceTimersByTimeAsync(1300);
    expect(chordCalls().map((call) => call.midis)).toEqual([
      [60, 64, 67],
      [60, 63, 67],
    ]);
  });
});

describe('ejercicios: numeración de niveles', () => {
  it('los niveles son consecutivos, del 1 al 7, sin repetir, en el orden del selector', async () => {
    const { EAR_POOLS } = await import('../../src/content/ear-pools');
    const ordered = [
      ...EAR_POOLS.filter((pool) => pool.kind === 'quality'),
      ...EAR_POOLS.filter((pool) => pool.kind === 'degree'),
    ];
    const levels = ordered.map((pool) => Number(/^Nivel (\d+):/.exec(pool.label)?.[1]));
    expect(levels).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });
});
