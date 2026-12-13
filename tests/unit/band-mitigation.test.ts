import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ReferenceCanceller } from '../../src/core/listen';
import { DEFAULT_VALIDATION } from '../../src/core/practice';
import { CLICK_MIDI, ReferenceTap, SilentAudioOut } from '../../src/engines/audio-out';
import { InputHub, MicInput, SimulatedInput } from '../../src/engines/input';
import { COUNT_IN_BEATS, DUCK_MS, PlayState } from '../../src/state/play.svelte';
import { FakeMicBackend } from '../helpers/fake-mic';
import { bandBench } from '../helpers/listen-bench';

describe('ReferenceTap', () => {
  it('avisa de cada nota que manda al altavoz sin cambiar lo que suena', () => {
    const inner = new SilentAudioOut();
    let now = 1000;
    const tap = new ReferenceTap(inner, () => now);
    const played: { midi: number; at: number; click: boolean }[] = [];
    tap.subscribePlayed((notes) => played.push(...notes));
    tap.click(true);
    now = 1500;
    tap.playChord([60, 64, 67], 'arpeggio');
    tap.noteOn(72);
    tap.duck(true);
    expect(inner.calls.map((call) => call.type)).toEqual(['click', 'playChord', 'noteOn', 'duck']);
    expect(played[0]).toMatchObject({ midi: CLICK_MIDI.accent, at: 1000, click: true });
    expect(played.slice(1, 4).map((note) => [note.midi, Math.round(note.at)])).toEqual([
      [60, 1500],
      [64, 1720],
      [67, 1940],
    ]);
    expect(played.at(-1)).toMatchObject({ midi: 72, click: false });
  });
});

describe('ReferenceTap con sonidos programados', () => {
  it('avisa de las notas y los clics que van a sonar, con la hora convertida, y no de la batería', () => {
    const inner = new SilentAudioOut();
    inner.time = 50;
    const tap = new ReferenceTap(inner, () => 2000);
    const played: { midi: number; at: number; durationMs: number; click: boolean }[] = [];
    tap.subscribePlayed((notes) => played.push(...notes));
    tap.schedule([
      { type: 'click', at: 50.5, accent: true },
      { type: 'note', track: 'bass', at: 51, midi: 36, duration: 0.4, velocity: 0.8 },
      { type: 'drum', at: 51, piece: 'kick', velocity: 1 },
      { type: 'note', track: 'pad', at: 51.5, midi: 60, duration: 2, velocity: 0.5 },
    ]);
    expect(inner.scheduled).toHaveLength(4);
    expect(played).toEqual([
      { midi: CLICK_MIDI.accent, velocity: 1, at: 2500, durationMs: 30, click: true },
      { midi: 36, velocity: 0.8, at: 3000, durationMs: 400, click: false },
      { midi: 60, velocity: 0.5, at: 3500, durationMs: 2000, click: false },
    ]);
  });

  it('sin hora de audio no avisa y pasa lo demás a la salida', () => {
    const inner = new SilentAudioOut();
    inner.time = null;
    const tap = new ReferenceTap(inner, () => 0);
    tap.keepAwake(false);
    const listener = vi.fn();
    tap.subscribePlayed(listener);
    tap.schedule([{ type: 'click', at: 1, accent: false }]);
    tap.setTrackVolume('pad', -3);
    tap.cancelScheduled();
    expect(listener).not.toHaveBeenCalled();
    expect(tap.audioTime()).toBeNull();
    expect(inner.volumes).toEqual({ pad: -3 });
    expect(inner.calls).toEqual([
      { type: 'keepAwake', enabled: false, level: 'normal' },
      { type: 'cancelScheduled' },
    ]);
  });
});

describe('ReferenceCanceller', () => {
  it('aprende cuánto llega del altavoz y lo resta, sin tocar las demás notas', () => {
    const canceller = new ReferenceCanceller();
    canceller.add([{ midi: 69, start: 1, end: 2, velocity: 1, decay: 10 }]);
    const frame = (time: number, own: number) => {
      const pitches = new Float32Array(128);
      // Lo que llega del altavoz: La4 y su octava; más una nota del usuario (Do4).
      if (time >= 1) {
        pitches[69] = 0.5;
        pitches[81] = 0.35;
      }
      pitches[60] = own;
      canceller.apply(pitches, time);
      return pitches;
    };
    frame(0.98, 0.2);
    frame(1.03, 0.2);
    expect(canceller.coupling).toBeCloseTo(0.5, 2);
    const later = frame(1.2, 0.2);
    expect(later[69] as number).toBeLessThan(0.05);
    expect(later[81] as number).toBeLessThan(0.05);
    expect(later[60]).toBeCloseTo(0.2, 5);
  });

  it('olvida las notas que ya se apagaron', () => {
    const canceller = new ReferenceCanceller();
    canceller.add([{ midi: 84, start: 0, end: 0.03, velocity: 1, decay: 0.04 }]);
    expect(canceller.apply(new Float32Array(128), 0.01)).toBe(true);
    canceller.apply(new Float32Array(128), 1);
    expect(canceller.notes).toHaveLength(0);
  });
});

