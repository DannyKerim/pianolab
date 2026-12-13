import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_VALIDATION } from '../../src/core/practice';
import { chordSymbol, keyName } from '../../src/core/theory';
import { SilentAudioOut } from '../../src/engines/audio-out';
import { InputHub, NoteInputSource, SimulatedInput } from '../../src/engines/input';
import { START_DELAY_S } from '../../src/engines/band';
import { StageState, buildTargets, type StageSettings } from '../../src/state/stage.svelte';
import { parseSong } from '../../src/core/song';

const SONG = `{title: Prueba}
{key: C}
{tempo: 120}
{time: 4/4}

{start_of_verse}
| C | Am | F/A | G7 |
{end_of_verse}
{start_of_chorus}
| F | G | C |
{end_of_chorus}`;

function setup(overrides: Partial<StageSettings> = {}, duck = false) {
  const midi = new SimulatedInput('midi');
  const touch = new NoteInputSource('touch');
  const hub = new InputHub([midi, touch]);
  const audio = new SilentAudioOut();
  audio.time = 50;
  const settings: StageSettings = {
    stageBand: true,
    stageMetronome: true,
    bandStyleId: 'pop',
    countInBars: 1,
    trackVolumes: { bass: 80, drums: 80, pad: 80, click: 80 },
    ...overrides,
  };
  const timer: { run: (() => void) | null } = { run: null };
  const stage = new StageState({
    hub,
    audio,
    settings: () => settings,
    options: () => DEFAULT_VALIDATION,
    duck: () => duck,
    timers: {
      setInterval: (callback) => {
        timer.run = callback;
        return 1;
      },
      clearInterval: () => {
        timer.run = null;
      },
    },
  });
  const advance = (seconds: number, step = 0.05) => {
    for (let spent = 0; spent < seconds - 1e-9; spent += step) {
      (audio.time as number) += step;
      timer.run?.();
    }
  };
  return { stage, audio, midi, hub, settings, advance, timer };
}

afterEach(() => vi.useRealTimers());

describe('StageState: la canción', () => {
  it('abre una canción con su tempo, tonalidad y grados', () => {
    const { stage } = setup();
    stage.load(SONG, 'abc');
    expect(stage.songId).toBe('abc');
    expect(stage.title).toBe('Prueba');
    expect(stage.tempo).toBe(120);
    expect(stage.hasSong).toBe(true);
    expect(stage.resolved && keyName(stage.resolved.key, 'americana')).toBe('C mayor');
    expect(stage.analysis.map((entry) => entry?.numeral)).toEqual([
      'I',
      'vi',
      'IV',
      'V7',
      'IV',
      'V',
      'I',
    ]);
    expect(stage.phase).toBe('idle');
    expect(stage.loopToBar).toBe(6);
  });

  it('los objetivos llevan las voces conducidas y el bajo escrito', () => {
    const { song } = parseSong(SONG);
    const targets = buildTargets(song);
    expect(targets).toHaveLength(7);
    const slash = targets[2];
    expect(slash?.chord.bass?.name).toBe('A');
    // El bajo A va por debajo de las notas del acorde.
    expect(Math.min(...(slash?.midi ?? []))).toBe((slash?.midi ?? [])[0]);
    expect((slash?.midi?.[0] ?? 99) % 12).toBe(9);
    expect(
      buildTargets(parseSong('| C | N.C. | G |').song).map((target) => target === null),
    ).toEqual([false, true, false]);
  });

  it('antes de empezar pide el primer acorde del compás de inicio', () => {
    const { stage } = setup();
    stage.load(SONG);
    expect(chordSymbol(stage.target?.chord as never, 'americana')).toBe('C');
    stage.setStartBar(4);
    expect(chordSymbol(stage.target?.chord as never, 'americana')).toBe('F');
    stage.setStartBar(99);
    expect(stage.startBar).toBe(6);
  });

  it('una canción vacía no se puede reproducir', async () => {
    const { stage } = setup();
    stage.load('');
    expect(stage.hasSong).toBe(false);
    await stage.start();
    expect(stage.phase).toBe('idle');
    expect(stage.target).toBeNull();
  });
});

