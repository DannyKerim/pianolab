import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_VALIDATION, type ValidationOptions } from '../../src/core/practice';
import { SilentAudioOut } from '../../src/engines/audio-out';
import { InputHub, NoteInputSource, SimulatedInput } from '../../src/engines/input';
import {
  AUTO_NEXT_MS,
  COUNT_IN_BEATS,
  MAX_HITS,
  MAX_REPEATS,
  PlayState,
} from '../../src/state/play.svelte';

/** Notas de un acorde en la octava de Do4, con su raíz en el sitio que le toca. */
function midisOf(chord: { rootPitchClass: number; notes: readonly { semitones: number }[] }) {
  return chord.notes.map((note) => 60 + chord.rootPitchClass + note.semitones);
}

function setup(
  options: Partial<ValidationOptions> = {},
  midiSound = false,
  onanswer?: (chord: unknown, correct: boolean) => void,
) {
  const midi = new SimulatedInput('midi');
  const touch = new NoteInputSource('touch');
  const hub = new InputHub([midi, touch]);
  const audio = new SilentAudioOut();
  const config = { ...DEFAULT_VALIDATION, ...options };
  const play = new PlayState({
    hub,
    audio,
    options: () => config,
    rng: () => 0,
    midi: { source: midi, sound: () => midiSound },
    ...(onanswer ? { onanswer } : {}),
  });
  const press = (notes: readonly number[]) =>
    notes.forEach((midiNote) => midi.noteOn(midiNote, 0.8));
  const release = (notes: readonly number[]) => notes.forEach((midiNote) => midi.noteOff(midiNote));
  return { play, midi, touch, audio, press, release, config };
}

