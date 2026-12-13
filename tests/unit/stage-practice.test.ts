import { describe, expect, it } from 'vitest';
import { DEFAULT_VALIDATION } from '../../src/core/practice';
import { SilentAudioOut } from '../../src/engines/audio-out';
import { InputHub, SimulatedInput } from '../../src/engines/input';
import {
  StageState,
  type PracticePrefs,
  type StageDeps,
  type StageSettings,
} from '../../src/state/stage.svelte';

/** Cuatro acordes de un compás a 120 BPM: 2 s por acorde. */
export const FOUR = `{title: Cuatro}
{tempo: 120}
{time: 4/4}
| C | Am | F | G |`;

export function practiceSetup(
  overrides: Partial<StageSettings> = {},
  deps: Partial<StageDeps> = {},
) {
  const audio = new SilentAudioOut();
  audio.time = 50;
  const clock = { now: () => (audio.time as number) * 1000 };
  const midi = new SimulatedInput('midi', clock);
  const hub = new InputHub([midi]);
  const settings: StageSettings = {
    stageBand: true,
    stageMetronome: true,
    bandStyleId: 'pop',
    countInBars: 0,
    trackVolumes: { bass: 80, drums: 80, pad: 80, click: 80 },
    ...overrides,
  };
  const saved: PracticePrefs[] = [];
  const timer: { run: (() => void) | null } = { run: null };
  const stage = new StageState({
    hub,
    audio,
    settings: () => settings,
    options: () => DEFAULT_VALIDATION,
    now: clock.now,
    savePractice: (prefs) => saved.push(prefs),
    timers: {
      setInterval: (callback) => {
        timer.run = callback;
        return 1;
      },
      clearInterval: () => {
        timer.run = null;
      },
    },
    ...deps,
  });
  /** Avanza el reloj del audio hasta el segundo indicado, en pasos de 10 ms. */
  const advanceTo = (seconds: number) => {
    while ((audio.time as number) < seconds - 1e-9) {
      audio.time = Math.min(seconds, (audio.time as number) + 0.01);
      timer.run?.();
    }
  };
  /** Pulsa unas notas en el segundo `at` y las suelta `hold` segundos después. */
  const play = (at: number, notes: readonly number[], hold = 1.7) => {
    advanceTo(at);
    for (const note of notes) midi.noteOn(note, 0.8);
    advanceTo(at + hold);
    for (const note of notes) midi.noteOff(note);
  };
  return { stage, audio, midi, settings, saved, advanceTo, play, timer };
}

/** Primer pulso de la canción sin cuenta previa: 50 s más el margen de arranque. */
const T0 = 50.2;
const BAR = 2;