describe('StageState: transposición', () => {
  it('cambia acordes, tonalidad y teclas, y conserva los grados', () => {
    const { stage } = setup();
    stage.load(SONG);
    const before = stage.analysis.map((entry) => entry?.numeral);
    const keysBefore = stage.targets.map((target) => target?.midi);
    stage.setSemitones(2);
    expect(stage.song.events.map((event) => event.symbol)).toEqual([
      'D',
      'Bm',
      'G/B',
      'A7',
      'G',
      'A',
      'D',
    ]);
    expect(stage.resolved && keyName(stage.resolved.key, 'americana')).toBe('D mayor');
    expect(stage.analysis.map((entry) => entry?.numeral)).toEqual(before);
    expect(stage.targets.map((target) => target?.midi)).not.toEqual(keysBefore);
    expect(stage.targets[0]?.chord.rootPitchClass).toBe(2);
    stage.setSemitones(0);
    expect(stage.song.events[0]?.symbol).toBe('C');
  });

  it('normaliza los semitonos y para la reproducción', async () => {
    const { stage, advance } = setup();
    stage.load(SONG);
    await stage.start();
    advance(1);
    expect(stage.running).toBe(true);
    stage.setSemitones(7);
    expect(stage.running).toBe(false);
    expect(stage.semitones).toBe(-5);
    stage.setSemitones(-13);
    expect(stage.semitones).toBe(-1);
  });

  it('el texto transportado conserva la letra y los acordes nuevos', () => {
    const { stage } = setup();
    stage.load('{key: G}\n[G]Hola [D]mundo\n[Em]adiós [C]fin');
    stage.setSemitones(2);
    expect(stage.transposedSource()).toBe('{key: A}\n[A]Hola [E]mundo\n[F#m]adiós [D]fin');
  });
});

describe('StageState: reproducción', () => {
  it('cuenta un compás, sigue los acordes y termina', async () => {
    const { stage, audio, advance } = setup();
    stage.load(SONG);
    await stage.start();
    expect(audio.calls.map((call) => call.type)).toContain('prepare');
    expect(audio.calls.map((call) => call.type)).toContain('load');
    expect(stage.phase).toBe('countin');
    advance(0.3);
    expect(stage.countBeat).toBe(1);
    expect(stage.currentIndex).toBeNull();
    // Cuenta de 4 pulsos a 120 BPM: 2 s.
    advance(2);
    expect(stage.phase).toBe('playing');
    expect(stage.currentIndex).toBe(0);
    expect(stage.beat).toBe(0);
    advance(2);
    expect(stage.currentIndex).toBe(1);
    expect(stage.beat).toBe(4);
    advance(30);
    expect(stage.phase).toBe('done');
    expect(stage.currentIndex).toBeNull();
    expect(stage.running).toBe(false);
    expect(stage.loops).toBe(0);
  });

  it('sin cuenta previa empieza directamente en la canción', async () => {
    const { stage, advance } = setup({ countInBars: 0 });
    stage.load(SONG);
    await stage.start();
    expect(stage.phase).toBe('playing');
    advance(0.5);
    expect(stage.currentIndex).toBe(0);
  });

  it('empieza por el compás elegido', async () => {
    const { stage, advance } = setup({ countInBars: 0 });
    stage.load(SONG);
    stage.setStartBar(4);
    await stage.start();
    advance(0.5);
    expect(stage.beat).toBe(16);
    expect(stage.currentIndex).toBe(4);
    stage.setStartBar(0);
    expect(stage.startBar).toBe(4);
  });

  it('el acorde siguiente se ilumina en el último pulso del actual', async () => {
    const { stage, advance } = setup({ countInBars: 0 });
    stage.load(SONG);
    await stage.start();
    advance(0.3);
    expect(stage.beatsToNext).toBe(4);
    expect(stage.anticipating).toBe(false);
    expect(stage.nextIndex).toBe(1);
    // Pulso 3 del compás: el primer pulso cae a 0,2 s (margen de arranque) y cada uno dura 0,5 s.
    advance(1.45);
    expect(stage.beat).toBe(3);
    expect(stage.beatsToNext).toBe(1);
    expect(stage.anticipating).toBe(true);
    expect(chordSymbol(stage.nextTarget?.chord as never, 'americana')).toBe('Am');
  });

  it('durante la cuenta previa anticipa el primer acorde en el último pulso', async () => {
    const { stage, advance } = setup();
    stage.load(SONG);
    await stage.start();
    advance(0.3);
    expect(stage.anticipating).toBe(false);
    expect(stage.nextIndex).toBe(0);
    advance(1.6);
    expect(stage.countBeat).toBe(4);
    expect(stage.anticipating).toBe(true);
  });

  it('valida lo que se toca contra el acorde que suena, con cualquier entrada', async () => {
    const { stage, advance, midi } = setup({ countInBars: 0 });
    stage.load(SONG);
    await stage.start();
    advance(0.3);
    expect(stage.verdict?.status).toBe('empty');
    const [first] = stage.targets;
    for (const note of first?.midi ?? []) midi.noteOn(note, 0.8);
    expect(stage.verdict?.status).toBe('ok');
    advance(2);
    // Con el compás de La menor, el Do mayor ya no vale.
    expect(stage.currentIndex).toBe(1);
    expect(stage.verdict?.status).not.toBe('ok');
  });

  it('avisa al micrófono del acorde que se espera y del siguiente en el último pulso', async () => {
    const { stage, advance } = setup({ countInBars: 0 });
    stage.load(SONG);
    expect(stage.expected).toBeNull();
    await stage.start();
    advance(0.3);
    expect(stage.expected?.map((chord) => chordSymbol(chord, 'americana'))).toEqual(['C']);
    advance(1.45);
    expect(stage.expected?.map((chord) => chordSymbol(chord, 'americana'))).toEqual(['C', 'Am']);
    stage.stop();
    expect(stage.expected).toBeNull();
  });

  it('en un silencio no se pide nada', async () => {
    const { stage, advance } = setup({ countInBars: 0 });
    stage.load('{tempo: 120}\n| C | N.C. |');
    await stage.start();
    advance(2.3);
    expect(stage.currentIndex).toBe(1);
    expect(stage.verdict).toBeNull();
    expect(stage.expected).toBeNull();
  });

  it('baja el sonido de la app al empezar cada acorde si hay micrófono sin auriculares', async () => {
    vi.useFakeTimers();
    const { stage, audio, advance } = setup({ countInBars: 0 }, true);
    stage.load(SONG);
    await stage.start();
    advance(0.3);
    expect(audio.calls.filter((call) => call.type === 'duck')).toEqual([
      { type: 'duck', on: true },
    ]);
    vi.advanceTimersByTime(700);
    expect(audio.calls.filter((call) => call.type === 'duck').at(-1)).toEqual({
      type: 'duck',
      on: false,
    });
  });

  it('con auriculares no atenúa', async () => {
    const { stage, audio, advance } = setup({ countInBars: 0 }, false);
    stage.load(SONG);
    await stage.start();
    advance(3);
    expect(audio.calls.some((call) => call.type === 'duck')).toBe(false);
  });

  it('stop pone todo a cero y corta lo programado', async () => {
    const { stage, audio, advance } = setup({ countInBars: 0 });
    stage.load(SONG);
    await stage.start();
    advance(1);
    stage.stop();
    expect(stage.phase).toBe('idle');
    expect(stage.currentIndex).toBeNull();
    expect(stage.beat).toBeNull();
    expect(audio.calls.at(-1)).toEqual({ type: 'cancelScheduled' });
  });
});