describe('PlayState: acorde suelto', () => {
  it('pide un acorde del ejercicio y empieza sin notas', () => {
    const { play } = setup();
    expect(play.kind).toBe('chord');
    expect(play.target?.chord).toBeDefined();
    expect(play.verdict?.status).toBe('empty');
    expect(play.presented).toBe(1);
  });

  it('el veredicto sigue las notas que llegan por cualquier entrada', () => {
    const { play, midi, touch } = setup();
    const notes = midisOf(play.chord);
    midi.noteOn(notes[0] as number);
    expect(play.verdict?.status).toBe('partial');
    touch.noteOn(notes[1] as number);
    midi.noteOn(notes[2] as number);
    expect(play.verdict?.status).toBe('ok');
    expect(play.solved).toBe(1);
  });

  it('un acierto cuenta una sola vez aunque se repitan los fotogramas', () => {
    const { play, press, release } = setup();
    const notes = midisOf(play.chord);
    press(notes);
    release(notes);
    press(notes);
    expect(play.solved).toBe(1);
  });

  it('nextChord elige otro acorde y vuelve a contar', () => {
    const { play, press } = setup();
    const before = play.chord;
    press(midisOf(before));
    play.nextChord();
    expect(play.chord).not.toBe(before);
    expect(play.presented).toBe(2);
    const after = play.chord;
    press(midisOf(after).map((note) => note + 12));
    expect(play.solved).toBeGreaterThanOrEqual(1);
  });

  it('cambiar de ejercicio reinicia el marcador', () => {
    const { play } = setup();
    play.setPool('triads-all');
    expect(play.poolId).toBe('triads-all');
    expect(play.solved).toBe(0);
    expect(play.presented).toBe(1);
  });

  it('con la inversión exigida valida el bajo', () => {
    const { play, press, release } = setup({ inversion: 'exact' });
    // rng = 0: siempre la fundamental.
    expect(play.inversion).toBe(0);
    const [root, third, fifth] = midisOf(play.chord) as [number, number, number];
    press([third, fifth, root + 12]);
    expect(play.verdict?.bass).toBe('wrong');
    expect(play.verdict?.status).toBe('partial');
    release([third, fifth, root + 12]);
    press([root, third, fifth]);
    expect(play.verdict?.status).toBe('ok');
  });

  it('con la inversión exigida y otro azar pide una inversión distinta de la fundamental', () => {
    const midi = new SimulatedInput('midi');
    const play = new PlayState({
      hub: new InputHub([midi]),
      audio: new SilentAudioOut(),
      options: () => ({ ...DEFAULT_VALIDATION, inversion: 'exact' }),
      rng: () => 0.99,
    });
    expect(play.inversion).toBeGreaterThan(0);
    const target = play.target;
    expect(target?.inversion).toBe(play.inversion);
  });

  describe('acierto y avance', () => {
    afterEach(() => vi.useRealTimers());

    it('al soltar las teclas tras acertar, el acorde sigue correcto', () => {
      const { play, press, release } = setup();
      const notes = midisOf(play.chord);
      press(notes);
      expect(play.verdict?.status).toBe('ok');
      release(notes);
      expect(play.notes).toEqual([]);
      expect(play.verdict?.status).toBe('ok');
      expect(play.verdict?.correct.length).toBe(3);
    });

    it('si se vuelve a tocar algo, el veredicto vuelve a ser el de las notas actuales y al soltar regresa al acierto', () => {
      const { play, press, release } = setup();
      const notes = midisOf(play.chord);
      press(notes);
      release(notes);
      press([notes[0] as number]);
      expect(play.verdict?.status).toBe('partial');
      release([notes[0] as number]);
      expect(play.verdict?.status).toBe('ok');
    });

    it('sin acertar, soltar las teclas vuelve a esperar', () => {
      const { play, press, release } = setup();
      const notes = midisOf(play.chord);
      press([notes[0] as number]);
      release([notes[0] as number]);
      expect(play.verdict?.status).toBe('empty');
    });

    it('con el avance automático apagado el acorde no cambia solo', () => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
      const { play, press } = setup();
      const before = play.chord;
      press(midisOf(before));
      vi.advanceTimersByTime(AUTO_NEXT_MS * 5);
      expect(play.chord).toBe(before);
    });

    it('con el avance automático pide otro acorde tras una pequeña espera', () => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
      const { play, press, release } = setup();
      play.setAutoNext(true);
      const before = play.chord;
      const notes = midisOf(before);
      press(notes);
      release(notes);
      vi.advanceTimersByTime(AUTO_NEXT_MS - 1);
      expect(play.chord).toBe(before);
      expect(play.verdict?.status).toBe('ok');
      vi.advanceTimersByTime(1);
      expect(play.chord).not.toBe(before);
      expect(play.presented).toBe(2);
      expect(play.verdict?.status).toBe('empty');
    });

    it('pulsar Siguiente acorde antes de la espera cancela el avance programado', () => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
      const { play, press } = setup();
      play.setAutoNext(true);
      press(midisOf(play.chord));
      play.nextChord();
      const current = play.chord;
      vi.advanceTimersByTime(AUTO_NEXT_MS * 2);
      expect(play.chord).toBe(current);
      expect(play.presented).toBe(2);
    });

    it('activar el avance después de acertar lo programa y desactivarlo lo cancela', () => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
      const { play, press } = setup();
      const before = play.chord;
      press(midisOf(before));
      play.setAutoNext(true);
      play.setAutoNext(false);
      vi.advanceTimersByTime(AUTO_NEXT_MS * 2);
      expect(play.chord).toBe(before);
      play.setAutoNext(true);
      vi.advanceTimersByTime(AUTO_NEXT_MS);
      expect(play.chord).not.toBe(before);
    });
  });

  it('hear toca el acorde pedido', () => {
    const { play, audio } = setup();
    play.hear();
    expect(audio.calls.at(-1)).toMatchObject({ type: 'playChord' });
  });

  it('el veredicto se calcula en menos de 30 ms desde la nota', () => {
    const { play, midi } = setup();
    const notes = play.chord.notes.map((note) => 60 + note.semitones);
    let worst = 0;
    for (let round = 0; round < 50; round++) {
      for (const note of notes) {
        midi.noteOn(note, 0.8);
        expect(play.verdict).not.toBeNull();
        worst = Math.max(worst, play.latencyMs ?? 0);
        midi.noteOff(note);
      }
    }
    expect(worst).toBeLessThan(30);
  });

  it('las notas MIDI solo suenan si el usuario lo activa', () => {
    const quiet = setup({}, false);
    quiet.midi.noteOn(60, 0.9);
    expect(quiet.audio.calls.filter((call) => call.type === 'noteOn')).toHaveLength(0);
    const loud = setup({}, true);
    loud.midi.noteOn(60, 0.9);
    loud.midi.noteOff(60);
    expect(
      loud.audio.calls.filter((call) => call.type === 'noteOn' || call.type === 'noteOff'),
    ).toEqual([
      { type: 'noteOn', midi: 60 },
      { type: 'noteOff', midi: 60 },
    ]);
  });
});

