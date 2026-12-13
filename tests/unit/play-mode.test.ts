import { fireEvent, render, screen, within } from '@testing-library/svelte';
import { tick } from 'svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SilentAudioOut } from '../../src/engines/audio-out';

const engine = vi.hoisted(() => ({ current: null as unknown as SilentAudioOut }));

vi.mock('../../src/state/audio.svelte', async () => {
  const { SilentAudioOut } = await import('../../src/engines/audio-out');
  engine.current = new SilentAudioOut();
  return { audio: { engine: engine.current, status: 'idle' } };
});

const { db } = await import('../../src/data/db');
const { mastery } = await import('../../src/state/mastery.svelte');
const { midi } = await import('../../src/state/midi.svelte');
const { settings } = await import('../../src/state/settings.svelte');
const { touchInput, keyboardInput } = await import('../../src/state/inputs');
const { default: PlayMode } = await import('../../src/ui/components/PlayMode.svelte');

beforeEach(async () => {
  engine.current.calls = [];
  await db.settings.clear();
  settings.notation = 'americana';
  settings.showAltNotation = false;
  settings.strictOctave = false;
  settings.strictDuplicates = false;
  settings.strictInversion = false;
  settings.midiSound = false;
  touchInput.releaseAll();
  keyboardInput.releaseAll();
  midi.source.releaseAll();
});

/** Notas del acorde que se muestra, leídas de las teclas marcadas como faltantes. */
function missingKeys(): number[] {
  return screen
    .getAllByRole('button', { name: /nota que falta/ })
    .map((key) => Number(key.getAttribute('data-key-midi')));
}