describe('StageState: banda, metrónomo y volumen', () => {
  it('programa clics y banda según los ajustes', async () => {
    const { stage, audio, advance } = setup({ countInBars: 0 });
    stage.load(SONG);
    await stage.start();
    advance(3);
    expect(audio.scheduled.some((event) => event.type === 'click')).toBe(true);
    expect(audio.scheduled.some((event) => event.type === 'note' && event.track === 'bass')).toBe(
      true,
    );
    expect(audio.scheduled.some((event) => event.type === 'drum')).toBe(true);
  });

  it('sin banda ni metrónomo no programa nada', async () => {
    const { stage, audio, advance } = setup({
      countInBars: 0,
      stageBand: false,
      stageMetronome: false,
    });
    stage.load(SONG);
    await stage.start();
    advance(3);
    expect(audio.scheduled).toEqual([]);
  });

  it('apagar la banda y el metrónomo en marcha vale desde ahí', async () => {
    const { stage, audio, advance, settings } = setup({ countInBars: 0 });
    stage.load(SONG);
    await stage.start();
    advance(1);
    settings.stageBand = false;
    settings.stageMetronome = false;
    stage.applyBand();
    advance(0.3);
    const before = audio.scheduled.length;
    advance(2);
    expect(audio.scheduled).toHaveLength(before);
  });

  it('cambiar de estilo reconstruye la banda', () => {
    const { stage, settings } = setup();
    stage.load(SONG);
    const pop = stage.bandEvents();
    settings.bandStyleId = 'balada';
    expect(stage.bandEvents()).not.toEqual(pop);
    settings.bandStyleId = 'no existe';
    expect(stage.bandEvents()).toEqual(pop);
  });

  it('manda al audio los instrumentos del estilo que suena, también al cambiar de estilo', () => {
    const { stage, audio, settings } = setup();
    stage.applyBand();
    expect(audio.calls.some((call) => call.type === 'setBandSound')).toBe(false);
    stage.load(SONG);
    stage.applyBand();
    const last = () => audio.calls.filter((call) => call.type === 'setBandSound').at(-1);
    expect(last()).toEqual({ type: 'setBandSound', sound: { bass: 'electric', pad: 'organ' } });
    settings.bandStyleId = 'balada';
    stage.applyBand();
    expect(last()).toEqual({ type: 'setBandSound', sound: { bass: 'contrabass', pad: 'violin' } });
    settings.stageBand = false;
    const before = audio.calls.length;
    stage.applyBand();
    expect(audio.calls.slice(before).some((call) => call.type === 'setBandSound')).toBe(false);
  });

  it('manda el volumen de cada pista en dB', () => {
    const { audio, settings, stage } = setup();
    settings.trackVolumes = { bass: 80, drums: 40, pad: 0, click: 100 };
    stage.applyVolumes();
    expect(audio.volumes.bass).toBeCloseTo(0, 9);
    expect(audio.volumes.drums).toBeCloseTo(-6.02, 2);
    expect(audio.volumes.pad).toBe(-80);
    expect(audio.volumes.click).toBeGreaterThan(0);
  });
});

