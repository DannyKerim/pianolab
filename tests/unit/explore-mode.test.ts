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

const { settings } = await import('../../src/state/settings.svelte');
const { midi } = await import('../../src/state/midi.svelte');
const { default: ExploreMode } = await import('../../src/ui/components/ExploreMode.svelte');

beforeEach(() => {
  engine.current.calls = [];
  settings.notation = 'americana';
  settings.showAltNotation = false;
  settings.midiSound = false;
  midi.source.releaseAll();
});

describe('ExploreMode', () => {
  it('arranca en Do mayor con la triada resaltada', () => {
    render(ExploreMode);
    expect(screen.getByTestId('chord-symbol')).toHaveTextContent('C');
    expect(screen.getByRole('button', { name: /^C 4, raíz del acorde/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^E 4, tercera del acorde/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^G 4, quinta del acorde/ })).toBeInTheDocument();
  });

  it('cambiar de calidad anima y explica la nota que cambia', async () => {
    render(ExploreMode);
    await fireEvent.click(screen.getByRole('radio', { name: 'Menor' }));

    expect(screen.getByTestId('chord-symbol')).toHaveTextContent('Cm');
    expect(screen.getByTestId('morph-text')).toHaveTextContent(
      'La tercera baja de E a Eb: de 4 a 3 semitonos.',
    );
    // La tecla nueva lleva la tercera y la anterior queda marcada como fantasma.
    expect(
      screen.getByRole('button', { name: /^E bemol 4, tercera del acorde/ }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^E 4, posición anterior/ })).toBeInTheDocument();
    expect(engine.current.calls.at(-1)).toEqual({
      type: 'playChord',
      midis: [60, 63, 67],
      mode: 'block',
    });
  });

  it('cambiar de raíz transpone y no muestra morfosis', async () => {
    render(ExploreMode);
    await fireEvent.click(screen.getByRole('radio', { name: 'B bemol' }));
    expect(screen.getByTestId('chord-symbol')).toHaveTextContent('Bb');
    expect(screen.getByTestId('chord-name')).toHaveTextContent('B bemol mayor');
    expect(screen.getByTestId('morph-text')).toHaveTextContent('');
    expect(engine.current.calls.at(-1)).toMatchObject({ midis: [70, 74, 77] });
  });

  it('usa la notación latina de los ajustes', async () => {
    settings.notation = 'latina';
    render(ExploreMode);
    await fireEvent.click(screen.getByRole('radio', { name: 'Menor' }));
    expect(screen.getByTestId('chord-symbol')).toHaveTextContent('Dom');
    expect(screen.getByTestId('morph-text')).toHaveTextContent(
      'La tercera baja de Mi a Mib: de 4 a 3 semitonos.',
    );
  });

  it('reproduce en arpegio', async () => {
    render(ExploreMode);
    await fireEvent.click(screen.getByRole('radio', { name: 'Arpegio' }));
    await fireEvent.click(screen.getByRole('button', { name: 'Reproducir' }));
    expect(engine.current.calls.at(-1)).toEqual({
      type: 'playChord',
      midis: [60, 64, 67],
      mode: 'arpeggio',
    });
  });

  it('muestra estructura, sensación y función a la vez, sin pestañas', () => {
    render(ExploreMode);
    expect(screen.queryByRole('tab')).not.toBeInTheDocument();
    for (const name of ['Estructura', 'Sensación', 'Función']) {
      expect(screen.getByRole('heading', { name })).toBeVisible();
    }
    expect(within(screen.getByTestId('panel-structure')).getByText('1-3-5')).toBeInTheDocument();
    expect(within(screen.getByTestId('panel-feeling')).getByText('Let It Be')).toBeInTheDocument();
    expect(screen.getByTestId('function-panel')).toBeInTheDocument();
  });

  it('los paneles se pueden plegar', async () => {
    render(ExploreMode);
    const panel = screen.getByTestId('panel-feeling') as HTMLDetailsElement;
    expect(panel.open).toBe(true);
    await fireEvent.click(within(panel).getByText('Sensación'));
    expect(panel.open).toBe(false);
  });

  it('las teclas tocan notas sueltas', async () => {
    render(ExploreMode);
    const key = screen.getByRole('button', { name: /^A 4/ });
    await fireEvent.pointerDown(key, { pointerId: 1 });
    await fireEvent.pointerUp(window, { pointerId: 1 });
    expect(engine.current.calls).toContainEqual({ type: 'noteOn', midi: 69 });
    expect(engine.current.calls).toContainEqual({ type: 'noteOff', midi: 69 });
  });

  it('muestra la otra notación en pequeño si el ajuste está activo', async () => {
    settings.notation = 'latina';
    settings.showAltNotation = true;
    render(ExploreMode);
    await fireEvent.click(screen.getByRole('radio', { name: 'Menor' }));

    const heading = screen.getByTestId('chord-symbol');
    expect(heading).toHaveTextContent('Dom');
    expect(heading).toHaveTextContent('Cm');
    expect(within(heading).getByTestId('alt-name')).toHaveTextContent('Cm');
    // El nombre secundario no se lee dos veces con lector de pantalla.
    expect(within(heading).getByTestId('alt-name')).toHaveAttribute('aria-hidden', 'true');
  });

  it('con el ajuste apagado solo muestra la notación activa', () => {
    settings.notation = 'latina';
    render(ExploreMode);
    expect(screen.queryByTestId('alt-name')).not.toBeInTheDocument();
  });

  it('ofrece las doce calidades y toca una séptima de dominante', async () => {
    render(ExploreMode);
    await fireEvent.click(screen.getByRole('radio', { name: 'G' }));
    await fireEvent.click(screen.getByRole('radio', { name: '7' }));
    expect(screen.getByTestId('chord-symbol')).toHaveTextContent('G7');
    expect(screen.getByTestId('chord-name')).toHaveTextContent('G séptima de dominante');
    expect(screen.getByTestId('morph-text')).toHaveTextContent(
      'Entra la séptima: F (10 semitonos desde la raíz).',
    );
    expect(engine.current.calls.at(-1)).toMatchObject({ midis: [67, 71, 74, 77] });
    expect(screen.getByRole('button', { name: /^F 5, séptima del acorde/ })).toBeInTheDocument();
  });

  it('un acorde con novena añadida baja una octava si se saldría del teclado', async () => {
    render(ExploreMode);
    await fireEvent.click(screen.getByRole('radio', { name: 'B' }));
    await fireEvent.click(screen.getByRole('radio', { name: 'add9' }));
    expect(engine.current.calls.at(-1)).toMatchObject({ midis: [59, 63, 66, 73] });
  });

  it('un acorde suspendido nombra la cuarta', async () => {
    render(ExploreMode);
    await fireEvent.click(screen.getByRole('radio', { name: 'sus4' }));
    expect(screen.getByTestId('morph-text')).toHaveTextContent(
      'La tercera sube de E a F: de 4 a 5 semitonos.',
    );
    expect(screen.getByRole('button', { name: /^F 4, cuarta del acorde/ })).toBeInTheDocument();
  });

  it('el bajo añade una nota grave y cambia el símbolo', async () => {
    render(ExploreMode);
    await fireEvent.click(screen.getByRole('radio', { name: 'C/E' }));
    expect(screen.getByTestId('chord-symbol')).toHaveTextContent('C/E');
    expect(screen.getByTestId('chord-name')).toHaveTextContent('C mayor con bajo en E');
    expect(screen.getByRole('button', { name: /^E 3, bajo del acorde/ })).toBeInTheDocument();
    expect(engine.current.calls.at(-1)).toMatchObject({ midis: [52, 60, 64, 67] });

    // Al cambiar a menor el bajo en la tercera sigue siendo la tercera (Eb).
    await fireEvent.click(screen.getByRole('radio', { name: 'Menor' }));
    expect(screen.getByTestId('chord-symbol')).toHaveTextContent('Cm/Eb');

    await fireEvent.click(screen.getByRole('radio', { name: 'Sin bajo' }));
    expect(screen.getByTestId('chord-symbol')).not.toHaveTextContent('/');
  });

  it('el bajo se descarta si el acorde nuevo no tiene esa nota', async () => {
    render(ExploreMode);
    await fireEvent.click(screen.getByRole('radio', { name: 'maj7' }));
    await fireEvent.click(screen.getByRole('radio', { name: 'Cmaj7/B' }));
    expect(screen.getByTestId('chord-symbol')).toHaveTextContent('Cmaj7/B');
    await fireEvent.click(screen.getByRole('radio', { name: 'Mayor' }));
    expect(screen.getByTestId('chord-symbol')).not.toHaveTextContent('/');
  });

  describe('inversiones', () => {
    it('el control recorre las inversiones y marca la nota que pasa arriba', async () => {
      render(ExploreMode);
      const slider = screen.getByRole('slider', { name: 'Inversión del acorde' });
      expect(slider).toHaveAttribute('max', '2');

      await fireEvent.input(slider, { target: { value: '1' } });
      expect(screen.getByTestId('inversion-label')).toHaveTextContent('1.ª inversión');
      expect(screen.getByTestId('inversion-hint')).toHaveTextContent(
        'En el bajo queda la tercera (E). Pasa arriba la raíz (C).',
      );
      expect(engine.current.calls.at(-1)).toMatchObject({ midis: [64, 67, 72] });
      expect(
        screen.getByRole('button', { name: /^C 5, raíz del acorde, la nota que pasa arriba/ }),
      ).toBeInTheDocument();
      // La nota que se movió deja un aro en su sitio anterior.
      expect(screen.getByRole('button', { name: /^C 4, posición anterior/ })).toBeInTheDocument();

      await fireEvent.input(slider, { target: { value: '2' } });
      expect(engine.current.calls.at(-1)).toMatchObject({ midis: [67, 72, 76] });
    });

    it('una séptima añade la tercera inversión', async () => {
      render(ExploreMode);
      await fireEvent.click(screen.getByRole('radio', { name: '7' }));
      expect(screen.getByRole('slider', { name: 'Inversión del acorde' })).toHaveAttribute(
        'max',
        '3',
      );
    });

    it('sugiere la inversión de menor movimiento desde el acorde anterior', async () => {
      render(ExploreMode);
      const suggest = screen.getByRole('button', { name: /Sugerir la inversión más cercana/ });
      expect(suggest).toBeDisabled();

      await fireEvent.click(screen.getByRole('radio', { name: 'F' }));
      expect(suggest).toBeEnabled();
      await fireEvent.click(suggest);
      expect(screen.getByTestId('inversion-suggestion')).toHaveTextContent(
        'Desde C: 2.ª inversión, la mano se mueve 3 semitonos en total.',
      );
      expect(engine.current.calls.at(-1)).toMatchObject({ midis: [60, 65, 69] });
    });

    it('con la conducción de voces activa cada acorde toma la inversión más cercana', async () => {
      render(ExploreMode);
      await fireEvent.click(screen.getByRole('switch', { name: 'Conducción de voces' }));
      await fireEvent.click(screen.getByRole('radio', { name: 'A' }));
      await fireEvent.click(screen.getByRole('radio', { name: 'Menor' }));
      // La mayor (en la inversión más cercana a Do) pasa a La menor sin mover las otras voces: Do-Mi-La.
      expect(engine.current.calls.at(-1)).toMatchObject({ midis: [60, 64, 69] });
    });

    it('un cambio de acorde sin la conducción mantiene la inversión elegida', async () => {
      render(ExploreMode);
      await fireEvent.input(screen.getByRole('slider', { name: 'Inversión del acorde' }), {
        target: { value: '1' },
      });
      await fireEvent.click(screen.getByRole('radio', { name: 'G' }));
      expect(screen.getByTestId('inversion-label')).toHaveTextContent('1.ª inversión');
      expect(engine.current.calls.at(-1)).toMatchObject({ midis: [71, 74, 79] });
    });
  });
});