describe('StageState: sesión en modo fluido', () => {
  it('registra un intento por acorde con su compás, su símbolo y su fuente', async () => {
    const { stage, play, advanceTo } = practiceSetup();
    stage.load(FOUR);
    await stage.start();
    expect(stage.scoring).toBe(true);
    stage.targets.forEach((target, index) => play(T0 + index * BAR + 0.04, target?.midi ?? []));
    advanceTo(T0 + 4 * BAR + 0.5);
    expect(stage.phase).toBe('done');
    expect(stage.scoring).toBe(false);
    expect(stage.attempts.map((attempt) => attempt.status)).toEqual(['ok', 'ok', 'ok', 'ok']);
    expect(stage.attempts.map((attempt) => attempt.symbol)).toEqual(['C', 'Am', 'F', 'G']);
    expect(stage.attempts.map((attempt) => attempt.bar)).toEqual([0, 1, 2, 3]);
    expect(stage.attempts[0]?.source).toBe('midi');
    for (const attempt of stage.attempts) expect(attempt.deviationMs).toBeCloseTo(40, -1);
  });

  it('cierra cada acorde mientras suena la canción y muestra el provisional del actual', async () => {
    const { stage, play, advanceTo } = practiceSetup();
    stage.load(FOUR);
    await stage.start();
    play(T0 + 0.02, stage.targets[0]?.midi ?? []);
    expect(stage.live?.status).toBe('ok');
    expect(stage.attempts).toHaveLength(0);
    // Pasado el alcance de un retraso dentro del compás de Am, el de C ya está cerrado.
    advanceTo(T0 + BAR + 1.1);
    expect(stage.attempts.map((attempt) => attempt.status)).toEqual(['ok']);
    expect(stage.live?.seq).toBe(1);
    expect(stage.live?.status).toBe('empty');
  });

  it('al parar cierra lo pendiente; la vista previa no puntúa', async () => {
    const { stage, play, advanceTo } = practiceSetup();
    stage.load(FOUR);
    await stage.start();
    play(T0 + 0.02, [60, 64]);
    advanceTo(T0 + BAR + 0.1);
    stage.stop();
    expect(stage.attempts.map((attempt) => attempt.status)).toEqual(['partial', 'empty']);
    await stage.startPreview();
    expect(stage.scoring).toBe(false);
    advanceTo(T0 + 20);
    expect(stage.attempts.map((attempt) => attempt.status)).toEqual(['partial', 'empty']);
  });

  it('en bucle registra cada vuelta aunque el bucle tenga un solo acorde', async () => {
    const { stage, play, advanceTo } = practiceSetup();
    stage.load(FOUR);
    stage.setLoopBars(1, 1);
    stage.setLoopMode('bars');
    await stage.start();
    const am = stage.targets[1]?.midi ?? [];
    play(T0 + 0.02, am, 1.5);
    play(T0 + BAR + 0.03, am, 1.5);
    advanceTo(T0 + 2 * BAR + 0.2);
    stage.stop();
    expect(stage.attempts.map((attempt) => [attempt.index, attempt.loop, attempt.status])).toEqual([
      [1, 0, 'ok'],
      [1, 1, 'ok'],
      [1, 2, 'empty'],
    ]);
  });
});

describe('StageState: modos de validación', () => {
  it('el modo se elige parado, se guarda y no cambia a mitad de la sesión', async () => {
    const { stage, saved } = practiceSetup();
    stage.load(FOUR);
    stage.setMode('strict');
    expect(stage.mode).toMatchObject({ preset: 'strict', advance: 'wait', harmony: 'exact' });
    stage.setMode('custom', { advance: 'follow', harmony: 'exact' });
    stage.setWindow(260);
    expect(stage.mode).toEqual({
      preset: 'custom',
      advance: 'follow',
      harmony: 'exact',
      windowMs: 260,
    });
    expect(saved.at(-1)?.mode.windowMs).toBe(260);
    await stage.start();
    stage.setMode('fluid');
    expect(stage.mode.preset).toBe('custom');
  });

  it('el rigor exacto no admite duplicar notas; el flexible sí', () => {
    const { stage, midi } = practiceSetup();
    stage.load(FOUR);
    stage.selectChord(0);
    for (const note of [48, 60, 64, 67]) midi.noteOn(note, 0.8);
    expect(stage.verdict?.status).toBe('ok');
    stage.setMode('strict');
    expect(stage.verdict?.status).toBe('partial');
  });

  it('en fluido la ventana es configurable: fuera de ella el acorde correcto vale como parcial', async () => {
    const run = async (windowMs: number) => {
      const { stage, play, advanceTo } = practiceSetup();
      stage.load(FOUR);
      stage.setWindow(windowMs);
      await stage.start();
      play(T0 + 0.2, stage.targets[0]?.midi ?? []);
      advanceTo(T0 + BAR + 1.2);
      stage.stop();
      return stage.attempts[0];
    };
    expect(await run(300)).toMatchObject({ status: 'ok', timing: 'onTime' });
    expect(await run(100)).toMatchObject({ status: 'partial', timing: 'late', harmonic: 'ok' });
  });

  it('en fluido el tempo no depende de lo que se toca', async () => {
    const { stage, advanceTo } = practiceSetup();
    stage.load(FOUR);
    await stage.start();
    advanceTo(T0 + 3 * BAR + 0.1);
    expect(stage.currentIndex).toBe(3);
    expect(stage.waiting).toBe(false);
  });
});