describe('StageState: tempo y rampa', () => {
  it('el primer clic cae tras el margen y a los 120 BPM el pulso dura 0,5 s', async () => {
    const { stage, audio, advance } = setup({ countInBars: 0, stageBand: false });
    stage.load(SONG);
    await stage.start();
    advance(2);
    const times = audio.scheduled.map((event) => event.at);
    expect(times[0]).toBeCloseTo(50 + START_DELAY_S, 9);
    expect((times[1] as number) - (times[0] as number)).toBeCloseTo(0.5, 9);
  });

  it('cambiar el tempo en marcha cambia la duración del pulso desde el siguiente', async () => {
    const { stage, audio, advance } = setup({ countInBars: 0, stageBand: false });
    stage.load(SONG);
    await stage.start();
    advance(1);
    stage.setTempo(60);
    advance(4);
    const times = audio.scheduled.map((event) => event.at);
    const gaps = times.slice(1).map((time, index) => time - (times[index] as number));
    expect(gaps.at(-1)).toBeCloseTo(1, 9);
    expect(gaps[0]).toBeCloseTo(0.5, 9);
    stage.setTempo(9999);
    expect(stage.tempo).toBe(220);
    stage.setTempo(1);
    expect(stage.tempo).toBe(40);
  });

  it('la rampa parte de un porcentaje del tempo y llega a él sin saltos', async () => {
    const { stage, audio, advance } = setup({ countInBars: 0, stageBand: false });
    stage.load('{tempo: 120}\n| C | G | C | G | C | G | C | G |');
    stage.setRampMode('continuous');
    stage.rampPercent = 50;
    stage.rampBars = 4;
    await stage.start();
    advance(40);
    const times = audio.scheduled.map((event) => event.at);
    const gaps = times.slice(1).map((time, index) => time - (times[index] as number));
    expect(gaps[0]).toBeGreaterThan(0.95);
    expect(gaps[0]).toBeLessThan(1);
    expect(gaps.at(-1)).toBeCloseTo(0.5, 9);
    for (let index = 1; index < gaps.length; index++) {
      expect(Math.abs((gaps[index] as number) - (gaps[index - 1] as number))).toBeLessThan(0.07);
    }
  });
});