describe('MicInput con referencia', () => {
  it('convierte las notas al reloj de la captura con el retraso del altavoz', async () => {
    const backend = new FakeMicBackend();
    backend.offsetMs = 1000;
    const source = new MicInput(() => backend);
    await source.start();
    source.configure({ outputDelayMs: 60 });
    source.addReference([{ midi: 60, velocity: 0.8, at: 3000, durationMs: 500, click: false }]);
    expect(backend.references[0]).toMatchObject({ midi: 60, velocity: 0.8, decay: 1.2 });
    expect(backend.references[0]?.start).toBeCloseTo(2.06, 5);
    expect(backend.references[0]?.end).toBeCloseTo(2.56, 5);
    source.clearReference();
    expect(backend.references).toHaveLength(0);
  });

  it('sin escuchar no manda nada', () => {
    const backend = new FakeMicBackend();
    const source = new MicInput(() => backend);
    source.addReference([{ midi: 60, velocity: 1, at: 0, durationMs: 10, click: true }]);
    expect(backend.references).toHaveLength(0);
  });
});

describe('PlayState: atenuación en la ventana de validación', () => {
  beforeEach(() => vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] }));
  afterEach(() => vi.useRealTimers());

  function run(duck: boolean) {
    const audio = new SilentAudioOut();
    const play = new PlayState({
      hub: new InputHub([new SimulatedInput('midi')]),
      audio,
      options: () => DEFAULT_VALIDATION,
      duck: () => duck,
      rng: () => 0,
    });
    play.setKind('progression');
    play.selectProgression('pop');
    play.setTempo(120);
    play.start();
    vi.advanceTimersByTime(500 * COUNT_IN_BEATS);
    const ducks = () => audio.calls.flatMap((call) => (call.type === 'duck' ? [call.on] : []));
    const atStart = ducks();
    vi.advanceTimersByTime(DUCK_MS);
    const after = ducks();
    play.dispose();
    return { atStart, after };
  }

  it('baja la app al empezar cada acorde y la devuelve poco después', () => {
    const { atStart, after } = run(true);
    expect(atStart).toEqual([true]);
    expect(after).toEqual([true, false]);
  });

  it('con auriculares (o sin micrófono) no atenúa', () => {
    expect(run(false).after).toEqual([]);
  });
});

describe('banda fantasma por altavoz (#51)', () => {
  it('lo que programa la banda llega al micrófono como referencia, salvo la batería', async () => {
    const { planBand, parseSong } = await import('../../src/core/song');
    const { bandStyleById } = await import('../../src/content/band-styles');
    const { SongTransport } = await import('../../src/engines/band');
    const inner = new SilentAudioOut();
    inner.time = 10;
    const tap = new ReferenceTap(inner, () => 0);
    const heard: { midi: number; click: boolean }[] = [];
    tap.subscribePlayed((notes) => heard.push(...notes));
    const timer: { run: (() => void) | null } = { run: null };
    const transport = new SongTransport(
      tap,
      {},
      {
        setInterval: (callback) => {
          timer.run = callback;
          return 1;
        },
        clearInterval: () => undefined,
      },
    );
    const { song } = parseSong('| C | G |');
    transport.start({
      bpm: 120,
      beatsPerBar: 4,
      countInBeats: 4,
      totalBeats: song.totalBeats,
      metronome: true,
      band: planBand(song, bandStyleById('pop')),
    });
    for (let step = 0; step < 400; step++) {
      (inner.time as number) += 0.05;
      timer.run?.();
    }
    expect(heard.filter((note) => note.click)).toHaveLength(12);
    const pitched = heard.filter((note) => !note.click).map((note) => note.midi % 12);
    // Bajo y pad de Do y de Sol: ninguna batería entre lo avisado.
    expect(new Set(pitched)).toEqual(new Set([0, 4, 7, 11, 2]));
    expect(inner.scheduled.some((event) => event.type === 'drum')).toBe(true);
  });

  it('con la banda a su volumen atenuado, los falsos aciertos siguen por debajo del 5 %', () => {
    const result = bandBench({ trials: 60, bandGain: 0.19, mitigate: true, seed: 21 });
    expect(result.falseAccepts / result.wrongTotal).toBeLessThan(0.05);
  }, 90_000);
});

describe('banda por altavoz (#40)', () => {
  it('con atenuación y resta por referencia, los falsos aciertos siguen por debajo del 5 %', () => {
    // La atenuación de la ventana de validación deja la banda unos 10 dB por debajo del piano.
    const mitigated = bandBench({ trials: 40, bandGain: 0.19, mitigate: true, seed: 8 });
    expect(mitigated.falseAccepts / mitigated.wrongTotal).toBeLessThan(0.05);
    expect(mitigated.hits / mitigated.rightTotal).toBeGreaterThan(0.6);
    // Sin restar nada, la misma banda a todo volumen engaña al detector a menudo.
    const raw = bandBench({ trials: 40, bandGain: 0.6, mitigate: false, seed: 8 });
    expect(raw.falseAccepts / raw.wrongTotal).toBeGreaterThan(0.1);
  }, 60_000);
});