describe('StageState: modo estricto', () => {
  it('la canción espera en el acorde hasta que se toca bien y después sigue', async () => {
    const { stage, audio, play, advanceTo } = practiceSetup();
    stage.load(FOUR);
    stage.setMode('strict');
    await stage.start();
    play(T0 + 0.3, stage.targets[0]?.midi ?? [], 1.5);
    advanceTo(T0 + BAR + 0.1);
    expect(stage.currentIndex).toBe(1);
    expect(stage.waiting).toBe(true);
    // Nadie toca La menor: pasan dos compases y la canción sigue en él, con la banda sonando.
    advanceTo(T0 + 3 * BAR + 0.1);
    expect(stage.currentIndex).toBe(1);
    expect(stage.beat).toBeGreaterThanOrEqual(4);
    expect(stage.beat).toBeLessThan(8);
    const kicks = audio.scheduled.filter(
      (event) => event.type === 'drum' && event.piece === 'kick',
    );
    expect(kicks.length).toBeGreaterThanOrEqual(4);
    // Los clics siguen a ritmo constante: la espera no deja hueco en el reloj.
    const clicks = audio.scheduled.flatMap((event) => (event.type === 'click' ? [event.at] : []));
    clicks
      .slice(1)
      .forEach((at, index) => expect(at - (clicks[index] as number)).toBeCloseTo(0.5, 9));
    play(T0 + 3 * BAR + 0.4, stage.targets[1]?.midi ?? [], 0.5);
    expect(stage.waiting).toBe(false);
    const hit = stage.attempts.at(-1);
    expect(hit).toMatchObject({ index: 1, status: 'ok', tries: 0 });
    expect(hit?.reactionMs).toBeGreaterThan(4000);
    // Termina el compás repetido y llega Fa.
    advanceTo(T0 + 4 * BAR + 0.1);
    expect(stage.currentIndex).toBe(2);
  });

  it('cuenta los intentos fallidos y deja dar por bueno el acorde', async () => {
    const { stage, play, advanceTo } = practiceSetup();
    stage.load(FOUR);
    stage.setMode('strict');
    await stage.start();
    play(T0 + 0.1, [60, 63, 67], 0.3);
    play(T0 + 0.6, [60, 64], 0.3);
    expect(stage.waiting).toBe(true);
    stage.forcePass();
    expect(stage.waiting).toBe(false);
    expect(stage.attempts[0]).toMatchObject({ status: 'partial', forced: true, tries: 2 });
    advanceTo(T0 + BAR + 0.1);
    expect(stage.currentIndex).toBe(1);
    stage.stop();
    expect(stage.attempts.map((attempt) => attempt.status)).toEqual(['partial', 'empty']);
  });
});

describe('StageState: práctica por manos', () => {
  const SLASH = `{tempo: 120}\n| C/E | G |`;

  it('solo bajo pide y valida el bajo escrito; el teclado guía solo lo muestra a él', () => {
    const { stage, midi, saved } = practiceSetup();
    stage.load(SLASH);
    stage.setPart('bass');
    expect(saved.at(-1)?.part).toBe('bass');
    expect(stage.target?.midi).toHaveLength(1);
    expect((stage.target?.midi?.[0] ?? 0) % 12).toBe(4);
    stage.selectChord(0);
    midi.noteOn(36, 0.8);
    expect(stage.verdict?.status).toBe('error');
    midi.noteOff(36);
    midi.noteOn(40, 0.8);
    expect(stage.verdict?.status).toBe('ok');
  });

  it('solo acorde no exige el bajo escrito', () => {
    const { stage, midi } = practiceSetup();
    stage.load(SLASH);
    stage.setPart('chord');
    stage.selectChord(0);
    for (const note of [60, 64, 67]) midi.noteOn(note, 0.8);
    expect(stage.verdict?.status).toBe('ok');
    stage.setPart('both');
    expect(stage.verdict?.status).toBe('partial');
  });

  it('los intentos de la sesión se juzgan con la parte elegida', async () => {
    const { stage, play, advanceTo } = practiceSetup();
    stage.load(FOUR);
    stage.setPart('bass');
    await stage.start();
    play(T0 + 0.02, [36], 1.5);
    play(T0 + BAR + 0.02, [45], 1.5);
    play(T0 + 2 * BAR + 0.02, [41, 64, 67], 1.5);
    advanceTo(T0 + 3 * BAR + 0.1);
    stage.stop();
    expect(stage.attempts.map((attempt) => attempt.status)).toEqual(['ok', 'ok', 'ok', 'empty']);
  });

  it('a dos manos se valida todo y solo bajo o solo acorde apagan las dos manos', () => {
    const { stage } = practiceSetup();
    stage.load(FOUR);
    stage.setPart('chord');
    stage.setTwoHands(true);
    expect(stage.part).toBe('both');
    stage.setPart('bass');
    expect(stage.twoHands).toBe(false);
  });

  it('al micrófono se le sigue pidiendo el acorde de la canción', async () => {
    const { stage, advanceTo } = practiceSetup();
    stage.load(SLASH);
    stage.setPart('bass');
    await stage.start();
    advanceTo(T0 + 0.1);
    expect(stage.expected?.[0]?.notes.length).toBe(3);
  });
});