describe('StageState: bucle A-B', () => {
  it('repite una sección sin hueco y el siguiente acorde del último es el primero', async () => {
    const { stage, audio, advance } = setup({ countInBars: 0, stageBand: false });
    stage.load(SONG);
    stage.setLoopMode('section');
    stage.setLoopSection(1);
    expect(stage.loop).toEqual({ from: 16, to: 28 });
    await stage.start();
    advance(0.3);
    expect(stage.beat).toBe(16);
    expect(stage.currentIndex).toBe(4);
    advance(5);
    expect(stage.currentIndex).toBe(6);
    expect(stage.nextIndex).toBe(4);
    advance(2);
    expect(stage.currentIndex).toBe(4);
    expect(stage.loops).toBe(1);
    const times = audio.scheduled.map((event) => event.at);
    for (let index = 1; index < times.length; index++) {
      expect((times[index] as number) - (times[index - 1] as number)).toBeCloseTo(0.5, 9);
    }
  });

  it('un rango de compases, en el orden en que se dé', () => {
    const { stage } = setup();
    stage.load(SONG);
    stage.setLoopBars(2, 3);
    stage.setLoopMode('bars');
    expect(stage.loop).toEqual({ from: 8, to: 16 });
    stage.setLoopBars(5, 1);
    expect(stage.loopFromBar).toBe(5);
    expect(stage.loopToBar).toBe(5);
    stage.setLoopBars(-4, 99);
    expect(stage.loop).toEqual({ from: 0, to: 28 });
    stage.setLoopMode('off');
    expect(stage.loop).toBeNull();
  });

  it('activar el bucle en marcha empieza a valer al llegar a su final', async () => {
    const { stage, advance } = setup({ countInBars: 0, stageBand: false });
    stage.load(SONG);
    await stage.start();
    advance(0.3);
    stage.setLoopBars(0, 1);
    stage.setLoopMode('bars');
    advance(12);
    expect(stage.running).toBe(true);
    expect(stage.loops).toBeGreaterThan(0);
    expect(Math.max(stage.beat ?? 0)).toBeLessThan(8);
  });
});

describe('StageState: ciclo de vida', () => {
  it('dispose para la reproducción y suelta las entradas', async () => {
    const { stage, audio, advance, midi } = setup({ countInBars: 0 });
    stage.load(SONG);
    await stage.start();
    advance(0.3);
    stage.dispose();
    expect(stage.running).toBe(false);
    expect(audio.calls.at(-1)).toEqual({ type: 'stop' });
    midi.noteOn(60, 0.8);
    expect(stage.notes).toEqual([]);
  });

  it('abrir otra canción para la actual y la deja sin transposición ni bucle', async () => {
    const { stage, advance } = setup({ countInBars: 0 });
    stage.load(SONG, 'uno');
    stage.setSemitones(3);
    stage.setLoopMode('section');
    await stage.start();
    advance(0.3);
    stage.load('{tempo: 90}\n| Am | E7 |', 'dos');
    expect(stage.running).toBe(false);
    expect(stage.semitones).toBe(0);
    expect(stage.loopMode).toBe('off');
    expect(stage.tempo).toBe(90);
    expect(stage.songId).toBe('dos');
  });

  it('muestra los errores de lectura del texto', () => {
    const { stage } = setup();
    stage.load('{key: Q}\n| C |');
    expect(stage.issues.map((issue) => issue.line)).toEqual([1]);
    stage.clear();
    expect(stage.hasSong).toBe(false);
  });
});

describe('StageState: dos manos', () => {
  it('reparte cada acorde entre las manos, la izquierda más abajo y sin pisarse', () => {
    const { stage } = setup();
    stage.load(SONG);
    stage.setTwoHands(true);
    const plan = stage.handPlan;
    expect(plan).not.toBeNull();
    const left = plan?.left?.midi ?? [];
    const right = plan?.right?.midi ?? [];
    expect(Math.max(...left)).toBeLessThan(Math.min(...right));
    expect(Math.min(...left)).toBeGreaterThanOrEqual(36);
    expect(stage.handTargets.right).toHaveLength(7);
    stage.setHandOctave('left', 2);
    expect(Math.min(...(stage.handPlan?.left?.midi ?? []))).toBeGreaterThanOrEqual(36);
    stage.setHandOctave('left', 7);
    expect(stage.handOctaves).toEqual({ right: 6, left: 5 });
  });

  it('a una mano no hay reparto y los silencios no tienen plan', () => {
    const { stage } = setup();
    stage.load('| C | N.C. | G |');
    expect(stage.handPlan).toBeNull();
    stage.setTwoHands(true);
    expect(stage.handTargets.right.map((target) => target === null)).toEqual([false, true, false]);
    expect(stage.handTargets.left.map((target) => target === null)).toEqual([false, true, false]);
  });

  it('el veredicto de cada mano sigue las notas que le tocan', async () => {
    const { stage, advance, midi } = setup({ countInBars: 0 });
    stage.load(SONG);
    stage.setTwoHands(true);
    await stage.start();
    advance(0.3);
    expect(stage.handVerdicts?.left.status).toBe('empty');
    const plan = stage.handPlan;
    for (const note of plan?.left?.midi ?? []) midi.noteOn(note, 0.8);
    expect(stage.handVerdicts?.left.status).toBe('ok');
    expect(stage.handVerdicts?.right.status).toBe('empty');
    for (const note of plan?.right?.midi ?? []) midi.noteOn(note, 0.8);
    expect(stage.handVerdicts?.right.status).toBe('ok');
  });

  it('antes de empezar muestra el reparto del primer acorde y anticipa el siguiente', async () => {
    const { stage, advance } = setup({ countInBars: 0 });
    stage.load(SONG);
    stage.setTwoHands(true);
    expect(stage.handPlan?.right?.chord.rootPitchClass).toBe(0);
    expect(stage.nextHandPlan).toBeNull();
    await stage.start();
    advance(1.75);
    expect(stage.anticipating).toBe(true);
    expect(stage.nextHandPlan?.right?.chord.rootPitchClass).toBe(9);
  });

  it('con una mano no hay veredicto por mano', async () => {
    const { stage, advance } = setup({ countInBars: 0 });
    stage.load(SONG);
    await stage.start();
    advance(0.3);
    expect(stage.handVerdicts).toBeNull();
    expect(stage.nextHandPlan).toBeNull();
  });
});