describe('ExploreMode: funciones de la tonalidad en el piano', () => {
  async function selectKey(value: string) {
    await fireEvent.change(screen.getByRole('combobox', { name: 'Tonalidad' }), {
      target: { value },
    });
  }

  it('sin tonalidad no se puede colorear por función', () => {
    render(ExploreMode);
    expect(screen.getByRole('radio', { name: 'Función' })).toBeDisabled();
    expect(screen.queryByTestId('function-legend')).not.toBeInTheDocument();
  });

  it('con tonalidad, la función pinta el acorde y marca los grados de la escala', async () => {
    render(ExploreMode);
    await fireEvent.click(screen.getByRole('radio', { name: 'G' }));
    await selectKey('major-0');
    expect(screen.getByTestId('chord-function')).toHaveTextContent('V');
    expect(screen.getByTestId('chord-function')).toHaveTextContent('Dominante');

    await fireEvent.click(screen.getByRole('radio', { name: 'Función' }));

    expect(screen.getByTestId('function-legend')).toHaveTextContent('Tónica');
    // La nota del acorde dice su función y la escala marca sus grados, con texto y no solo color.
    expect(
      screen.getByRole('button', { name: /^G 4, raíz del acorde, función Dominante/ }),
    ).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /grado I, Tónica/ }).length).toBeGreaterThan(1);
    expect(screen.getAllByRole('button', { name: /grado V, Dominante/ }).length).toBeGreaterThan(0);
  });

  it('volver a colorear por intervalo quita la leyenda y las marcas', async () => {
    render(ExploreMode);
    await selectKey('major-0');
    await fireEvent.click(screen.getByRole('radio', { name: 'Función' }));
    await fireEvent.click(screen.getByRole('radio', { name: 'Intervalo' }));
    expect(screen.queryByTestId('function-legend')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /grado I,/ })).not.toBeInTheDocument();
  });
});

