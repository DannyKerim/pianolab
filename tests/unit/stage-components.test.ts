import { fireEvent, render, screen, waitFor, within } from '@testing-library/svelte';
import { tick } from 'svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SilentAudioOut } from '../../src/engines/audio-out';
import { analyzeSong, parseSong, resolveKey } from '../../src/core/song';

const engine = vi.hoisted(() => ({ current: null as unknown as SilentAudioOut }));

vi.mock('../../src/state/audio.svelte', async () => {
  const { SilentAudioOut } = await import('../../src/engines/audio-out');
  engine.current = new SilentAudioOut();
  return { audio: { engine: engine.current, status: 'idle' }, reference: engine.current };
});

const { settings } = await import('../../src/state/settings.svelte');
const { midi } = await import('../../src/state/midi.svelte');
const { library } = await import('../../src/state/library.svelte');
const { editor } = await import('../../src/state/songs.svelte');
const { default: ChordRail } = await import('../../src/ui/components/ChordRail.svelte');
const { default: LyricsView } = await import('../../src/ui/components/LyricsView.svelte');
const { default: BandControls } = await import('../../src/ui/components/BandControls.svelte');
const { default: Escenario } = await import('../../src/ui/surfaces/Escenario.svelte');

const SONG = `{title: Rail}
{key: C}
{start_of_verse}
[C]Hola [Am]mundo [F]feliz [G7]hoy
{end_of_verse}
{start_of_chorus}
[C]Coro [F]canta
{end_of_chorus}`;

function railProps(overrides: Record<string, unknown> = {}) {
  const { song } = parseSong(SONG);
  const key = resolveKey(song);
  return {
    song,
    analysis: analyzeSong(song, key?.key as NonNullable<typeof key>['key']),
    notation: 'americana' as const,
    ...overrides,
  };
}

beforeEach(() => {
  // jsdom no implementa <dialog>: se abre y se cierra con el atributo.
  HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close = function (this: HTMLDialogElement) {
    this.removeAttribute('open');
  };
  settings.notation = 'americana';
  settings.showAltNotation = false;
});