describe('StageState: vista previa y acorde pulsado', () => {
  const played = (audio: SilentAudioOut) =>
    audio.calls.filter((call) => call.type === 'playNote').map((call) => call.midi);

  it('la vista previa toca cada acorde en el piano además de la banda, sin salir de la pantalla de guía', async () => {
    const { stage, audio, advance } = setup({ countInBars: 0 });
    stage.load(SONG);
    await stage.startPreview();
    expect(stage.previewing).toBe(true);
    advance(0.3);
    const first = stage.targets[0]!.midi!;
    expect(played(audio)).toEqual(first);
    advance(2);
    expect(stage.currentIndex).toBe(1);
    expect(played(audio)).toHaveLength(first.length + stage.targets[1]!.midi!.length);
    stage.stop();
    expect(stage.previewing).toBe(false);
    expect(audio.calls.at(-1)).toEqual({ type: 'stop' });
  });

  it('empezar sin vista previa no toca el piano', async () => {
    const { stage, audio, advance } = setup({ countInBars: 0 });
    stage.load(SONG);
    await stage.start();
    advance(2.5);
    expect(stage.previewing).toBe(false);
    expect(played(audio)).toEqual([]);
  });

  it('a dos manos la vista previa toca las notas de las dos', async () => {
    const { stage, audio, advance } = setup({ countInBars: 0 });
    stage.load(SONG);
    stage.setTwoHands(true);
    await stage.startPreview();
    advance(0.3);
    const plan = stage.handPlan!;
    expect([...played(audio)].sort((a, b) => a! - b!)).toEqual(
      [...(plan.left?.midi ?? []), ...(plan.right?.midi ?? [])].sort((a, b) => a - b),
    );
    stage.stop();
  });

  it('con todo parado, pulsar un acorde lo hace sonar y lo deja como objetivo del piano', () => {
    const { stage, audio } = setup();
    stage.load(SONG);
    stage.selectChord(3);
    expect(stage.selectedIndex).toBe(3);
    expect(stage.target).toBe(stage.targets[3]);
    expect(audio.calls.at(-1)).toMatchObject({ type: 'playChord', midis: stage.targets[3]!.midi });
    stage.load(SONG);
    expect(stage.selectedIndex).toBeNull();
  });

  it('a dos manos se muestra y suena el acorde de las dos manos', () => {
    const { stage, audio } = setup();
    stage.load(SONG);
    stage.setTwoHands(true);
    stage.selectChord(2);
    const plan = stage.handPlan!;
    expect(plan.right?.chord.rootPitchClass).toBe(5);
    expect(audio.calls.at(-1)).toMatchObject({
      type: 'playChord',
      midis: [...(plan.left?.midi ?? []), ...(plan.right?.midi ?? [])],
    });
  });

  it('con la canción sonando, pulsar un acorde no hace nada', async () => {
    const { stage } = setup();
    stage.load(SONG);
    await stage.start();
    stage.selectChord(2);
    expect(stage.selectedIndex).toBeNull();
    stage.stop();
  });
});