describe('PlayMode', () => {
  it('pide un acorde y empieza esperando', () => {
    render(PlayMode);
    expect(screen.getByTestId('play-mode')).toBeInTheDocument();
    expect(screen.getByTestId('play-symbol')).not.toBeEmptyDOMElement();
    expect(screen.getByTestId('verdict')).toHaveAttribute('data-status', 'empty');
    expect(screen.getByText('Esperando')).toBeInTheDocument();
  });

  it('con ayuda, el teclado marca con un + las notas que faltan', () => {
    render(PlayMode);
    expect(missingKeys().length).toBe(3);
  });

  it('sin ayuda no marca las notas que faltan en el teclado', async () => {
    render(PlayMode);
    await fireEvent.click(screen.getByRole('switch', { name: 'Ayuda en el teclado' }));
    expect(screen.queryAllByRole('button', { name: /nota que falta/ })).toHaveLength(0);
  });

  it('un MIDI simulado pinta lo correcto, lo que falta y lo que sobra, con símbolo además de color', async () => {
    render(PlayMode);
    const [first] = missingKeys().sort((a, b) => a - b) as [number, number, number];
    midi.source.noteOn(first);
    expect(await screen.findByTestId('verdict')).toHaveAttribute('data-status', 'partial');
    const correct = document.querySelector(`[data-key-midi="${first}"]`) as HTMLElement;
    expect(correct).toHaveAccessibleName(/nota correcta/);
    expect(correct.textContent).toContain('✓');

    // Una nota ajena al acorde sobra.
    const foreign = [60, 61, 62, 63, 64, 65, 66, 67, 68, 69, 70, 71].find(
      (note) =>
        !missingKeys().some((missing) => missing % 12 === note % 12) && note % 12 !== first % 12,
    ) as number;
    midi.source.noteOn(foreign);
    await tick();
    const wrong = document.querySelector(`[data-key-midi="${foreign}"]`) as HTMLElement;
    expect(wrong).toHaveAccessibleName(/nota que sobra/);
    expect(wrong.textContent).toContain('✕');
    const verdict = screen.getByTestId('verdict');
    expect(within(verdict).getByText(/Faltan:/)).toBeInTheDocument();
    expect(within(verdict).getByText(/Sobran:/)).toBeInTheDocument();
    expect(within(verdict).getByText(/Correctas:/)).toBeInTheDocument();
  });

  it('el acorde completo da Correcto con cualquier entrada y activa el siguiente acorde', async () => {
    render(PlayMode);
    const keys = missingKeys();
    keys.forEach((note) => keyboardInput.noteOn(note));
    await tick();
    expect(screen.getByTestId('verdict')).toHaveAttribute('data-status', 'ok');
    expect(screen.getByText('Correcto')).toBeInTheDocument();
    expect(screen.getByTestId('play-score')).toHaveTextContent('Acertados: 1 de 1');
    const symbolBefore = screen.getByTestId('play-symbol').textContent;
    keys.forEach((note) => keyboardInput.noteOff(note));
    await fireEvent.click(screen.getByRole('button', { name: 'Siguiente acorde' }));
    expect(screen.getByTestId('play-score')).toHaveTextContent('de 2');
    expect(screen.getByTestId('play-symbol').textContent).not.toBe(symbolBefore);
  });

  it('el teclado del ordenador y el toque alimentan la misma validación', async () => {
    render(PlayMode);
    await fireEvent.keyDown(window, { code: 'KeyA' });
    expect(keyboardInput.notes).toEqual([60]);
    await fireEvent.keyUp(window, { code: 'KeyA' });
    expect(keyboardInput.notes).toEqual([]);
    const key = document.querySelector('[data-key-midi="64"]') as HTMLElement;
    await fireEvent.pointerDown(key, { pointerId: 1, pointerType: 'touch' });
    expect(touchInput.notes).toEqual([64]);
    await fireEvent.pointerUp(window, { pointerId: 1 });
  });

  it('las teclas pulsadas suenan con el piano de la app', async () => {
    render(PlayMode);
    await fireEvent.keyDown(window, { code: 'KeyA' });
    expect(engine.current.calls).toContainEqual({ type: 'noteOn', midi: 60 });
  });

  it('el acierto se queda en pantalla al soltar las teclas', async () => {
    render(PlayMode);
    const keys = missingKeys();
    keys.forEach((note) => keyboardInput.noteOn(note));
    await tick();
    expect(screen.getByTestId('verdict')).toHaveAttribute('data-status', 'ok');
    keys.forEach((note) => keyboardInput.noteOff(note));
    await tick();
    expect(screen.getByTestId('verdict')).toHaveAttribute('data-status', 'ok');
    expect(screen.getByText('Correcto')).toBeInTheDocument();
  });

  it('el interruptor de avance automático está bajo la ayuda y solo en el ejercicio de un acorde', async () => {
    render(PlayMode);
    const auto = screen.getByRole('switch', { name: 'Pasar al siguiente acorde al acertar' });
    expect(auto).not.toBeChecked();
    expect(auto).not.toHaveAttribute('aria-describedby');
    const help = screen.getByRole('switch', { name: 'Ayuda en el teclado' });
    expect(help.compareDocumentPosition(auto) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    await fireEvent.click(auto);
    expect(auto).toBeChecked();
    await fireEvent.click(screen.getByRole('radio', { name: 'Progresión' }));
    expect(
      screen.queryByRole('switch', { name: 'Pasar al siguiente acorde al acertar' }),
    ).not.toBeInTheDocument();
  });

  it('Oír el acorde reproduce el acorde pedido', async () => {
    render(PlayMode);
    await fireEvent.click(screen.getByRole('button', { name: 'Oír el acorde' }));
    expect(engine.current.calls.at(-1)).toMatchObject({ type: 'playChord' });
  });

  it('con la inversión exigida muestra qué inversión se pide', () => {
    settings.strictInversion = true;
    render(PlayMode);
    expect(screen.getByTestId('play-inversion')).toBeInTheDocument();
  });

  it('el selector MIDI se oculta y se explica si no hay Web MIDI', () => {
    render(PlayMode);
    expect(screen.queryByRole('combobox', { name: 'Dispositivo' })).not.toBeInTheDocument();
    expect(screen.getByTestId('midi-unsupported')).toBeInTheDocument();
  });

  it('cambiar de ejercicio de acordes reinicia el marcador', async () => {
    render(PlayMode);
    await fireEvent.click(screen.getByRole('radio', { name: /Nivel 4/ }));
    expect(screen.getByTestId('play-score')).toHaveTextContent('Acertados: 0 de 1');
  });

  describe('progresión', () => {
    it('muestra la progresión, el tempo y el botón de empezar', async () => {
      render(PlayMode);
      await fireEvent.click(screen.getByRole('radio', { name: 'Progresión' }));
      expect(screen.getByRole('combobox', { name: 'Progresión' })).toBeInTheDocument();
      expect(screen.getByRole('combobox', { name: 'Tonalidad' })).toBeInTheDocument();
      expect(screen.getByTestId('play-tempo')).toHaveTextContent(/BPM/);
      expect(screen.getByRole('button', { name: 'Empezar' })).toBeInTheDocument();
      expect(screen.getByTestId('play-steps').querySelectorAll('li')).toHaveLength(4);
    });

    it('ofrece las repeticiones encima del tempo, por defecto 1, y se cambian con el teclado', async () => {
      render(PlayMode);
      await fireEvent.click(screen.getByRole('radio', { name: 'Progresión' }));
      const repeats = screen.getByRole('spinbutton', { name: 'Repeticiones' });
      expect(repeats).toHaveValue(1);
      const tempo = screen.getByLabelText(/^Tempo/);
      expect(
        repeats.compareDocumentPosition(tempo) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
      await fireEvent.change(repeats, { target: { value: '3' } });
      expect(repeats).toHaveValue(3);
      await fireEvent.change(repeats, { target: { value: '0' } });
      expect(repeats).toHaveValue(1);
    });

    it('antes de empezar el piano está libre: marca lo que se toca con MIDI y con el teclado del ordenador', async () => {
      render(PlayMode);
      await fireEvent.click(screen.getByRole('radio', { name: 'Progresión' }));
      expect(screen.queryAllByRole('button', { name: /nota que suena/ })).toHaveLength(0);
      midi.source.noteOn(64, 0.8);
      await tick();
      const played = screen.getAllByRole('button', { name: /nota que suena/ });
      expect(played.map((key) => key.getAttribute('data-key-midi'))).toEqual(['64']);
      midi.source.noteOff(64);
      await fireEvent.keyDown(window, { code: 'KeyA' });
      await tick();
      expect(screen.getAllByRole('button', { name: /nota que suena/ })).toHaveLength(1);
      await fireEvent.keyUp(window, { code: 'KeyA' });
      expect(engine.current.calls.some((call) => call.type === 'noteOn' && call.midi === 60)).toBe(
        true,
      );
    });

    it('los acordes van justo encima del piano y el metrónomo justo debajo', async () => {
      render(PlayMode);
      await fireEvent.click(screen.getByRole('radio', { name: 'Progresión' }));
      const steps = screen.getByTestId('play-steps');
      const keyboard = screen.getByRole('group', { name: 'Teclado de piano' }).parentElement!;
      const meter = screen.getByTestId('play-meter');
      expect(steps.nextElementSibling).toBe(keyboard);
      expect(keyboard.nextElementSibling).toBe(meter);
    });

    it('pulsar un acorde parado lo muestra en el piano y lo hace sonar', async () => {
      render(PlayMode);
      await fireEvent.click(screen.getByRole('radio', { name: 'Progresión' }));
      engine.current.calls = [];
      await fireEvent.click(screen.getByRole('button', { name: /^Ver y oír G, V/ }));
      const shown = screen.getAllByRole('button', { name: /de este acorde/ });
      expect(shown.length).toBeGreaterThanOrEqual(3);
      expect(engine.current.calls.at(-1)).toMatchObject({ type: 'playChord' });
      expect(screen.getByRole('button', { name: /^Ver y oír G, V/ })).toHaveAttribute(
        'aria-pressed',
        'true',
      );
    });

    it('la vista previa toca la progresión con la configuración elegida y se puede detener', async () => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
      try {
        render(PlayMode);
        await fireEvent.click(screen.getByRole('radio', { name: 'Progresión' }));
        await fireEvent.input(screen.getByLabelText(/^Tempo/), { target: { value: '200' } });
        engine.current.calls = [];
        await fireEvent.click(screen.getByTestId('play-preview'));
        expect(screen.queryByTestId('play-preview')).not.toBeInTheDocument();
        await vi.advanceTimersByTimeAsync(300 * 4 + 20);
        expect(engine.current.calls.some((call) => call.type === 'playNote')).toBe(true);
        expect(screen.getAllByRole('button', { name: /de este acorde/ }).length).toBeGreaterThan(2);
        await fireEvent.click(screen.getByRole('button', { name: 'Detener' }));
        expect(screen.getByTestId('play-preview')).toBeInTheDocument();
        expect(screen.queryByTestId('run-summary')).not.toBeInTheDocument();
      } finally {
        vi.useRealTimers();
      }
    });

    it('con un acorde pulsado, cada nota que suena por MIDI se ve en el piano, esté o no en el acorde', async () => {
      render(PlayMode);
      await fireEvent.click(screen.getByRole('radio', { name: 'Progresión' }));
      await fireEvent.click(screen.getByRole('button', { name: /^Ver y oír G, V/ }));
      const shown = screen
        .getAllByRole('button', { name: /de este acorde/ })
        .map((key) => Number(key.getAttribute('data-key-midi')));
      // Una nota del acorde en otra octava vale, pero no es una tecla de la guía: antes no se veía.
      const otherOctave = shown.map((note) => note + 12).find((note) => !shown.includes(note))!;
      // Y una blanca que no es del acorde, que sobra.
      const foreign = [60, 62, 64, 65, 69, 71].find(
        (note) => !shown.some((guide) => guide % 12 === note % 12),
      )!;
      for (const note of [otherOctave, foreign]) {
        midi.source.noteOn(note, 0.8);
        await tick();
        const key = document.querySelector(`[data-key-midi="${note}"]`) as HTMLElement;
        expect(key, `nota ${note}`).toHaveAttribute('aria-pressed', 'true');
        // La nota del acorde en otra octava se ve como correcta; la ajena, como la que sobra.
        expect(key).toHaveAccessibleName(
          note === otherOctave ? /tocada en otra octava/ : /nota que sobra/,
        );
        midi.source.noteOff(note);
        await tick();
        expect(key).toHaveAttribute('aria-pressed', 'false');
      }
    });

    it('con la vista previa en marcha también se ven las notas que tocas por MIDI', async () => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
      try {
        render(PlayMode);
        await fireEvent.click(screen.getByRole('radio', { name: 'Progresión' }));
        await fireEvent.input(screen.getByLabelText(/^Tempo/), { target: { value: '200' } });
        await fireEvent.click(screen.getByTestId('play-preview'));
        await vi.advanceTimersByTimeAsync(300 * 4 + 20);
        midi.source.noteOn(73, 0.8);
        await tick();
        expect(document.querySelector('[data-key-midi="73"]')).toHaveAttribute(
          'aria-pressed',
          'true',
        );
        midi.source.noteOff(73);
        await fireEvent.click(screen.getByRole('button', { name: 'Detener' }));
      } finally {
        vi.useRealTimers();
      }
    });

    it('ofrece apagar las inversiones bajo la ayuda del teclado, solo en la progresión', async () => {
      render(PlayMode);
      expect(screen.queryByRole('switch', { name: 'Usar inversiones' })).not.toBeInTheDocument();
      await fireEvent.click(screen.getByRole('radio', { name: 'Progresión' }));
      const help = screen.getByRole('switch', { name: 'Ayuda en el teclado' });
      const inversions = screen.getByRole('switch', { name: 'Usar inversiones' });
      expect(
        help.compareDocumentPosition(inversions) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
      expect(inversions).toBeChecked();
      await fireEvent.click(inversions);
      expect(inversions).not.toBeChecked();
      expect(
        screen.getByText(/Todos los acordes se tocan en estado fundamental/),
      ).toBeInTheDocument();
      // Con el Sol pulsado, sus notas son las del estado fundamental: Sol, Si y Re.
      await fireEvent.click(screen.getByRole('button', { name: /^Ver y oír G, V/ }));
      const notes = screen
        .getAllByRole('button', { name: /de este acorde/ })
        .map((key) => Number(key.getAttribute('data-key-midi')))
        .sort((a, b) => a - b);
      expect(notes[0]! % 12).toBe(7);
    });

    it('deja elegir el compás, lo explica y lo bloquea mientras suena', async () => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
      try {
        render(PlayMode);
        await fireEvent.click(screen.getByRole('radio', { name: 'Progresión' }));
        expect(screen.getByRole('radio', { name: '4/4' })).toBeChecked();
        expect(screen.getByTestId('play-bar-help')).toHaveTextContent('Cuatro pulsos');
        await fireEvent.click(screen.getByRole('radio', { name: '3/4' }));
        expect(screen.getByRole('radio', { name: '3/4' })).toBeChecked();
        expect(screen.getByTestId('play-bar-help')).toHaveTextContent('vals');
        const circles = screen.getByTestId('beat-circles');
        expect(circles.querySelectorAll('[data-beat-slot]')).toHaveLength(3);
        await fireEvent.click(screen.getByRole('button', { name: 'Empezar' }));
        expect(screen.getByRole('radio', { name: '4/4' })).toBeDisabled();
        await fireEvent.click(screen.getByRole('button', { name: 'Detener' }));
      } finally {
        vi.useRealTimers();
      }
    });

    it('muestra el compás y el metrónomo y, al terminar, los KPI', async () => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
      try {
        render(PlayMode);
        await fireEvent.click(screen.getByRole('radio', { name: 'Progresión' }));
        await fireEvent.input(screen.getByLabelText(/^Tempo/), { target: { value: '200' } });
        const meter = screen.getByTestId('beat-meter');
        expect(screen.getByTestId('beat-label')).toHaveTextContent('Metrónomo parado');
        expect(meter).toHaveAttribute('data-beat', '0');
        expect(screen.queryByTestId('run-summary')).not.toBeInTheDocument();

        await fireEvent.click(screen.getByRole('button', { name: 'Empezar' }));
        expect(screen.getByTestId('beat-label')).toHaveTextContent('Cuenta previa');
        expect(meter).toHaveAttribute('data-beat', '1');
        await vi.advanceTimersByTimeAsync(300);
        expect(meter).toHaveAttribute('data-beat', '2');
        await vi.advanceTimersByTimeAsync(300 * 3);
        expect(screen.getByTestId('beat-label')).toHaveTextContent('Compás 1 de 4');
        expect(within(meter).getByRole('progressbar')).toBeInTheDocument();

        // 4 compases de 4 pulsos a 200 BPM: 4,8 s en total.
        await vi.advanceTimersByTimeAsync(300 * 16 + 50);
        expect(screen.getByTestId('beat-label')).toHaveTextContent('Pasada terminada');
        const summary = screen.getByTestId('run-summary');
        // El piano va antes que los resultados de la pasada.
        const piano = screen.getByRole('group', { name: 'Teclado de piano' });
        expect(
          piano.compareDocumentPosition(summary) & Node.DOCUMENT_POSITION_FOLLOWING,
        ).toBeTruthy();
        expect(within(summary).getByTestId('kpi-accuracy')).toHaveTextContent('0 %');
        expect(within(summary).getByTestId('kpi-review')).toHaveTextContent('falló 1 de 1 vez');
        expect(within(summary).getByTestId('kpi-advice')).toHaveTextContent(/Baja el tempo/);
        expect(screen.getByTestId('play-summary')).toHaveTextContent('0 de 4 acordes correctos');
      } finally {
        vi.useRealTimers();
      }
    });

    it('con varias vueltas indica la vuelta y desglosa el resultado por vuelta', async () => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
      try {
        render(PlayMode);
        await fireEvent.click(screen.getByRole('radio', { name: 'Progresión' }));
        await fireEvent.input(screen.getByLabelText(/^Tempo/), { target: { value: '200' } });
        await fireEvent.change(screen.getByRole('spinbutton', { name: 'Repeticiones' }), {
          target: { value: '2' },
        });
        await fireEvent.click(screen.getByRole('button', { name: 'Empezar' }));
        expect(screen.getByRole('spinbutton', { name: 'Repeticiones' })).toBeDisabled();
        await vi.advanceTimersByTimeAsync(300 * 4 + 50);
        expect(screen.getByTestId('beat-meter')).toHaveTextContent('Vuelta 1 de 2');
        await vi.advanceTimersByTimeAsync(300 * 16 + 50);
        expect(screen.getByTestId('beat-label')).toHaveTextContent('Compás 5 de 8');
        expect(screen.getByTestId('beat-meter')).toHaveTextContent('Vuelta 2 de 2');
        await vi.advanceTimersByTimeAsync(300 * 16 + 100);
        expect(screen.getByTestId('kpi-repetitions')).toHaveTextContent('Vuelta 2: 0 %');
        expect(screen.getByTestId('play-steps').querySelector('li')).toHaveTextContent('Antes:');
      } finally {
        vi.useRealTimers();
      }
    });

    describe('a dos manos', () => {
      async function openTwoHands() {
        render(PlayMode);
        await fireEvent.click(screen.getByRole('radio', { name: 'Progresión' }));
        await fireEvent.input(screen.getByLabelText(/^Tempo/), { target: { value: '200' } });
        await fireEvent.click(screen.getByRole('switch', { name: 'Ejercicio a dos manos' }));
      }

      /** Teclas marcadas como faltantes de una mano en el teclado. */
      function keysOf(hand: 'derecha' | 'izquierda'): number[] {
        return screen
          .getAllByRole('button', { name: new RegExp(`nota que falta, mano ${hand}`) })
          .map((key) => Number(key.getAttribute('data-key-midi')));
      }

      it('el interruptor está en la progresión, apagado, y al activarlo pide los golpes de cada mano', async () => {
        render(PlayMode);
        expect(
          screen.queryByRole('switch', { name: 'Ejercicio a dos manos' }),
        ).not.toBeInTheDocument();
        await fireEvent.click(screen.getByRole('radio', { name: 'Progresión' }));
        const toggle = screen.getByRole('switch', { name: 'Ejercicio a dos manos' });
        expect(toggle).not.toBeChecked();
        expect(screen.queryByTestId('two-hands-controls')).not.toBeInTheDocument();
        await fireEvent.click(toggle);
        expect(screen.getByRole('spinbutton', { name: 'Derecha' })).toHaveValue(3);
        expect(screen.getByRole('spinbutton', { name: 'Izquierda' })).toHaveValue(1);
        expect(screen.getByTestId('two-hands-ratio')).toHaveTextContent('3 contra 1');
        await fireEvent.change(screen.getByRole('spinbutton', { name: 'Derecha' }), {
          target: { value: '4' },
        });
        await fireEvent.change(screen.getByRole('spinbutton', { name: 'Izquierda' }), {
          target: { value: '3' },
        });
        expect(screen.getByTestId('two-hands-ratio')).toHaveTextContent('4 contra 3');
        await fireEvent.change(screen.getByRole('spinbutton', { name: 'Derecha' }), {
          target: { value: '40' },
        });
        expect(screen.getByRole('spinbutton', { name: 'Derecha' })).toHaveValue(8);
        const right = screen.getByRole('group', { name: 'Octava de la mano derecha' });
        const left = screen.getByRole('group', { name: 'Octava de la mano izquierda' });
        expect(within(right).getByRole('radio', { name: '4' })).toBeChecked();
        expect(within(left).getByRole('radio', { name: '3' })).toBeChecked();
        // Subir la izquierda a la octava de la derecha aparta a la derecha una octava.
        await fireEvent.click(within(left).getByRole('radio', { name: '4' }));
        expect(within(left).getByRole('radio', { name: '4' })).toBeChecked();
        expect(within(right).getByRole('radio', { name: '5' })).toBeChecked();
      });

      it('si se activa con la pasada en marcha, el cambio se aplica al detener', async () => {
        vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
        try {
          render(PlayMode);
          await fireEvent.click(screen.getByRole('radio', { name: 'Progresión' }));
          await fireEvent.input(screen.getByLabelText(/^Tempo/), { target: { value: '200' } });
          await fireEvent.click(screen.getByRole('button', { name: 'Empezar' }));
          await vi.advanceTimersByTimeAsync(300 * 5);
          await fireEvent.click(screen.getByRole('switch', { name: 'Ejercicio a dos manos' }));
          expect(screen.getByRole('switch', { name: 'Ejercicio a dos manos' })).toBeChecked();
          expect(screen.getByText(/Se aplicará cuando detengas o termine/)).toBeInTheDocument();
          const lanes = screen.getByTestId('hit-lanes');
          expect(lanes.querySelector('[data-lane="right"]')).not.toBeInTheDocument();
          expect(lanes.querySelector('[data-lane="chord"]')).toBeInTheDocument();
          await fireEvent.click(screen.getByRole('button', { name: /Detener/ }));
          expect(screen.getByRole('switch', { name: 'Ejercicio a dos manos' })).toBeChecked();
          expect(screen.queryByText(/Se aplicará cuando detengas/)).not.toBeInTheDocument();
          expect(screen.getByTestId('two-hands-controls')).toBeInTheDocument();
        } finally {
          vi.useRealTimers();
        }
      });

      it('al sonar dibuja los golpes de cada mano, un veredicto por mano y bloquea los controles', async () => {
        vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
        try {
          await openTwoHands();
          await fireEvent.click(screen.getByRole('button', { name: 'Empezar' }));
          await vi.advanceTimersByTimeAsync(300 * 4 + 20);
          const lanes = screen.getByTestId('hit-lanes');
          expect(lanes.querySelectorAll('[data-lane="right"] .hit')).toHaveLength(3);
          expect(lanes.querySelectorAll('[data-lane="left"] .hit')).toHaveLength(1);
          expect(screen.getByText('Mano derecha')).toBeInTheDocument();
          expect(screen.getByText('Mano izquierda')).toBeInTheDocument();
          expect(screen.getByRole('spinbutton', { name: 'Derecha' })).toBeDisabled();

          const left = keysOf('izquierda');
          const right = keysOf('derecha');
          expect(Math.max(...left)).toBeLessThan(Math.min(...right));
          left.forEach((note) => midi.source.noteOn(note, 0.8));
          await tick();
          const panels = screen.getAllByTestId('verdict');
          expect(panels).toHaveLength(2);
          expect(panels[0]).toHaveAttribute('data-status', 'empty');
          expect(panels[1]).toHaveAttribute('data-status', 'ok');
          left.forEach((note) => midi.source.noteOff(note));
        } finally {
          vi.useRealTimers();
        }
      });

      it('los círculos del metrónomo, las marcas de pulso y los golpes comparten el mismo eje', async () => {
        vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
        try {
          await openTwoHands();
          await fireEvent.click(screen.getByRole('button', { name: 'Empezar' }));
          await vi.advanceTimersByTimeAsync(300 * 4 + 20);
          const lanes = screen.getByTestId('hit-lanes');
          const left = (element: Element) => (element as HTMLElement).style.left;
          const circles = [...lanes.querySelectorAll('[data-beat-slot]')].map(left);
          expect(circles).toEqual(['0%', '25%', '50%', '75%']);
          // Cada carril tiene una marca por pulso, justo bajo su círculo.
          for (const lane of ['right', 'left']) {
            const ticks = [...lanes.querySelectorAll(`[data-lane="${lane}"] .tick`)].map(left);
            expect(ticks).toEqual(circles);
          }
          // Tres golpes en cuatro pulsos caen a 0, 1,33 y 2,67 pulsos: entre las marcas, no sobre ellas.
          const hits = [...lanes.querySelectorAll('[data-lane="right"] .hit')].map((hit) =>
            Number.parseFloat(left(hit)),
          );
          expect(hits.map((value) => Math.round(value * 100) / 100)).toEqual([0, 33.33, 66.67]);
          expect(lanes.querySelectorAll('[data-lane="left"] .hit')).toHaveLength(1);
        } finally {
          vi.useRealTimers();
        }
      });

      it('cada mano lleva su color y la tecla no lleva letras de mano', async () => {
        vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
        try {
          await openTwoHands();
          await fireEvent.click(screen.getByRole('button', { name: 'Empezar' }));
          await vi.advanceTimersByTimeAsync(300 * 4 + 20);
          const key = (hand: 'derecha' | 'izquierda') =>
            screen.getAllByRole('button', { name: new RegExp(`nota que falta, mano ${hand}`) })[0]!;
          expect(key('derecha').getAttribute('style')).toContain('--pl-hand-right');
          expect(key('izquierda').getAttribute('style')).toContain('--pl-hand-left');
          expect(key('derecha').querySelector('.badge')).toBeNull();
          expect(key('izquierda').querySelector('.badge')).toBeNull();

          // Lo acertado conserva el color de su mano, con ✓.
          const notes = screen
            .getAllByRole('button', { name: /nota que falta, mano izquierda/ })
            .map((item) => Number(item.getAttribute('data-key-midi')));
          notes.forEach((note) => midi.source.noteOn(note, 0.8));
          await tick();
          const done = screen.getAllByRole('button', { name: /nota correcta, mano izquierda/ })[0]!;
          expect(done.getAttribute('style')).toContain('--pl-hand-left');
          expect(done.getAttribute('style')).not.toContain('color-mix');
          expect(done.textContent).toContain('✓');
          notes.forEach((note) => midi.source.noteOff(note));

          const panels = screen.getAllByTestId('verdict');
          expect(panels[0]).toHaveAttribute('data-hand', 'right');
          expect(panels[1]).toHaveAttribute('data-hand', 'left');
          const lanes = screen.getByTestId('hit-lanes');
          expect(lanes.querySelector('[data-lane="right"]')).toBeInTheDocument();
        } finally {
          vi.useRealTimers();
        }
      });

      it('con Mayús el teclado del ordenador toca la mano izquierda, por debajo de la derecha', async () => {
        vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
        try {
          await openTwoHands();
          await fireEvent.click(screen.getByRole('button', { name: 'Empezar' }));
          await vi.advanceTimersByTimeAsync(300 * 4 + 20);
          const right = keysOf('derecha');
          await fireEvent.keyDown(window, { code: 'KeyA' });
          await fireEvent.keyDown(window, { code: 'KeyS', shiftKey: true });
          const [high, low] = [
            ...keyboardInput.notes.slice(-1),
            ...keyboardInput.notes.slice(0, 1),
          ] as [number, number];
          expect(low).toBeLessThan(Math.min(...right));
          expect(high).toBeGreaterThanOrEqual(60);
          expect(document.body.textContent).toMatch(/mantén\s+Mayús/);
          await fireEvent.keyUp(window, { code: 'KeyA' });
          await fireEvent.keyUp(window, { code: 'KeyS' });
        } finally {
          vi.useRealTimers();
        }
      });

      it('al terminar, los KPI cuentan golpes y desglosan por mano', async () => {
        vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
        try {
          await openTwoHands();
          await fireEvent.click(screen.getByRole('button', { name: 'Empezar' }));
          await vi.advanceTimersByTimeAsync(300 * 4 + 300 * 16 + 100);
          const summary = screen.getByTestId('run-summary');
          expect(within(summary).getByTestId('kpi-accuracy')).toHaveTextContent('0 de 16 golpes');
          expect(within(summary).getByTestId('kpi-hands')).toHaveTextContent('Derecha: 0 %');
          expect(within(summary).getByTestId('kpi-hands')).toHaveTextContent('Izquierda: 0 %');
          expect(screen.getAllByTestId('hand-hits')[0]).toHaveTextContent('Derecha 0/3');
        } finally {
          vi.useRealTimers();
        }
      });
    });

    it('al empezar cuenta un compás y marca el acorde actual', async () => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
      try {
        render(PlayMode);
        await fireEvent.click(screen.getByRole('radio', { name: 'Progresión' }));
        await fireEvent.click(screen.getByRole('button', { name: 'Empezar' }));
        expect(screen.getByTestId('play-count')).toHaveTextContent('1');
        expect(screen.getByRole('button', { name: 'Detener' })).toBeInTheDocument();
        await vi.advanceTimersByTimeAsync((60_000 / 84) * 4 + 10);
        expect(screen.getByTestId('play-symbol')).toBeInTheDocument();
        const current = screen
          .getByTestId('play-steps')
          .querySelector('[aria-current="step"]') as HTMLElement;
        expect(current).toBeInTheDocument();
        await fireEvent.click(screen.getByRole('button', { name: 'Detener' }));
        expect(screen.getByRole('button', { name: 'Empezar' })).toBeInTheDocument();
      } finally {
        vi.useRealTimers();
      }
    });
  });
});