describe('PlayState: progresión con metrónomo', () => {
  beforeEach(() => vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] }));
  afterEach(() => vi.useRealTimers());

  const BEAT = 500;

  function ready() {
    const context = setup();
    context.play.setKind('progression');
    context.play.selectProgression('pop');
    context.play.setTempo(120);
    return context;
  }

  /** Notas de cualquier inversión de un acorde, tal como pide el objetivo. */
  const notesOf = (play: PlayState) => play.targetNotes;

  it('antes de empezar no hay objetivo ni veredicto', () => {
    const { play } = ready();
    expect(play.phase).toBe('idle');
    expect(play.target).toBeNull();
    expect(play.verdict).toBeNull();
  });

  it('empieza con un compás de metrónomo con acento en el primer pulso', () => {
    const { play, audio } = ready();
    play.start();
    expect(play.phase).toBe('countin');
    expect(play.countBeat).toBe(1);
    expect(audio.calls.filter((call) => call.type === 'click')).toEqual([
      { type: 'click', accent: true },
    ]);
    vi.advanceTimersByTime(BEAT * (COUNT_IN_BEATS - 1));
    expect(play.countBeat).toBe(4);
    expect(audio.calls.filter((call) => call.type === 'click').map((call) => call.accent)).toEqual([
      true,
      false,
      false,
      false,
    ]);
    vi.advanceTimersByTime(BEAT);
    expect(play.phase).toBe('running');
    expect(play.stepIndex).toBe(0);
    expect(play.target?.chord.rootPitchClass).toBe(0);
  });

  describe('vista previa y acorde pulsado', () => {
    const notesPlayed = (audio: { calls: { type: string; midi?: number }[] }) =>
      audio.calls.filter((call) => call.type === 'playNote').map((call) => call.midi);

    it('la vista previa toca los acordes y la cuenta, sin puntuar ni dar la pasada por terminada', () => {
      const { play, audio } = ready();
      play.startDemo();
      expect(play.demo).toBe(true);
      expect(play.running).toBe(true);
      expect(play.results).toEqual([]);
      vi.advanceTimersByTime(BEAT * COUNT_IN_BEATS);
      expect(play.phase).toBe('running');
      const first = notesOf(play);
      expect(notesPlayed(audio)).toEqual(first);
      vi.advanceTimersByTime(BEAT * 4);
      expect(notesPlayed(audio)).toHaveLength(first.length * 2);
      vi.advanceTimersByTime(BEAT * 12);
      expect(play.phase).toBe('idle');
      expect(play.demo).toBe(false);
      expect(play.results).toEqual([]);
      expect(play.summary).toBeNull();
      expect(audio.calls.filter((call) => call.type === 'click').length).toBe(20);
    });

    it('a dos manos toca los golpes de cada mano repartidos por el compás', () => {
      const { play, audio } = ready();
      play.setTwoHands(true);
      play.setRightHits(3);
      play.setLeftHits(1);
      play.startDemo();
      vi.advanceTimersByTime(BEAT * COUNT_IN_BEATS);
      const hands = play.plan.hands![0]!;
      const right = hands.right.midi ?? [];
      const left = hands.left.midi ?? [];
      expect(notesPlayed(audio).length).toBe(right.length + left.length);
      vi.advanceTimersByTime((BEAT * 4 * 2) / 3 + 10);
      expect(notesPlayed(audio).length).toBe(right.length * 3 + left.length);
    });

    it('detener la vista previa corta el sonido y los golpes pendientes', () => {
      const { play, audio } = ready();
      play.setTwoHands(true);
      play.startDemo();
      vi.advanceTimersByTime(BEAT * COUNT_IN_BEATS);
      const before = notesPlayed(audio).length;
      play.stop();
      expect(play.phase).toBe('idle');
      expect(audio.calls.at(-1)).toEqual({ type: 'stop' });
      vi.advanceTimersByTime(BEAT * 8);
      expect(notesPlayed(audio).length).toBe(before);
    });

    it('con todo parado, pulsar un acorde lo hace sonar y lo deja como objetivo del piano', () => {
      const { play, audio } = ready();
      play.selectStep(1);
      expect(play.selectedStep).toBe(1);
      expect(play.target?.chord.rootPitchClass).toBe(7);
      expect(play.targetNotes).toEqual(play.plan.targets[1]!.midi);
      expect(audio.calls.at(-1)).toMatchObject({ type: 'playChord', midis: play.targetNotes });
      play.setTonic(2);
      expect(play.selectedStep).toBeNull();
      expect(play.target).toBeNull();
    });

    it('a dos manos suena y se muestra el acorde de las dos', () => {
      const { play, audio } = ready();
      play.setTwoHands(true);
      play.selectStep(0);
      const hands = play.plan.hands![0]!;
      const expected = [...(hands.left.midi ?? []), ...(hands.right.midi ?? [])];
      expect(audio.calls.at(-1)).toMatchObject({ type: 'playChord', midis: expected });
      expect(play.handPlan).toEqual(hands);
    });

    it('con la pasada en marcha, pulsar un acorde no hace nada', () => {
      const { play, audio } = ready();
      play.start();
      const calls = audio.calls.length;
      play.selectStep(2);
      expect(play.selectedStep).toBeNull();
      expect(audio.calls).toHaveLength(calls);
    });
  });

  describe('inversiones', () => {
    it('por defecto las voces se conducen con inversiones y apagadas todo va en estado fundamental', () => {
      const { play } = ready();
      expect(play.useInversions).toBe(true);
      expect(play.plan.targets.some((target) => (target.inversion ?? 0) > 0)).toBe(true);
      play.setUseInversions(false);
      expect(play.useInversions).toBe(false);
      expect(play.plan.targets.map((target) => target.inversion)).toEqual([0, 0, 0, 0]);
      // En estado fundamental la nota más grave es siempre la raíz del acorde.
      for (const target of play.plan.targets) {
        expect(Math.min(...(target.midi ?? [])) % 12).toBe(target.chord.rootPitchClass);
      }
    });

    it('a dos manos las dos manos tocan en estado fundamental, cada una en su octava', () => {
      const { play } = ready();
      play.setTwoHands(true);
      play.setUseInversions(false);
      for (const hands of play.plan.hands!) {
        expect(hands.right.inversion).toBe(0);
        expect(hands.left.inversion).toBe(0);
        expect(Math.min(...(hands.right.midi ?? [])) % 12).toBe(hands.right.chord.rootPitchClass);
        expect(Math.max(...(hands.left.midi ?? []))).toBeLessThan(
          Math.min(...(hands.right.midi ?? [])),
        );
      }
    });

    it('no cambia con la pasada en marcha y reinicia lo elegido al cambiarlo', () => {
      const { play } = ready();
      play.selectStep(1);
      play.setUseInversions(false);
      expect(play.selectedStep).toBeNull();
      play.start();
      play.setUseInversions(true);
      expect(play.useInversions).toBe(false);
      play.stop();
    });
  });

  describe('compás', () => {
    it('por defecto es 4/4 y solo acepta 2, 3 o 4 pulsos', () => {
      const { play } = ready();
      expect(play.beatsPerBar).toBe(4);
      play.setBeatsPerBar(5);
      expect(play.beatsPerBar).toBe(4);
      play.setBeatsPerBar(3);
      expect(play.beatsPerBar).toBe(3);
      expect(play.plan.chords.map((chord) => chord.beats)).toEqual([3, 3, 3, 3]);
      expect(play.passBeats).toBe(12);
      expect(play.chordBeats).toBe(3);
    });

    it('en 3/4 la cuenta previa son tres pulsos, el acento cae cada tres y cada acorde dura un compás', () => {
      const { play, audio } = ready();
      play.setBeatsPerBar(3);
      play.start();
      vi.advanceTimersByTime(BEAT * 2);
      expect(play.countBeat).toBe(3);
      vi.advanceTimersByTime(BEAT);
      expect(play.phase).toBe('running');
      expect(play.stepIndex).toBe(0);
      vi.advanceTimersByTime(BEAT * 3);
      expect(play.stepIndex).toBe(1);
      expect(play.chordBeats).toBe(3);
      expect(play.chordSeconds).toBeCloseTo(1.5);
      const accents = audio.calls
        .filter((call) => call.type === 'click')
        .map((call) => call.accent);
      expect(accents.slice(0, 7)).toEqual([true, false, false, true, false, false, true]);
      vi.advanceTimersByTime(BEAT * 9);
      expect(play.phase).toBe('done');
    });

    it('no cambia con la pasada en marcha', () => {
      const { play } = ready();
      play.start();
      play.setBeatsPerBar(2);
      expect(play.beatsPerBar).toBe(4);
    });
  });

  it('puntúa cada acorde de la pasada con su desviación y termina en done', () => {
    const { play, press, release } = ready();
    play.start();
    vi.advanceTimersByTime(BEAT * COUNT_IN_BEATS);
    // Compás 1 (Do): bien a los 100 ms.
    vi.advanceTimersByTime(100);
    const first = notesOf(play);
    press(first);
    vi.advanceTimersByTime(BEAT * 4 - 100);
    release(first);
    // Compás 2 (Sol): una nota sola.
    expect(play.stepIndex).toBe(1);
    vi.advanceTimersByTime(50);
    press(notesOf(play).slice(0, 1));
    vi.advanceTimersByTime(BEAT * 4 - 50);
    release(notesOf(play).slice(0, 1));
    // Compás 3 (Lam): el acorde equivocado.
    expect(play.stepIndex).toBe(2);
    press([61, 66, 70]);
    vi.advanceTimersByTime(BEAT * 4);
    release([61, 66, 70]);
    // Compás 4 (Fa): sin tocar.
    expect(play.stepIndex).toBe(3);
    vi.advanceTimersByTime(BEAT * 4);

    expect(play.phase).toBe('done');
    expect(play.stepIndex).toBeNull();
    expect(play.results.map((result) => result?.status)).toEqual([
      'ok',
      'partial',
      'error',
      'empty',
    ]);
    expect(play.results[0]?.deviationMs).toBe(100);
    expect(play.okCount).toBe(1);
  });

  it('un acorde adelantado un poco se acepta con desviación negativa', () => {
    const { play, press } = ready();
    play.start();
    vi.advanceTimersByTime(BEAT * COUNT_IN_BEATS);
    vi.advanceTimersByTime(BEAT * 4 - 80);
    // 80 ms antes del compás 2: se pulsa el acorde de Sol.
    const second = play.plan.targets[1]?.midi ?? [];
    press(second);
    vi.advanceTimersByTime(80);
    expect(play.stepIndex).toBe(1);
    vi.advanceTimersByTime(BEAT * 4 * 3);
    expect(play.results[1]).toEqual({ status: 'ok', deviationMs: -80 });
  });

  it('sostener el acorde pedido del compás anterior vale para el siguiente', () => {
    const { play, press } = setup();
    play.setKind('progression');
    play.selectProgression('blues-12');
    play.setTempo(120);
    play.start();
    vi.advanceTimersByTime(BEAT * COUNT_IN_BEATS);
    press(notesOf(play));
    vi.advanceTimersByTime(BEAT * 4);
    expect(play.results[0]?.status).toBe('ok');
    expect(play.stepIndex).toBe(1);
    vi.advanceTimersByTime(BEAT * 4);
    expect(play.results[1]).toEqual({ status: 'ok', deviationMs: 0 });
  });

  it('sostener un acorde que no es el pedido no cuenta como intento', () => {
    const { play, press } = ready();
    play.start();
    vi.advanceTimersByTime(BEAT * COUNT_IN_BEATS);
    press(notesOf(play));
    vi.advanceTimersByTime(BEAT * 8);
    expect(play.results[0]?.status).toBe('ok');
    expect(play.results[1]?.status).not.toBe('ok');
  });

  it('stop corta la pasada sin darla por terminada', () => {
    const { play } = ready();
    play.start();
    vi.advanceTimersByTime(BEAT * 5);
    play.stop();
    expect(play.phase).toBe('idle');
    expect(play.running).toBe(false);
    vi.advanceTimersByTime(BEAT * 20);
    expect(play.phase).toBe('idle');
  });

  it('cambiar de progresión o de tonalidad detiene la pasada y borra los resultados', () => {
    const { play } = ready();
    play.start();
    vi.advanceTimersByTime(BEAT);
    play.setTonic(7);
    expect(play.phase).toBe('idle');
    expect(play.results).toEqual([]);
    expect(play.plan.targets[0]?.chord.rootPitchClass).toBe(7);
    play.selectProgression('andaluza');
    expect(play.tonic).toBe(9);
    expect(play.tempo).toBeGreaterThan(0);
  });

  it('el tempo se puede cambiar durante la pasada', () => {
    const { play } = ready();
    play.start();
    play.setTempo(60);
    expect(play.tempo).toBe(60);
  });

  describe('repeticiones, compás y KPI', () => {
    it('por defecto es una sola vuelta y el número se acota', () => {
      const { play } = ready();
      expect(play.repeats).toBe(1);
      play.setRepeats(0);
      expect(play.repeats).toBe(1);
      play.setRepeats(3.4);
      expect(play.repeats).toBe(3);
      play.setRepeats(999);
      expect(play.repeats).toBe(MAX_REPEATS);
      play.setRepeats(Number.NaN);
      expect(play.repeats).toBe(1);
    });

    it('no cambia el número de vueltas mientras suena', () => {
      const { play } = ready();
      play.start();
      play.setRepeats(4);
      expect(play.repeats).toBe(1);
    });

    it('toca la progresión las vueltas pedidas y puntúa cada acorde de cada vuelta', () => {
      const { play, press, release } = ready();
      play.setRepeats(2);
      expect(play.passBeats).toBe(32);
      play.start();
      expect(play.results).toHaveLength(8);
      vi.advanceTimersByTime(BEAT * COUNT_IN_BEATS);
      const seen: [number, number][] = [];
      for (let bar = 0; bar < 8; bar++) {
        seen.push([play.repetition, play.stepIndex as number]);
        // Se acierta solo la segunda vuelta.
        const notes = bar >= 4 ? notesOf(play) : [];
        press(notes);
        vi.advanceTimersByTime(BEAT * 4);
        release(notes);
      }
      expect(seen).toEqual([
        [0, 0],
        [0, 1],
        [0, 2],
        [0, 3],
        [1, 0],
        [1, 1],
        [1, 2],
        [1, 3],
      ]);
      expect(play.phase).toBe('done');
      expect(play.outcomeAt(0, 2)?.status).toBe('empty');
      expect(play.outcomeAt(1, 2)?.status).toBe('ok');
      const summary = play.summary;
      expect(summary?.total).toBe(8);
      expect(summary?.ok).toBe(4);
      expect(summary?.perRepetition.map((item) => item.accuracy)).toEqual([0, 1]);
      expect(summary?.longestStreak).toBe(4);
      expect(summary?.toReview.map((item) => item.failures)).toEqual([1, 1, 1, 1]);
    });

    it('el KPI solo existe al terminar', () => {
      const { play } = ready();
      expect(play.summary).toBeNull();
      play.start();
      vi.advanceTimersByTime(BEAT * 6);
      expect(play.summary).toBeNull();
      play.stop();
      expect(play.summary).toBeNull();
    });

    it('el pulso avanza con el metrónomo, también durante la entrada', () => {
      const { play } = ready();
      expect(play.beatIndex).toBeNull();
      play.start();
      expect(play.beatIndex).toBe(0);
      vi.advanceTimersByTime(BEAT * 5);
      expect(play.beatIndex).toBe(5);
      vi.advanceTimersByTime(BEAT * 4 * 4);
      expect(play.phase).toBe('done');
      expect(play.beatIndex).toBeNull();
    });
  });

  describe('ejercicio a dos manos', () => {
    function twoHands(
      right = 3,
      left = 2,
      octaves: { right: number; left: number } = { right: 4, left: 3 },
    ) {
      const context = ready();
      context.play.setTwoHands(true);
      context.play.setRightHits(right);
      context.play.setLeftHits(left);
      context.play.setHandOctave('right', octaves.right);
      context.play.setHandOctave('left', octaves.left);
      return context;
    }

    /** Toca un golpe de una mano: pulsa, mantiene un instante y suelta. */
    function strike(context: ReturnType<typeof ready>, hand: 'left' | 'right', hold = 5) {
      const plan = context.play.handPlan!;
      const notes = (hand === 'right' ? plan.right : plan.left).midi ?? [];
      context.press(notes);
      vi.advanceTimersByTime(hold);
      context.release(notes);
    }

    /** Toca un compás de 2000 ms: cada golpe en su instante, y avanza hasta el siguiente compás. */
    function playBar(
      context: ReturnType<typeof ready>,
      schedule: { at: number; hand: 'left' | 'right' }[],
    ) {
      let elapsed = 0;
      for (const { at, hand } of [...schedule].sort((a, b) => a.at - b.at)) {
        vi.advanceTimersByTime(at - elapsed);
        elapsed = at;
        strike(context, hand);
        elapsed += 5;
      }
      vi.advanceTimersByTime(2000 - elapsed);
    }

    it('por defecto es a una mano y ofrece 3 golpes contra 1 al activarlo', () => {
      const { play } = ready();
      expect(play.twoHands).toBe(false);
      expect(play.plan.hands).toBeNull();
      expect(play.handVerdicts).toBeNull();
      play.setTwoHands(true);
      expect([play.rightHits, play.leftHits]).toEqual([3, 1]);
      expect(play.handOctaves).toEqual({ right: 4, left: 3 });
      expect(play.plan.hands).toHaveLength(4);
    });

    it('los golpes y las octavas se acotan y no cambian mientras suena', () => {
      const { play } = twoHands();
      play.setRightHits(0);
      expect(play.rightHits).toBe(1);
      play.setRightHits(99);
      expect(play.rightHits).toBe(MAX_HITS);
      play.setLeftHits(2.6);
      expect(play.leftHits).toBe(3);
      play.setHandOctave('left', 9);
      expect(play.handOctaves).toEqual({ right: 6, left: 5 });
      play.setHandOctave('left', 0);
      expect(play.handOctaves).toEqual({ right: 6, left: 2 });
      play.setHandOctave('right', 2);
      expect(play.handOctaves).toEqual({ right: 3, left: 2 });
      play.start();
      play.setRightHits(2);
      play.setTwoHands(false);
      expect(play.rightHits).toBe(MAX_HITS);
      expect(play.twoHands).toBe(true);
    });

    describe('cambio de manos durante la pasada', () => {
      it('se anota sin aplicarse y el interruptor refleja lo pedido', () => {
        const { play } = ready();
        play.start();
        vi.advanceTimersByTime(BEAT);
        play.setTwoHands(true);
        expect(play.twoHands).toBe(false);
        expect(play.pendingTwoHands).toBe(true);
        expect(play.wantsTwoHands).toBe(true);
        expect(play.plan.hands).toBeNull();
      });

      it('al detener pasa a dos manos y parte de cero', () => {
        const { play } = ready();
        play.start();
        vi.advanceTimersByTime(BEAT * 5);
        play.setTwoHands(true);
        play.stop();
        expect(play.twoHands).toBe(true);
        expect(play.pendingTwoHands).toBeNull();
        expect(play.results).toEqual([]);
        expect(play.plan.hands).toHaveLength(4);
        expect(play.phase).toBe('idle');
      });

      it('al acabar la pasada se aplica y se conserva el resumen de la pasada tocada', () => {
        const { play } = ready();
        play.start();
        play.setTwoHands(true);
        vi.advanceTimersByTime(BEAT * (COUNT_IN_BEATS + 16) + 100);
        expect(play.phase).toBe('done');
        expect(play.twoHands).toBe(true);
        expect(play.pendingTwoHands).toBeNull();
        expect(play.ranTwoHands).toBe(false);
        expect(play.results).toHaveLength(4);
      });

      it('pedir y deshacer durante la pasada no cambia nada', () => {
        const { play } = ready();
        play.start();
        play.setTwoHands(true);
        play.setTwoHands(false);
        expect(play.pendingTwoHands).toBeNull();
        expect(play.wantsTwoHands).toBe(false);
        play.stop();
        expect(play.twoHands).toBe(false);
      });

      it('también vale para pasar de dos manos a una', () => {
        const { play } = ready();
        play.setTwoHands(true);
        play.start();
        expect(play.ranTwoHands).toBe(true);
        play.setTwoHands(false);
        expect(play.twoHands).toBe(true);
        play.stop();
        expect(play.twoHands).toBe(false);
        expect(play.plan.hands).toBeNull();
      });
    });

    it('cada mano toca el mismo acorde en su octava, la izquierda por debajo de la derecha', () => {
      const { play } = twoHands(3, 1, { right: 5, left: 2 });
      const first = play.plan.hands![0]!;
      expect((first.left.midi ?? []).map((note) => note % 12)).toEqual(
        (first.right.midi ?? []).map((note) => note % 12),
      );
      expect(Math.min(...(first.left.midi ?? []))).toBeGreaterThanOrEqual(36);
      expect(Math.min(...(first.right.midi ?? []))).toBeGreaterThanOrEqual(72);
      expect(Math.max(...(first.left.midi ?? []))).toBeLessThan(
        Math.min(...(first.right.midi ?? [])),
      );
    });

    it('el veredicto en vivo es de cada mano y el teclado se centra entre las dos', () => {
      const context = twoHands();
      context.play.start();
      vi.advanceTimersByTime(BEAT * COUNT_IN_BEATS);
      const plan = context.play.handPlan!;
      expect(context.play.targetNotes).toEqual(
        [...(plan.left.midi ?? []), ...(plan.right.midi ?? [])].sort((a, b) => a - b),
      );
      context.press(plan.left.midi ?? []);
      expect(context.play.handVerdicts?.left.status).toBe('ok');
      expect(context.play.handVerdicts?.right.status).toBe('empty');
    });

    it('puntúa cada golpe de cada mano: tres contra dos con todo a tiempo', () => {
      const context = twoHands(3, 2);
      const { play } = context;
      play.start();
      vi.advanceTimersByTime(BEAT * COUNT_IN_BEATS);
      expect(play.chordSeconds).toBe(2);
      const serial = play.chordSerial;
      playBar(context, [
        { at: 10, hand: 'right' },
        { at: 20, hand: 'left' },
        { at: 690, hand: 'right' },
        { at: 1010, hand: 'left' },
        { at: 1340, hand: 'right' },
      ]);
      expect(play.chordSerial).toBe(serial + 1);
      expect(play.stepIndex).toBe(1);
      const first = play.outcomeAt(0, 0);
      expect(first?.status).toBe('ok');
      expect(first?.hits).toHaveLength(5);
      expect(first?.hits?.every((hit) => hit.status === 'ok')).toBe(true);
      expect(first?.hits?.filter((hit) => hit.hand === 'right')).toHaveLength(3);
      expect(first?.hits?.filter((hit) => hit.hand === 'left')).toHaveLength(2);
    });

    it('un golpe que falta deja el acorde en parcial y el KPI cuenta golpes y manos', () => {
      const context = twoHands(3, 1);
      const { play } = context;
      play.start();
      vi.advanceTimersByTime(BEAT * COUNT_IN_BEATS);
      // Compás 1 completo y compás 2 sin el segundo golpe de la derecha; los otros dos, sin tocar.
      playBar(context, [
        { at: 10, hand: 'right' },
        { at: 15, hand: 'left' },
        { at: 690, hand: 'right' },
        { at: 1340, hand: 'right' },
      ]);
      playBar(context, [
        { at: 10, hand: 'right' },
        { at: 15, hand: 'left' },
        { at: 1340, hand: 'right' },
      ]);
      vi.advanceTimersByTime(4000 + 100);
      expect(play.phase).toBe('done');
      expect(play.outcomeAt(0, 0)?.status).toBe('ok');
      expect(play.outcomeAt(0, 1)?.status).toBe('partial');
      expect(play.outcomeAt(0, 2)?.status).toBe('empty');
      const summary = play.summary!;
      // 4 acordes × (3 + 1) golpes
      expect(summary.total).toBe(16);
      expect(summary.ok).toBe(4 + 3);
      expect(summary.perHand).toEqual([
        { hand: 'right', ok: 5, total: 12, accuracy: 5 / 12 },
        { hand: 'left', ok: 2, total: 4, accuracy: 0.5 },
      ]);
      // Más fallados primero: los dos acordes sin tocar (4 golpes), luego el que perdió un golpe.
      expect(summary.toReview.map((item) => item.index)).toEqual([2, 3, 1]);
    });

    it('a una mano el KPI sigue contando acordes', () => {
      const { play } = ready();
      play.start();
      vi.advanceTimersByTime(BEAT * (COUNT_IN_BEATS + 16) + 50);
      expect(play.summary?.total).toBe(4);
      expect(play.summary?.perHand).toEqual([]);
    });
  });

  it('dispose detiene todo', () => {
    const { play, audio } = ready();
    play.start();
    play.dispose();
    expect(play.phase).toBe('idle');
    expect(audio.calls.at(-1)).toEqual({ type: 'stop' });
  });
});