describe('ChordRail', () => {
  it('muestra cada acorde con su número romano y el nombre de su función, no solo color', () => {
    render(ChordRail, railProps());
    const rail = screen.getByTestId('chord-rail');
    expect(within(rail).getAllByText('Tónica')).toHaveLength(2);
    expect(within(rail).getByText('Relativo')).toBeInTheDocument();
    expect(within(rail).getAllByText('Subdominante').length).toBeGreaterThan(0);
    expect(within(rail).getByText('Dominante')).toBeInTheDocument();
    expect(within(rail).getByText('vi')).toBeInTheDocument();
    expect(within(rail).getByText('V7')).toBeInTheDocument();
    expect(within(rail).getByText('Verso')).toBeInTheDocument();
    expect(within(rail).getByText('Coro')).toBeInTheDocument();
  });

  it('el color de cada acorde sale de los tokens', () => {
    render(ChordRail, railProps());
    const cell = screen.getByTestId('chord-rail').querySelector('[data-event="3"]') as HTMLElement;
    expect(cell.style.borderColor).toContain('var(--pl-fn-dominant)');
    expect(cell.getAttribute('style')).not.toMatch(/#[0-9a-f]{3,6}/i);
  });

  it('señala el acorde actual y el siguiente, y el compás de inicio', () => {
    render(ChordRail, railProps({ currentIndex: 1, nextIndex: 2, startBar: 4 }));
    const rail = screen.getByTestId('chord-rail');
    const current = rail.querySelector('[data-current="true"]') as HTMLElement;
    expect(current.dataset.event).toBe('1');
    expect(current).toHaveAttribute('aria-current', 'step');
    expect((rail.querySelector('[data-next="true"]') as HTMLElement).dataset.event).toBe('2');
    expect(rail.querySelector('[data-start="true"]')).not.toBeNull();
    expect(within(rail).getByText('siguiente acorde')).toBeInTheDocument();
  });

  it('marca el inicio y el final del bucle', () => {
    render(ChordRail, railProps({ loop: { from: 4, to: 12 } }));
    expect(screen.getByTitle('Inicio del bucle')).toBeInTheDocument();
    expect(screen.getByTitle('Final del bucle')).toBeInTheDocument();
    expect(screen.getByTestId('chord-rail').querySelectorAll('[data-loop="true"]')).toHaveLength(2);
  });

  it('elegir un compás avisa con su posición', async () => {
    const onselectbar = vi.fn();
    render(ChordRail, railProps({ onselectbar, startBar: 0 }));
    await fireEvent.click(screen.getByRole('button', { name: 'Empezar desde el compás 3' }));
    expect(onselectbar).toHaveBeenCalledWith(2);
  });

  it('la vista previa corta los compases y lo dice', () => {
    render(ChordRail, railProps({ maxBars: 2 }));
    expect(screen.getByText(/primeros 2 compases de 6/)).toBeInTheDocument();
  });

  it('un silencio se muestra como N.C. sin función', () => {
    const { song } = parseSong('| C | N.C. |');
    render(ChordRail, { song, analysis: [null, null], notation: 'americana' });
    expect(screen.getByText('N.C.')).toBeInTheDocument();
  });

  it('usa la notación latina y la otra en pequeño', () => {
    render(ChordRail, railProps({ notation: 'latina', altNotation: 'americana' }));
    expect(screen.getAllByText('Do').length).toBeGreaterThan(0);
    expect(screen.getAllByTestId('alt-name')[0]).toHaveTextContent('C');
  });
});

describe('ChordRail: dónde se coloca', () => {
  const rect = (left: number) =>
    ({
      left,
      right: left + 100,
      top: 0,
      bottom: 0,
      width: 100,
      height: 0,
      x: left,
      y: 0,
    }) as DOMRect;
  let scrollTo: ReturnType<typeof vi.fn>;
  let restore: (() => void)[] = [];

  beforeEach(() => {
    scrollTo = vi.fn();
    const originalScrollTo = HTMLElement.prototype.scrollTo;
    const originalRect = Element.prototype.getBoundingClientRect;
    const width = Object.getOwnPropertyDescriptor(Element.prototype, 'clientWidth');
    HTMLElement.prototype.scrollTo = scrollTo as unknown as typeof HTMLElement.prototype.scrollTo;
    // El carril empieza en x=100 (tras la columna de etiquetas) y el compás 3 en x=700.
    Element.prototype.getBoundingClientRect = function (this: Element) {
      if (this.getAttribute('data-testid') === 'chord-rail') return rect(100);
      if (this.getAttribute('data-bar') === '3') return rect(700);
      if (this.getAttribute('data-bar') === '0') return rect(100);
      return rect(0);
    };
    Object.defineProperty(Element.prototype, 'clientWidth', { configurable: true, get: () => 600 });
    restore = [
      () => (HTMLElement.prototype.scrollTo = originalScrollTo),
      () => (Element.prototype.getBoundingClientRect = originalRect),
      () => width && Object.defineProperty(Element.prototype, 'clientWidth', width),
    ];
  });

  afterEach(() => restore.forEach((undo) => undo()));

  it('deja el compás que suena en el primer tercio medido desde el carril, no desde la página', () => {
    render(ChordRail, railProps({ currentIndex: 3 }));
    // El acorde 3 está en el compás 3 (x=700, carril en x=100): 600 de recorrido menos 200.
    expect(scrollTo).toHaveBeenLastCalledWith(expect.objectContaining({ left: 400 }));
  });

  it('en la cuenta previa va al compás de salida aunque todavía no suene ninguno', () => {
    render(ChordRail, railProps({ focusBar: 3 }));
    expect(scrollTo).toHaveBeenCalledTimes(1);
    expect(scrollTo).toHaveBeenLastCalledWith(expect.objectContaining({ left: 400 }));
  });

  it('sin acorde sonando ni compás de salida no se mueve', () => {
    render(ChordRail, railProps());
    expect(scrollTo).not.toHaveBeenCalled();
  });

  it('el compás que suena manda sobre el de salida', () => {
    render(ChordRail, railProps({ currentIndex: 0, focusBar: 3 }));
    expect(scrollTo).toHaveBeenLastCalledWith(expect.objectContaining({ left: 0 }));
  });
});

describe('ChordRail a dos manos', () => {
  const TEXT = `{title: Dos manos}
{key: C}
{time: 4/4}

{start_of_verse}
[C]Uno [Am]dos [F]tres [G]cuatro
{end_of_verse}

{start_of_right}
| N.C. C C C | Am Am . . | F F | G |
{end_of_right}

{start_of_left}
| C | Am | F . . G | G |
{end_of_left}
`;

  function handsProps(overrides: Record<string, unknown> = {}) {
    const { song } = parseSong(TEXT);
    const key = resolveKey(song);
    return {
      song,
      analysis: analyzeSong(song, key?.key as NonNullable<typeof key>['key']),
      notation: 'americana' as const,
      hands: song.hands,
      ...overrides,
    };
  }

  const lane = (hand: 'right' | 'left') =>
    screen.getByTestId('chord-rail').querySelectorAll(`[data-lane="${hand}"] [data-hand-event]`);

  it('dibuja una fila por mano con los acordes de cada una y la armonía encima', () => {
    render(ChordRail, handsProps());
    expect([...lane('right')].map((cell) => cell.textContent?.trim())).toEqual([
      '·silencio',
      'C',
      'C',
      'C',
      'Am',
      'Am',
      'F',
      'F',
      'G',
    ]);
    expect([...lane('left')].map((cell) => cell.textContent?.trim())).toEqual([
      'C',
      'Am',
      'F',
      'G',
      'G',
    ]);
    // La fila de armonía sigue con los acordes de la canción.
    expect(screen.getByTestId('chord-rail').querySelectorAll('[data-event]')).toHaveLength(4);
    expect(screen.getByRole('list', { name: 'Mano derecha, compás 1' })).toBeInTheDocument();
    expect(screen.getByRole('list', { name: 'Mano izquierda, compás 4' })).toBeInTheDocument();
  });

  it('el ritmo de cada mano se nota en el ancho de sus acordes', () => {
    render(ChordRail, handsProps());
    const cells = [...lane('right')] as HTMLElement[];
    // Primer compás: un pulso cada golpe. Segundo: Am dura 1 pulso y el siguiente 3.
    expect(cells[1]?.style.flexGrow).toBe('1');
    expect(cells[4]?.style.flexGrow).toBe('1');
    expect(cells[5]?.style.flexGrow).toBe('3');
    const left = [...lane('left')] as HTMLElement[];
    expect(left[2]?.style.flexGrow).toBe('3');
    expect(left[3]?.style.flexGrow).toBe('1');
  });

  it('señala el acorde que suena en cada mano por separado', () => {
    render(ChordRail, handsProps({ currentIndex: 0, rightIndex: 2, leftIndex: 0 }));
    const right = [...lane('right')];
    const left = [...lane('left')];
    expect(right[2]).toHaveAttribute('data-current', 'true');
    expect(right[1]).toHaveAttribute('data-current', 'false');
    expect(left[0]).toHaveAttribute('data-current', 'true');
    expect(right[2]).toHaveAttribute('aria-current', 'step');
  });

  it('pulsar el acorde de una mano avisa con el acorde de la canción que suena en ese momento', async () => {
    const onselectchord = vi.fn();
    render(ChordRail, handsProps({ onselectchord }));
    await fireEvent.click(screen.getAllByRole('button', { name: 'Ver y oír F, mano derecha' })[0]!);
    expect(onselectchord).toHaveBeenLastCalledWith(2);
    await fireEvent.click(
      screen.getAllByRole('button', { name: 'Ver y oír G, mano izquierda' })[1]!,
    );
    expect(onselectchord).toHaveBeenLastCalledWith(3);
  });

  it('un silencio no es un botón', () => {
    render(ChordRail, handsProps({ onselectchord: vi.fn() }));
    expect(screen.getAllByRole('button', { name: /^Ver y oír/ })).toHaveLength(13);
  });

  it('es más bajo que el carril de una mano', () => {
    const { container } = render(ChordRail, handsProps());
    expect(container.querySelectorAll('[data-lane]')).toHaveLength(8);
    expect(container.querySelector('[data-event] .text-lg')).toBeNull();
  });
});

describe('VerdictPanel compacto', () => {
  it('cabe en una línea de estado y solo da detalle si hay algo que contar', async () => {
    const { default: VerdictPanel } = await import('../../src/ui/components/VerdictPanel.svelte');
    const waiting = render(VerdictPanel, {
      verdict: null,
      chord: null,
      notation: 'americana',
      help: true,
      idleText: 'Toca el acorde',
      compact: true,
      title: 'Mano derecha',
      hand: 'right',
    });
    expect(screen.getByTestId('verdict')).toHaveAttribute('data-compact', 'true');
    expect(screen.getByText('Esperando')).toBeInTheDocument();
    // El texto de espera solo lo oyen los lectores de pantalla.
    expect(screen.getByText('Toca el acorde')).toHaveClass('sr-only');
    expect(screen.queryByRole('listitem')).not.toBeInTheDocument();
    waiting.unmount();
  });
});

describe('LyricsView', () => {
  it('pone cada acorde sobre su sílaba y resalta el actual', () => {
    const { song } = parseSong(SONG);
    render(LyricsView, { song, notation: 'americana', currentIndex: 1 });
    const lyrics = screen.getByTestId('lyrics');
    expect(within(lyrics).getByText('Hola')).toBeInTheDocument();
    expect(within(lyrics).getByText('Am')).toHaveAttribute('data-current', 'true');
    const first = within(lyrics).getAllByText('C', { selector: 'span[data-current]' })[0];
    expect(first).toHaveAttribute('data-current', 'false');
  });

  it('sin letra lo avisa', () => {
    const { song } = parseSong('| C | G |');
    render(LyricsView, { song, notation: 'americana' });
    expect(screen.getByText(/no tiene letra/)).toBeInTheDocument();
  });

  it('muestra una ventana de líneas que sigue al acorde actual', () => {
    const lines = Array.from({ length: 12 }, (_, index) => `[C]línea${index}`).join('\n');
    const { song } = parseSong(lines);
    const { rerender } = render(LyricsView, {
      song,
      notation: 'americana',
      currentIndex: 0,
      visibleLines: 3,
    });
    expect(screen.queryByText('línea0')).toBeInTheDocument();
    expect(screen.queryByText('línea9')).not.toBeInTheDocument();
    rerender({ song, notation: 'americana', currentIndex: 9, visibleLines: 3 });
    expect(screen.queryByText('línea9')).toBeInTheDocument();
    expect(screen.queryByText('línea0')).not.toBeInTheDocument();
  });
});

describe('BandControls', () => {
  it('cambia el estilo, el metrónomo y el volumen por pista', async () => {
    render(BandControls);
    await fireEvent.change(screen.getByLabelText('Estilo'), { target: { value: 'balada' } });
    expect(settings.bandStyleId).toBe('balada');
    expect(screen.getByText(/Lenta y abierta/)).toBeInTheDocument();
    await fireEvent.input(screen.getByRole('slider', { name: 'Bajo' }), {
      target: { value: '30' },
    });
    expect(settings.trackVolumes.bass).toBe(30);
    await fireEvent.input(screen.getByRole('slider', { name: 'Pad' }), { target: { value: '0' } });
    expect(screen.getByText('Mudo')).toBeInTheDocument();
    await fireEvent.change(screen.getByLabelText('Cuenta previa'), { target: { value: '2' } });
    expect(settings.countInBars).toBe(2);
    await fireEvent.click(screen.getByRole('switch', { name: 'Banda fantasma' }));
    expect(settings.stageBand).toBe(false);
    expect(screen.getByLabelText('Estilo')).toBeDisabled();
    await fireEvent.click(screen.getByRole('switch', { name: 'Banda fantasma' }));
  });
});

describe('BandControls con una canción', () => {
  beforeEach(() => {
    settings.stageBand = true;
    settings.bandStyleId = 'auto';
  });

  it('dice qué estilo suena y de dónde sale: de la canción, del compás o de lo elegido', async () => {
    const { song } = parseSong('{style: clasico}\n| D | A |');
    const { unmount } = render(BandControls, { song });
    expect(screen.getByTestId('style-help')).toHaveTextContent('Suena Clásico.');
    expect(screen.getByTestId('style-help')).toHaveTextContent('indica la propia canción');
    expect(screen.getByRole('option', { name: 'Automático (Clásico)' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Clásico (la de la canción)' })).toBeInTheDocument();
    await fireEvent.change(screen.getByLabelText('Estilo'), { target: { value: 'reggaeton' } });
    expect(screen.getByTestId('style-help')).toHaveTextContent('Suena Reggaetón.');
    expect(screen.getByTestId('style-help')).toHaveTextContent('La canción indica Clásico');
    unmount();

    settings.bandStyleId = 'auto';
    const plain = parseSong('{time: 3/4}\n| C | G |').song;
    render(BandControls, { song: plain });
    expect(screen.getByTestId('style-help')).toHaveTextContent('Suena Vals.');
    expect(screen.getByTestId('style-help')).toHaveTextContent('se elige por su compás (3/4)');
  });

  it('sin canción (Ajustes) explica el automático', () => {
    render(BandControls);
    expect(screen.getByTestId('style-help')).toHaveTextContent('el estilo que indica o');
    expect(
      screen.getByRole('option', { name: /Automático: el de cada canción/ }),
    ).toBeInTheDocument();
  });
});

describe('Escenario', () => {
  beforeEach(async () => {
    await library.load();
    for (const song of [...library.songs]) await library.remove(song.id);
    settings.lastSongId = null;
  });

  it('sin canciones ofrece escribir una o probar con ejemplos', () => {
    render(Escenario);
    expect(screen.getByTestId('stage-empty')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Probar con canciones de ejemplo' }),
    ).toBeInTheDocument();
  });

  it('con los ejemplos abre una canción y la pone a sonar con el audio programado', async () => {
    render(Escenario);
    await fireEvent.click(screen.getByRole('button', { name: 'Probar con canciones de ejemplo' }));
    await waitFor(() => expect(screen.queryByTestId('stage-empty')).toBeNull());
    expect(screen.getByTestId('stage-title').textContent).not.toBe('Ninguna canción abierta');
    expect(screen.getByTestId('chord-rail')).toBeInTheDocument();
    expect(screen.getByTestId('stage-status')).toHaveTextContent('Parado');
    engine.current.time = 10;
    await fireEvent.click(screen.getByTestId('stage-play'));
    await waitFor(() =>
      expect(screen.getByTestId('stage-status')).toHaveTextContent('Cuenta previa'),
    );
    expect(engine.current.calls.map((call) => call.type)).toContain('prepare');
    await fireEvent.click(screen.getByTestId('stage-play'));
    await waitFor(() => expect(screen.getByTestId('stage-status')).toHaveTextContent('Parado'));
  });

  async function openExample() {
    render(Escenario);
    await fireEvent.click(screen.getByRole('button', { name: 'Probar con canciones de ejemplo' }));
    await waitFor(() => expect(screen.queryByTestId('stage-empty')).toBeNull());
  }

  it('los acordes van justo encima del piano, el metrónomo justo debajo y la letra en su columna', async () => {
    await openExample();
    const rail = screen.getByTestId('chord-rail').closest('section') as HTMLElement;
    const meter = screen.getByTestId('stage-meter');
    const keyboard = screen.getByRole('group', { name: 'Teclado de piano' }).parentElement!
      .parentElement!;
    expect(rail.parentElement?.nextElementSibling).toBe(keyboard);
    expect(keyboard.nextElementSibling).toBe(meter);
    const lyrics = screen.getByTestId('lyrics');
    expect(lyrics.contains(meter)).toBe(false);
    const before = (a: Element, b: Element) =>
      Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
    expect(before(screen.getByTestId('stage-now'), rail)).toBe(true);
    // En pantallas estrechas la letra sube justo tras el acorde actual (order en CSS).
    expect(lyrics.className).toContain('order-2');
  });

  it('pulsar un acorde del carril lo muestra en el piano y lo hace sonar', async () => {
    await openExample();
    engine.current.calls = [];
    const rail = screen.getByTestId('chord-rail');
    const cells = [...rail.querySelectorAll<HTMLElement>('[data-event]')];
    const target = cells[3]!;
    await fireEvent.click(within(target).getByRole('button', { name: /^Ver y oír/ }));
    expect(target).toHaveAttribute('data-selected', 'true');
    expect(engine.current.calls.at(-1)).toMatchObject({ type: 'playChord' });
    const lit = screen
      .getAllByRole('button')
      .filter(
        (key) => key.dataset.keyMidi && /de este acorde/.test(key.getAttribute('aria-label') ?? ''),
      );
    expect(lit.length).toBeGreaterThanOrEqual(3);
  });

  it('con un acorde pulsado se ven las notas del acorde en otra octava y las que sobran', async () => {
    await openExample();
    const rail = screen.getByTestId('chord-rail');
    const cell = [...rail.querySelectorAll<HTMLElement>('[data-event]')][0]!;
    await fireEvent.click(within(cell).getByRole('button', { name: /^Ver y oír/ }));
    const guide = screen
      .getAllByRole('button', { name: /de este acorde/ })
      .map((key) => Number(key.getAttribute('data-key-midi')));
    const other = guide[0]! + 12;
    midi.source.noteOn(other, 0.8);
    await tick();
    const key = document.querySelector(`[data-key-midi="${other}"]`) as HTMLElement;
    expect(key).toHaveAttribute('aria-pressed', 'true');
    expect(key).toHaveAccessibleName(/tocada en otra octava/);
    midi.source.noteOff(other);
  });

  it('la vista previa arranca la canción con los acordes en el piano y se detiene', async () => {
    await openExample();
    engine.current.calls = [];
    await fireEvent.click(screen.getByTestId('stage-preview'));
    await waitFor(() =>
      expect(screen.getByTestId('stage-status')).toHaveTextContent('Cuenta previa'),
    );
    expect(screen.queryByTestId('stage-preview')).not.toBeInTheDocument();
    expect(
      within(screen.getByTestId('chord-rail')).queryAllByRole('button', { name: /^Ver y oír/ }),
    ).toHaveLength(0);
    await fireEvent.click(screen.getByTestId('stage-play'));
    expect(screen.getByTestId('stage-preview')).toBeInTheDocument();
  });

  it('el metrónomo del Escenario es el mismo medidor que en Tocar', async () => {
    await openExample();
    const meter = screen.getByTestId('beat-meter');
    expect(within(meter).getByTestId('beat-label')).toHaveTextContent('Metrónomo parado');
    expect(meter.querySelectorAll('.beat')).toHaveLength(
      Number(screen.getByTestId('stage-meter').querySelectorAll('.beat').length),
    );
    expect(meter.querySelectorAll('.beat').length).toBeGreaterThanOrEqual(2);
    expect(within(meter).getByRole('progressbar')).toBeInTheDocument();
  });

  it('el medidor dibuja la pista de Tocar: círculos, marcas de pulso y un carril con cabezal', async () => {
    await openExample();
    const meter = screen.getByTestId('stage-meter');
    const lanes = within(meter).getByTestId('hit-lanes');
    const circles = [...lanes.querySelectorAll('[data-beat-slot]')];
    expect(circles.length).toBeGreaterThanOrEqual(2);
    const ticks = [...lanes.querySelectorAll('[data-lane="chord"] .tick')];
    expect(ticks.map((tick) => (tick as HTMLElement).style.left)).toEqual(
      circles.map((circle) => (circle as HTMLElement).style.left),
    );
    // El primer acorde de la canción cae en el primer pulso del compás.
    expect(lanes.querySelector('[data-lane="chord"] .hit')).toHaveStyle({ left: '0%' });
  });

  it('a dos manos el medidor reparte los cambios de acorde en un carril por mano', async () => {
    await openExample();
    await fireEvent.click(screen.getByRole('switch', { name: 'Tocar a dos manos' }));
    const lanes = within(screen.getByTestId('stage-meter')).getByTestId('hit-lanes');
    expect(lanes.querySelector('[data-lane="right"]')).toBeInTheDocument();
    expect(lanes.querySelector('[data-lane="left"]')).toBeInTheDocument();
    expect(lanes.querySelector('[data-lane="chord"]')).not.toBeInTheDocument();
    await fireEvent.click(screen.getByRole('switch', { name: 'Tocar a dos manos' }));
  });

  it('a dos manos, antes de empezar, ya muestra el estado de cada mano', async () => {
    await openExample();
    await fireEvent.click(screen.getByRole('switch', { name: 'Tocar a dos manos' }));
    const panels = screen.getAllByTestId('verdict');
    expect(panels).toHaveLength(2);
    expect(panels.every((panel) => panel.getAttribute('data-compact') === 'true')).toBe(true);
    expect(screen.getAllByRole('list', { name: /^Mano derecha, compás/ }).length).toBeGreaterThan(
      2,
    );
    await fireEvent.click(screen.getByRole('switch', { name: 'Tocar a dos manos' }));
  });

  it('a dos manos muestra un veredicto por mano', async () => {
    await openExample();
    await fireEvent.click(screen.getByRole('switch', { name: 'Tocar a dos manos' }));
    expect(screen.getByTestId('two-hands-note')).toBeInTheDocument();
    await fireEvent.click(screen.getByTestId('stage-play'));
    await waitFor(() =>
      expect(screen.getByTestId('stage-status')).toHaveTextContent('Cuenta previa'),
    );
    await fireEvent.click(screen.getByTestId('stage-play'));
    await fireEvent.click(screen.getByRole('switch', { name: 'Tocar a dos manos' }));
  });

  it('el editor del panel señala errores con su línea y conserva el texto', async () => {
    render(Escenario);
    await fireEvent.click(screen.getByRole('button', { name: 'Escribir o importar una canción' }));
    const area = (await screen.findByRole('textbox', {
      name: 'Texto de la canción',
    })) as HTMLTextAreaElement;
    const source = '{key: Q}\n[C]uno [Xyz]dos';
    await fireEvent.input(area, { target: { value: source } });
    editor.flush();
    await waitFor(() => expect(screen.getByTestId('song-errors')).toHaveTextContent('Línea 1'));
    expect(screen.getByTestId('song-errors')).toHaveTextContent('Línea 2');
    expect(area.value).toBe(source);
    editor.discard();
  });
});