describe('StageState: marcador en vivo', () => {
  it('marca cada acorde en el carril, lleva la puntuación y se limpia al abrir otra canción', async () => {
    const { stage, play, advanceTo } = practiceSetup();
    stage.load(FOUR);
    await stage.start();
    play(T0 + 0.02, stage.targets[0]?.midi ?? []);
    expect(stage.marks).toEqual({ 0: 'ok' });
    play(T0 + BAR + 0.02, [57, 60], 1.5);
    advanceTo(T0 + 2 * BAR + 1.1);
    expect(stage.marks).toMatchObject({ 0: 'ok', 1: 'partial' });
    expect(stage.metrics.total).toBe(2);
    expect(stage.metrics.accuracy).toBe(0.75);
    expect(stage.metrics.currentStreak).toBe(0);
    expect(stage.lastAttempt?.symbol).toBe('Am');
    stage.stop();
    expect(stage.metrics.total).toBe(3);
    stage.load(FOUR);
    expect(stage.attempts).toEqual([]);
    expect(stage.marks).toEqual({});
  });
});

describe('StageState: rampa por pasadas', () => {
  it('sin bucle, cada canción completa es una pasada: sube si llega al umbral y no baja', async () => {
    const { stage, play, advanceTo, saved, audio } = practiceSetup();
    stage.load(FOUR);
    stage.setRampMode('passes');
    expect(saved.at(-1)).toMatchObject({ rampMode: 'passes', passRamp: { start: 60, step: 5 } });
    expect(stage.playBpm).toBe(72);
    await stage.start();
    // A 72 BPM un compás dura 60 / 72 × 4 s.
    const bar = (60 / 72) * 4;
    stage.targets.forEach((target, index) =>
      play(T0 + index * bar + 0.03, target?.midi ?? [], bar - 0.3),
    );
    advanceTo(T0 + 4 * bar + 0.5);
    expect(stage.phase).toBe('done');
    expect(stage.passes).toEqual([{ loop: 0, accuracy: 1, percent: 60, next: 65 }]);
    expect(stage.passPercent).toBe(65);
    expect(stage.playBpm).toBe(78);
    // La siguiente pasada suena al 65 %: los clics van cada 60 / 78 s.
    audio.scheduled = [];
    await stage.start();
    advanceTo((audio.time as number) + 1.8);
    const clicks = audio.scheduled.flatMap((event) => (event.type === 'click' ? [event.at] : []));
    expect((clicks[1] as number) - (clicks[0] as number)).toBeCloseTo(60 / 78, 9);
    // Sin tocar nada no se sube, pero tampoco se baja.
    advanceTo((audio.time as number) + 4 * (60 / 78) * 4 + 0.5);
    expect(stage.phase).toBe('done');
    expect(stage.passPercent).toBe(65);
    stage.resetPassRamp();
    expect(stage.passPercent).toBe(60);
  });

  it('con bucle sube el tempo en marcha al acabar cada vuelta buena', async () => {
    const { stage, play, advanceTo } = practiceSetup();
    stage.load(FOUR);
    stage.setLoopBars(1, 1);
    stage.setLoopMode('bars');
    stage.setPassRamp({ start: 50, step: 10, threshold: 0.8 });
    stage.setRampMode('passes');
    await stage.start();
    const am = stage.targets[1]?.midi ?? [];
    const bar = (60 / 60) * 4;
    play(T0 + 0.02, am, 3);
    play(T0 + bar + 0.02, am, 1);
    advanceTo(T0 + bar + 2.2);
    expect(stage.passes).toEqual([{ loop: 0, accuracy: 1, percent: 50, next: 60 }]);
    expect(stage.playBpm).toBe(72);
    stage.stop();
    // Al parar a mitad de una vuelta, esa vuelta no cuenta como pasada.
    expect(stage.passes).toHaveLength(1);
  });
});