describe('modo Tocar: dominio', () => {
  beforeEach(async () => {
    await db.chordMastery.clear();
    mastery.records.clear();
    mastery.loaded = true;
  });

  it('enseña el dominio de los acordes que registra el Escenario', async () => {
    const now = Date.now();
    mastery.records.set('chord:C', {
      id: 'chord:C',
      kind: 'chord',
      level: 5,
      dueAt: now + 86_400_000,
      hits: 5,
      misses: 0,
      updatedAt: now,
    });
    render(PlayMode);
    expect(screen.getByTestId('pool-mastery')).toHaveTextContent('Dominas 1 de 6 acordes');
    expect(screen.getByRole('radio', { name: /Nivel 1/ })).toBeChecked();
    await fireEvent.click(screen.getByText('Dominio por acorde'));
    const row = within(screen.getByTestId('play-mastery')).getByText('C').closest('li');
    expect(row).toHaveTextContent('5/5');
  });

  it('un acorde acertado se guarda como chord:<símbolo>', async () => {
    render(PlayMode);
    const symbol = screen.getByTestId('play-symbol').textContent?.trim() as string;
    expect(screen.getByTestId('play-target-mastery')).toHaveTextContent('Sin practicar');
    for (const midiNote of missingKeys()) touchInput.noteOn(midiNote);
    await vi.waitFor(() => expect(mastery.records.get(`chord:${symbol}`)?.hits).toBe(1));
    await vi.waitFor(async () =>
      expect((await db.chordMastery.get(`chord:${symbol}`))?.level).toBe(1),
    );
  });
});