describe('ExploreMode: piano libre', () => {
  async function pressAndRelease(codes: string[]) {
    for (const code of codes) await fireEvent.keyDown(window, { code });
  }

  it('sin raíz, las notas que suenan forman un acorde que se reconoce', async () => {
    render(ExploreMode);
    await fireEvent.click(screen.getByRole('radio', { name: 'Libre' }));
    expect(screen.getByTestId('free-badge')).toHaveTextContent('Piano libre');
    expect(screen.getByTestId('chord-symbol')).toHaveTextContent('Libre');
    expect(screen.getByTestId('free-hint')).toBeInTheDocument();
    expect(screen.queryByTestId('inversion-control')).not.toBeInTheDocument();

    // A, D, G del PC son Do, Mi y Sol: Do mayor.
    await pressAndRelease(['KeyA', 'KeyD', 'KeyG']);
    expect(screen.getByTestId('chord-symbol')).toHaveTextContent('C');
    expect(screen.getByTestId('chord-name')).toHaveTextContent('C mayor');
    expect(screen.getByRole('button', { name: /^E 4, tercera del acorde/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('con una o dos notas dice qué se toca y con un acorde raro lo admite', async () => {
    render(ExploreMode);
    await fireEvent.click(screen.getByRole('radio', { name: 'Libre' }));
    await fireEvent.keyDown(window, { code: 'KeyA' });
    expect(screen.getByTestId('chord-name')).toHaveTextContent('Nota C');
    await fireEvent.keyDown(window, { code: 'KeyS' });
    await fireEvent.keyDown(window, { code: 'KeyD' });
    expect(screen.getByTestId('chord-name')).toHaveTextContent('no forman un acorde conocido');
  });

  it('al soltar las teclas se conserva el último acorde', async () => {
    render(ExploreMode);
    await fireEvent.click(screen.getByRole('radio', { name: 'Libre' }));
    await pressAndRelease(['KeyA', 'KeyD', 'KeyG']);
    for (const code of ['KeyA', 'KeyD', 'KeyG']) await fireEvent.keyUp(window, { code });
    expect(screen.getByTestId('chord-symbol')).toHaveTextContent('C');
    expect(screen.getByRole('button', { name: /^E 4/ })).toHaveAttribute('aria-pressed', 'false');
  });

  it('elegir una raíz o una calidad vuelve al modo con raíz', async () => {
    render(ExploreMode);
    await fireEvent.click(screen.getByRole('radio', { name: 'Libre' }));
    await fireEvent.click(screen.getByRole('radio', { name: 'D' }));
    expect(screen.queryByTestId('free-badge')).not.toBeInTheDocument();
    expect(screen.getByTestId('chord-symbol')).toHaveTextContent('D');
    expect(screen.getByTestId('inversion-control')).toBeInTheDocument();
  });
});

describe('ExploreMode: de dónde viene la calidad', () => {
  const quality = () => within(screen.getByRole('group', { name: 'Calidad' }));

  it('al cambiar de calidad marca la anterior en el selector, sin texto añadido', async () => {
    render(ExploreMode);
    expect(screen.getByRole('radio', { name: 'Mayor' })).not.toHaveAttribute('title');
    await fireEvent.click(screen.getByRole('radio', { name: 'Menor' }));
    const label = screen.getByRole('radio', { name: 'Mayor' }).closest('label');
    expect(label).toHaveClass('from');
    expect(screen.getByRole('radio', { name: 'Mayor' })).toHaveAttribute(
      'title',
      'Calidad anterior',
    );
    expect(quality().queryByText('antes')).not.toBeInTheDocument();
  });

  it('al cambiar de raíz la marca desaparece', async () => {
    render(ExploreMode);
    await fireEvent.click(screen.getByRole('radio', { name: 'Menor' }));
    await fireEvent.click(screen.getByRole('radio', { name: 'D' }));
    expect(screen.getByRole('radio', { name: 'Mayor' }).closest('label')).not.toHaveClass('from');
  });

  it('la tecla anterior se anuncia a los lectores de pantalla, sin etiqueta visible', async () => {
    render(ExploreMode);
    await fireEvent.click(screen.getByRole('radio', { name: 'Menor' }));
    const key = screen.getByRole('button', { name: /^E 4, posición anterior/ });
    expect(key).not.toHaveTextContent('antes');
  });
});

describe('ExploreMode: piano libre, ayuda y centro fijo', () => {
  it('en piano libre la ayuda del teclado va bajo el piano, con las teclas nuevas', async () => {
    render(ExploreMode);
    expect(screen.getAllByTestId('key-hint')).toHaveLength(1);
    await fireEvent.click(screen.getByRole('radio', { name: 'Libre' }));
    const hint = screen.getByTestId('key-hint');
    expect(hint).toHaveTextContent('A S D F G H J K L Ñ {');
    expect(hint).toHaveTextContent('W E T Y U O P');
    expect(screen.getAllByTestId('key-hint')).toHaveLength(1);
  });

  it('la tecla a la derecha de la Ñ completa el Si disminuido (Si, Re, Fa)', async () => {
    render(ExploreMode);
    await fireEvent.click(screen.getByRole('radio', { name: 'Libre' }));
    for (const code of ['KeyJ', 'KeyL', 'Quote']) await fireEvent.keyDown(window, { code });
    expect(screen.getByTestId('chord-symbol')).toHaveTextContent('Bdim');
  });

  it('el piano libre no se mueve al tocar acordes', async () => {
    render(ExploreMode);
    await fireEvent.click(screen.getByRole('radio', { name: 'Libre' }));
    const track = () => document.querySelector('.track') as HTMLElement;
    const before = track().style.transform;
    for (const code of ['KeyA', 'KeyD', 'KeyG']) await fireEvent.keyDown(window, { code });
    expect(track().style.transform).toBe(before);
  });

  it('las opciones de bajo largas se reparten en dos columnas', async () => {
    render(ExploreMode);
    await fireEvent.click(screen.getByRole('radio', { name: 'dim7' }));
    const bass = screen.getByRole('group', { name: 'Bajo' });
    expect(bass.querySelector('div')).toHaveClass('grid-cols-2');
  });

  it('el nombre del acorde ocupa una sola línea, con el texto completo en el título', async () => {
    render(ExploreMode);
    await fireEvent.click(screen.getByRole('radio', { name: 'Libre' }));
    const name = () => screen.getByTestId('chord-name');
    expect(name()).toHaveClass('truncate', 'min-h-5');
    for (const code of ['KeyA', 'KeyD', 'KeyG']) await fireEvent.keyDown(window, { code });
    expect(name()).toHaveClass('truncate');
    expect(name()).toHaveAttribute('title', 'C mayor');
  });

  it('la ayuda de colorear por función va en el título, no en una fila propia', () => {
    render(ExploreMode);
    expect(screen.queryByText(/Con una tonalidad activa se puede colorear/)).toBeNull();
    expect(screen.getByRole('radio', { name: 'Función' })).toHaveAttribute(
      'title',
      'Con una tonalidad activa se puede colorear por función.',
    );
  });
});

describe('ExploreMode: acorde de partida de la sugerencia de inversión', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('compara con el acorde del que vienes, no con el intermedio de cambiar raíz y calidad', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-01-01T10:00:00Z'));
    render(ExploreMode);

    // Se llega a Re disminuido y se deja un rato.
    await fireEvent.click(screen.getByRole('radio', { name: 'D' }));
    await fireEvent.click(screen.getByRole('radio', { name: 'Disminuida' }));
    vi.setSystemTime(new Date('2026-01-01T10:00:10Z'));

    // Ahora a Do mayor: primero la raíz (Do disminuido) y enseguida la calidad.
    await fireEvent.click(screen.getByRole('radio', { name: 'C' }));
    vi.setSystemTime(new Date('2026-01-01T10:00:11Z'));
    await fireEvent.click(screen.getByRole('radio', { name: 'Mayor' }));

    // La raíz del acorde de partida se resalta en el selector y el botón dice desde cuál sugiere.
    const rootD = screen.getByRole('radio', { name: 'D' });
    expect(rootD).toHaveAttribute('title', 'Raíz del acorde anterior');
    expect(rootD.closest('label')).toHaveClass('from');
    expect(screen.getByRole('radio', { name: 'F' }).closest('label')).not.toHaveClass('from');
    await fireEvent.click(
      screen.getByRole('button', { name: 'Sugerir la inversión más cercana desde Ddim' }),
    );
    const text = screen.getByTestId('inversion-suggestion');
    expect(text).toHaveTextContent('Desde Ddim');
    expect(text).not.toHaveTextContent('Cdim');
  });

  it('tras una pausa, el siguiente cambio fija un acorde de partida nuevo', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-01-01T10:00:00Z'));
    render(ExploreMode);
    await fireEvent.click(screen.getByRole('radio', { name: 'Menor' }));
    expect(
      screen.getByRole('button', { name: 'Sugerir la inversión más cercana desde C' }),
    ).toBeInTheDocument();
    // Misma raíz que la actual: no hay nada que resaltar aparte.
    expect(screen.getByRole('radio', { name: 'C' }).closest('label')).not.toHaveClass('from');

    vi.setSystemTime(new Date('2026-01-01T10:00:30Z'));
    await fireEvent.click(screen.getByRole('radio', { name: 'F' }));
    expect(
      screen.getByRole('button', { name: 'Sugerir la inversión más cercana desde Cm' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'C' }).closest('label')).toHaveClass('from');
  });
});

describe('ExploreMode: botón de sugerencia', () => {
  it('sin acorde anterior el botón no dice desde cuál y está desactivado', () => {
    render(ExploreMode);
    const button = screen.getByRole('button', { name: 'Sugerir la inversión más cercana' });
    expect(button).toBeDisabled();
  });
});

describe('ExploreMode: entrada MIDI', () => {
  it('una nota MIDI pulsa la tecla del piano y al soltarla se levanta', async () => {
    render(ExploreMode);
    const key = () => screen.getByRole('button', { name: /^C 4, raíz del acorde/ });
    expect(key()).toHaveAttribute('aria-pressed', 'false');
    midi.source.noteOn(60, 0.8);
    await tick();
    expect(key()).toHaveAttribute('aria-pressed', 'true');
    midi.source.noteOff(60);
    await tick();
    expect(key()).toHaveAttribute('aria-pressed', 'false');
  });

  it('el piano es el completo de 88 teclas y cualquier nota de un teclado de 61 se ve en su sitio', async () => {
    render(ExploreMode);
    await fireEvent.click(screen.getByRole('radio', { name: 'Libre' }));
    const keys = [...document.querySelectorAll('[data-key-midi]')].map((key) =>
      Number(key.getAttribute('data-key-midi')),
    );
    expect(keys).toHaveLength(88);
    expect(Math.min(...keys)).toBe(21);
    expect(Math.max(...keys)).toBe(108);
    // Un teclado de 5 octavas va del Do2 (36) al Do7 (96): las dos puntas y la quinta octava se ven.
    for (const note of [36, 48, 72, 84, 96]) {
      midi.source.noteOn(note, 0.8);
      await tick();
      expect(document.querySelector(`[data-key-midi="${note}"]`), `nota ${note}`).toHaveAttribute(
        'aria-pressed',
        'true',
      );
      midi.source.noteOff(note);
    }
  });

  it('en piano libre un acorde tocado por MIDI se reconoce, también junto al teclado del ordenador', async () => {
    render(ExploreMode);
    await fireEvent.click(screen.getByRole('radio', { name: 'Libre' }));
    midi.source.noteOn(62, 0.8);
    midi.source.noteOn(65, 0.8);
    await fireEvent.keyDown(window, { code: 'KeyH' });
    expect(screen.getByTestId('chord-symbol')).toHaveTextContent('Dm');
    expect(screen.getByTestId('chord-name')).toHaveTextContent('D menor');
  });

  it('las notas MIDI no suenan con el piano de la app salvo que se active', async () => {
    render(ExploreMode);
    midi.source.noteOn(60, 0.8);
    midi.source.noteOff(60);
    expect(engine.current.calls.filter((call) => call.type === 'noteOn')).toHaveLength(0);
    settings.midiSound = true;
    midi.source.noteOn(64, 0.8);
    midi.source.noteOff(64);
    expect(engine.current.calls).toContainEqual({ type: 'noteOn', midi: 64 });
    expect(engine.current.calls).toContainEqual({ type: 'noteOff', midi: 64 });
  });

  it('avisa del estado del MIDI y deja elegir si suena', async () => {
    render(ExploreMode);
    expect(screen.getByTestId('midi-line')).toHaveTextContent(/MIDI: este navegador no lo permite/);
    // Sin Web MIDI no hay nada que activar.
    expect(screen.queryByRole('switch', { name: 'Sonar las notas MIDI' })).not.toBeInTheDocument();
  });
});