describe('PlayState: practicar un acorde del Escenario', () => {
  it('pide ese acorde una y otra vez hasta volver a los ejercicios', async () => {
    const { buildChord, chordSymbol } = await import('../../src/core/theory');
    const { play, press, release } = setup();
    play.setKind('progression');
    const am = buildChord(9, 'minor');
    play.practice(am);
    expect(play.kind).toBe('chord');
    expect(chordSymbol(play.chord, 'americana')).toBe('Am');
    press(midisOf(am));
    expect(play.verdict?.status).toBe('ok');
    release(midisOf(am));
    play.nextChord();
    play.nextChord();
    expect(chordSymbol(play.chord, 'americana')).toBe('Am');
    play.clearFocus();
    expect(play.focus).toBeNull();
    play.practice(am);
    play.setPool('basic');
    expect(play.focus).toBeNull();
  });
});

describe('PlayState: respuestas para el dominio', () => {
  it('acertar avisa una vez con true', () => {
    const answers: boolean[] = [];
    const { play, press, release } = setup({}, false, (_chord, ok) => answers.push(ok));
    const notes = midisOf(play.chord);
    press(notes);
    release(notes);
    press(notes);
    expect(answers).toEqual([true]);
  });

  it('pasar al siguiente tras intentarlo sin acertar cuenta como fallo', () => {
    const answers: boolean[] = [];
    const { play, press } = setup({}, false, (_chord, ok) => answers.push(ok));
    press([midisOf(play.chord)[0] as number]);
    play.nextChord();
    expect(answers).toEqual([false]);
  });

  it('pasar al siguiente sin tocar nada no responde', () => {
    const answers: boolean[] = [];
    const { play } = setup({}, false, (_chord, ok) => answers.push(ok));
    play.nextChord();
    play.nextChord();
    expect(answers).toEqual([]);
  });

  it('acertar y pasar al siguiente no añade un fallo', () => {
    const answers: boolean[] = [];
    const { play, press } = setup({}, false, (_chord, ok) => answers.push(ok));
    press(midisOf(play.chord));
    play.nextChord();
    expect(answers).toEqual([true]);
  });
});