describe('StageState: partes distintas por mano', () => {
  // Compases de 4 pulsos a 120 BPM: medio segundo por pulso.
  const TEXT = `{title: Dos partes}
{key: C}
{tempo: 120}
{time: 4/4}

| C | Am | F | G |

{start_of_right}
| C C C | Am . . E | F | G G |
{end_of_right}

{start_of_left}
| C | Am | F . . G | G |
{end_of_left}
`;

  const played = (audio: SilentAudioOut) =>
    audio.calls.filter((call) => call.type === 'playNote').map((call) => call.midi as number);

  it('cada mano tiene sus acordes con su propio ritmo', () => {
    const { stage } = setup();
    stage.load(TEXT);
    stage.setTwoHands(true);
    expect(stage.handEvents.right.map((event) => event.symbol)).toEqual([
      'C',
      'C',
      'C',
      'Am',
      'E',
      'F',
      'G',
      'G',
    ]);
    expect(stage.handEvents.left.map((event) => event.symbol)).toEqual(['C', 'Am', 'F', 'G', 'G']);
    expect(stage.handTargets.right).toHaveLength(8);
    expect(stage.handTargets.left).toHaveLength(5);
  });

  it('sin partes por mano las dos manos tocan los acordes de la canción', () => {
    const { stage } = setup();
    stage.load(SONG);
    stage.setTwoHands(true);
    expect(stage.handEvents.right).toBe(stage.song.events);
    expect(stage.handEvents.left).toBe(stage.song.events);
  });

  /** Avanza el reloj de pruebas hasta que la canción pasa de un pulso (con fracción). */
  const goTo = (
    stage: StageState,
    advance: (seconds: number, step?: number) => void,
    beat: number,
  ) => {
    for (let guard = 0; guard < 400 && (stage.position() ?? 0) < beat; guard++) advance(0.01, 0.01);
  };

  it('el acorde de cada mano cambia en su momento, también entre dos pulsos', async () => {
    const { stage, advance } = setup({ countInBars: 0 });
    stage.load(TEXT);
    stage.setTwoHands(true);
    await stage.start();
    goTo(stage, advance, 0.2);
    // Derecha: C a 0, C a 2, C a 3, Am a 4, E a 7. Izquierda: C a 0, Am a 4, F a 8, G a 11.
    expect(stage.rightIndex).toBe(0);
    expect(stage.leftIndex).toBe(0);
    goTo(stage, advance, 1.9);
    expect(stage.rightIndex).toBe(0);
    goTo(stage, advance, 2.1);
    expect(stage.rightIndex).toBe(1);
    expect(stage.leftIndex).toBe(0);
    goTo(stage, advance, 3.1);
    expect(stage.rightIndex).toBe(2);
    goTo(stage, advance, 4.1);
    expect(stage.handPlan?.right?.chord.rootPitchClass).toBe(9);
    expect(stage.handPlan?.left?.chord.rootPitchClass).toBe(9);
    goTo(stage, advance, 7.1);
    // La derecha toca E y la izquierda sigue en Am hasta el pulso 8.
    expect(stage.handPlan?.right?.chord.rootPitchClass).toBe(4);
    expect(stage.handPlan?.left?.chord.rootPitchClass).toBe(9);
    goTo(stage, advance, 8.1);
    expect(stage.handPlan?.right?.chord.rootPitchClass).toBe(5);
    expect(stage.handPlan?.left?.chord.rootPitchClass).toBe(5);
    stage.stop();
    expect(stage.rightIndex).toBeNull();
    expect(stage.leftIndex).toBeNull();
  });

  it('el veredicto de cada mano se compara con su propio acorde', async () => {
    const { stage, advance, midi } = setup({ countInBars: 0 });
    stage.load(TEXT);
    stage.setTwoHands(true);
    await stage.start();
    goTo(stage, advance, 4.2);
    // Compás 2: Am en las dos manos.
    const plan = stage.handPlan!;
    for (const note of plan.left?.midi ?? []) midi.noteOn(note, 0.8);
    expect(stage.handVerdicts?.left.status).toBe('ok');
    expect(stage.handVerdicts?.right.status).toBe('empty');
    for (const note of plan.right?.midi ?? []) midi.noteOn(note, 0.8);
    expect(stage.handVerdicts?.right.status).toBe('ok');
    goTo(stage, advance, 7.2);
    // La derecha cambia a E: las notas de Am dejan de valer en esa mano; la izquierda sigue en Am.
    expect(stage.handVerdicts?.right.status).not.toBe('ok');
    expect(stage.handVerdicts?.left.status).toBe('ok');
    stage.stop();
  });

  it('un pulso antes anticipa solo la mano que está a punto de cambiar', async () => {
    const { stage, advance } = setup({ countInBars: 0 });
    stage.load(TEXT);
    stage.setTwoHands(true);
    await stage.start();
    goTo(stage, advance, 1.05);
    // A un pulso del segundo C de la derecha (en el 2); la izquierda no cambia hasta el 4.
    expect(stage.nextHandPlan?.right).not.toBeNull();
    expect(stage.nextHandPlan?.left).toBeNull();
    stage.stop();
  });

  it('en la vista previa cada mano toca su acorde al llegar su golpe', async () => {
    const { stage, audio, advance } = setup({ countInBars: 0 });
    stage.load(TEXT);
    stage.setTwoHands(true);
    await stage.startPreview();
    goTo(stage, advance, 0.1);
    const first = played(audio).length;
    // Primer golpe: C de la derecha y C de la izquierda.
    expect(first).toBe(
      (stage.handTargets.right[0]?.midi?.length ?? 0) +
        (stage.handTargets.left[0]?.midi?.length ?? 0),
    );
    goTo(stage, advance, 1.5);
    // Hasta el pulso 2 no hay golpe nuevo.
    expect(played(audio).length).toBe(first);
    goTo(stage, advance, 2.1);
    // A los 2 pulsos solo toca la derecha.
    expect(played(audio).length).toBe(first + (stage.handTargets.right[1]?.midi?.length ?? 0));
    stage.stop();
  });

  it('transponer cambia también los acordes de las manos', () => {
    const { stage } = setup();
    stage.load(TEXT);
    stage.semitones = 2;
    stage.setTwoHands(true);
    expect(stage.handEvents.right.map((event) => event.symbol).slice(0, 3)).toEqual([
      'D',
      'D',
      'D',
    ]);
    expect(stage.handEvents.left[0]?.symbol).toBe('D');
  });

  it('con una mano callada (N.C.) esa mano no tiene nada que tocar', async () => {
    const { stage, advance } = setup({ countInBars: 0 });
    stage.load('| C | G |\n{start_of_left}\n| N.C. | G |\n{end_of_left}');
    stage.setTwoHands(true);
    await stage.start();
    advance(0.3);
    expect(stage.handPlan?.left).toBeNull();
    expect(stage.handPlan?.right?.chord.rootPitchClass).toBe(0);
    expect(stage.handVerdicts?.left.status).toBe('empty');
    stage.stop();
  });

  it('las octavas altas se respetan: derecha en la sexta e izquierda en la quinta no se pisan', () => {
    const { stage } = setup();
    stage.load(TEXT);
    stage.setTwoHands(true);
    stage.setHandOctave('right', 6);
    stage.setHandOctave('left', 5);
    expect(stage.handOctaves).toEqual({ right: 6, left: 5 });
    for (const right of stage.handTargets.right) {
      expect(Math.min(...(right?.midi ?? []))).toBeGreaterThanOrEqual(84);
      expect(Math.max(...(right?.midi ?? []))).toBeLessThanOrEqual(96);
    }
    const leftTop = Math.max(...stage.handTargets.left.flatMap((target) => target?.midi ?? []));
    const rightBottom = Math.min(
      ...stage.handTargets.right.flatMap((target) => target?.midi ?? []),
    );
    expect(leftTop).toBeLessThan(rightBottom);
    expect(
      Math.min(...stage.handTargets.left.flatMap((target) => target?.midi ?? [])),
    ).toBeGreaterThanOrEqual(68);
  });
});