describe('StageState: sesiones guardadas', () => {
  it('cada Empezar crea una sesión, la guarda con sus intentos y actualiza el dominio', async () => {
    const { PianoLabDB } = await import('../../src/data/db');
    const { createPracticeRepo } = await import('../../src/data/practice-repo');
    const { createMasteryRepo } = await import('../../src/data/mastery-repo');
    const db = new PianoLabDB(`pianolab-stage-sessions-${Math.random()}`);
    const sessions = createPracticeRepo(db);
    const masteryRepo = createMasteryRepo(db);
    let id = 0;
    let wall = 1_000_000;
    const { stage, play, advanceTo } = practiceSetup(
      {},
      {
        sessions,
        mastery: {
          answer: (item: string, kind: 'chord', correct: boolean) =>
            masteryRepo.answer(item, kind, correct, wall).then(() => {}),
        },
        makeId: () => `s${++id}`,
        wallClock: () => wall,
      },
    );
    stage.load(FOUR, 'song-4');
    await stage.start();
    await stage.saved();
    expect(await sessions.get('s1')).toMatchObject({ songId: 'song-4', score: null });
    play(T0 + 0.02, stage.targets[0]?.midi ?? []);
    play(T0 + BAR + 0.02, [57, 60], 1.5);
    advanceTo(T0 + 4 * BAR + 0.5);
    wall += 10_000;
    await stage.saved();
    const saved = await sessions.get('s1');
    expect(saved).toMatchObject({ completed: true, attemptCount: 4, title: 'Cuatro' });
    expect(saved?.score).toBe(stage.session?.score);
    expect((await sessions.attempts('s1')).map((a) => a.status)).toEqual([
      'ok',
      'partial',
      'empty',
      'empty',
    ]);
    const records = await masteryRepo.all();
    expect(records.map((r) => [r.id, r.hits, r.misses]).sort()).toEqual([
      ['chord:Am', 0, 1],
      ['chord:C', 1, 0],
      ['chord:F', 0, 1],
      ['chord:G', 0, 1],
    ]);
    expect(records.every((r) => r.kind === 'chord')).toBe(true);
    expect(stage.previousSession).toBeNull();
    // La segunda sesión compara con la primera; la vista previa no crea sesión.
    wall += 60_000;
    await stage.startPreview();
    stage.stop();
    await stage.start();
    stage.stop();
    await stage.saved();
    expect(await sessions.get('s2')).toMatchObject({ completed: false });
    expect(stage.previousSession?.id).toBe('s1');
  });

  it('al terminar suma su duración al objetivo del día, y la vista previa no', async () => {
    const { PianoLabDB } = await import('../../src/data/db');
    const { createPracticeRepo } = await import('../../src/data/practice-repo');
    const db = new PianoLabDB(`pianolab-stage-progress-${Math.random()}`);
    const added: [number, number][] = [];
    let wall = 1_000_000;
    const { stage } = practiceSetup(
      {},
      {
        sessions: createPracticeRepo(db),
        progress: {
          addSession: async (startedAt: number, durationMs: number) => {
            added.push([startedAt, durationMs]);
          },
        },
        makeId: () => 's1',
        wallClock: () => wall,
      },
    );
    stage.load(FOUR, 'song-4');
    await stage.startPreview();
    stage.stop();
    await stage.saved();
    expect(added).toEqual([]);
    await stage.start();
    wall += 45_000;
    stage.stop();
    await stage.saved();
    expect(added).toEqual([[1_000_000, 45_000]]);
  });
});