describe('StageState: acorde pulsado y notas que suenan', () => {
  it('parado, el acorde pulsado se compara con lo que suena, también en otra octava', () => {
    const { stage, midi } = setup();
    stage.load(SONG);
    expect(stage.verdict).toBeNull();
    stage.selectChord(0);
    expect(stage.verdict?.status).toBe('empty');
    const target = stage.targets[0]!.midi!;
    // El Do del acorde una octava más arriba vale, aunque no sea la tecla de la guía.
    midi.noteOn(target[0]! + 12, 0.8);
    expect(stage.verdict?.status).toBe('partial');
    expect(stage.verdict?.correct).toEqual([target[0]! + 12]);
    midi.noteOff(target[0]! + 12);
    expect(stage.verdict?.status).toBe('empty');
  });

  it('sin acorde pulsado ni canción sonando no hay veredicto', () => {
    const { stage, midi } = setup();
    stage.load(SONG);
    midi.noteOn(60, 0.8);
    expect(stage.verdict).toBeNull();
    expect(stage.handVerdicts).toBeNull();
  });

  it('a dos manos, parado, cada mano se compara con el acorde pulsado', () => {
    const { stage, midi } = setup();
    stage.load(SONG);
    stage.setTwoHands(true);
    stage.selectChord(0);
    const plan = stage.handPlan!;
    for (const note of plan.left?.midi ?? []) midi.noteOn(note, 0.8);
    expect(stage.handVerdicts?.left.status).toBe('ok');
    expect(stage.handVerdicts?.right.status).toBe('empty');
  });
});
