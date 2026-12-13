import { describe, expect, it, vi } from 'vitest';
import {
  AudioClockBridge,
  InputHub,
  NoteInputSource,
  NoteTracker,
  SimulatedInput,
  audioToPerformanceMs,
  chordEvents,
  notesToEvents,
  performanceToAudioTime,
  type ChordFrame,
  type InputSource,
} from '../../src/engines/input';

function manualClock(start = 1000) {
  let now = start;
  return { now: () => now, advance: (ms: number) => (now += ms) };
}

function collect(source: InputSource): ChordFrame[] {
  const frames: ChordFrame[] = [];
  source.subscribe((frame) => frames.push(frame));
  return frames;
}

describe('NoteTracker', () => {
  it('lleva las notas pisadas de grave a aguda y marca el ataque', () => {
    const tracker = new NoteTracker();
    const a = tracker.apply({ t: 0, kind: 'on', midi: 67, velocity: 0.5 }, 'midi');
    const b = tracker.apply({ t: 10, kind: 'on', midi: 60, velocity: 1 }, 'midi');
    const c = tracker.apply({ t: 20, kind: 'off', midi: 67 }, 'midi');
    expect(a).toMatchObject({ notes: [67], onset: true, confidence: 1, chroma: null });
    expect(b.notes).toEqual([60, 67]);
    expect(b.velocities).toEqual({ 60: 1, 67: 0.5 });
    expect(c).toMatchObject({ notes: [60], onset: false });
  });

  it('indica qué nota se acaba de atacar', () => {
    const tracker = new NoteTracker();
    const a = tracker.apply({ t: 0, kind: 'on', midi: 67, velocity: 0.5 }, 'midi');
    const b = tracker.apply({ t: 1, kind: 'on', midi: 60, velocity: 0.5 }, 'midi');
    const c = tracker.apply({ t: 2, kind: 'off', midi: 67 }, 'midi');
    expect(a.attack).toBe(67);
    expect(b.attack).toBe(60);
    expect('attack' in c).toBe(false);
  });

  it('con el pedal pisado las notas soltadas siguen sonando hasta levantarlo', () => {
    const tracker = new NoteTracker();
    tracker.apply({ t: 0, kind: 'sustain', down: true }, 'midi');
    tracker.apply({ t: 1, kind: 'on', midi: 60, velocity: 1 }, 'midi');
    tracker.apply({ t: 2, kind: 'on', midi: 64, velocity: 1 }, 'midi');
    const released = tracker.apply({ t: 3, kind: 'off', midi: 60 }, 'midi');
    expect(released.notes).toEqual([60, 64]);
    expect(released.sustain).toBe(true);
    const lifted = tracker.apply({ t: 4, kind: 'sustain', down: false }, 'midi');
    expect(lifted.notes).toEqual([64]);
    expect(lifted.sustain).toBe(false);
  });

  it('volver a pulsar una nota sostenida la mantiene al levantar el pedal', () => {
    const tracker = new NoteTracker();
    tracker.apply({ t: 0, kind: 'sustain', down: true }, 'midi');
    tracker.apply({ t: 1, kind: 'on', midi: 60, velocity: 1 }, 'midi');
    tracker.apply({ t: 2, kind: 'off', midi: 60 }, 'midi');
    tracker.apply({ t: 3, kind: 'on', midi: 60, velocity: 1 }, 'midi');
    expect(tracker.apply({ t: 4, kind: 'sustain', down: false }, 'midi').notes).toEqual([60]);
  });

  it('releaseAll devuelve los eventos que dejan todo en silencio', () => {
    const tracker = new NoteTracker();
    tracker.apply({ t: 0, kind: 'sustain', down: true }, 'midi');
    tracker.apply({ t: 1, kind: 'on', midi: 60, velocity: 1 }, 'midi');
    const events = tracker.releaseAll(9);
    expect(events).toEqual([
      { t: 9, kind: 'sustain', down: false },
      { t: 9, kind: 'off', midi: 60 },
    ]);
  });
});

describe('fuentes de toque y teclado del ordenador', () => {
  it.each(['touch', 'pc-keyboard'] as const)(
    '%s emite ChordFrame por la interfaz común',
    (kind) => {
      const clock = manualClock();
      const source = new NoteInputSource(kind, clock);
      const frames = collect(source);
      source.noteOn(60);
      clock.advance(40);
      source.noteOn(64);
      clock.advance(40);
      source.noteOff(60);
      expect(frames.map((f) => [f.t, f.source, [...f.notes], f.onset])).toEqual([
        [1000, kind, [60], true],
        [1040, kind, [60, 64], true],
        [1080, kind, [64], false],
      ]);
    },
  );

  it('stop suelta lo que quedaba pulsado', () => {
    const source = new NoteInputSource('touch');
    const frames = collect(source);
    source.noteOn(60);
    source.noteOn(64);
    source.stop();
    expect(frames.at(-1)?.notes).toEqual([]);
    expect(source.active).toBe(false);
  });

  it('start activa la fuente', async () => {
    const source = new NoteInputSource('pc-keyboard');
    expect(source.active).toBe(false);
    await source.start();
    expect(source.active).toBe(true);
  });

  it('los eventos brutos también se pueden escuchar para grabar', () => {
    const source = new NoteInputSource('touch', manualClock());
    const listener = vi.fn();
    source.subscribeEvents(listener);
    source.noteOn(60, 0.7);
    expect(listener).toHaveBeenCalledWith({ t: 1000, kind: 'on', midi: 60, velocity: 0.7 });
  });
});

describe('SimulatedInput', () => {
  it('reproduce una secuencia sin dispositivo, con las marcas originales', () => {
    const source = new SimulatedInput('midi');
    source.feedAll(chordEvents([60, 64, 67], 100, 400));
    expect(source.frames.map((f) => [f.t, [...f.notes]])).toEqual([
      [100, [60]],
      [100, [60, 64]],
      [100, [60, 64, 67]],
      [500, [64, 67]],
      [500, [67]],
      [500, []],
    ]);
  });

  it('notesToEvents suelta antes de pulsar en un legato exacto', () => {
    const events = notesToEvents([
      { midi: 60, at: 0, duration: 100 },
      { midi: 60, at: 100, duration: 100 },
    ]);
    expect(events.map((e) => e.kind)).toEqual(['on', 'off', 'on', 'off']);
  });

  it('replay reparte los eventos en el tiempo y se puede cancelar', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      const source = new SimulatedInput('midi');
      const cancel = source.replay(chordEvents([60], 1000, 300));
      expect(source.frames).toHaveLength(0);
      vi.advanceTimersByTime(0);
      expect(source.frames).toHaveLength(1);
      vi.advanceTimersByTime(300);
      expect(source.frames).toHaveLength(2);
      const again = new SimulatedInput('midi');
      const stop = again.replay(chordEvents([60], 0, 300));
      vi.advanceTimersByTime(0);
      stop();
      vi.advanceTimersByTime(1000);
      expect(again.frames).toHaveLength(1);
      cancel();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('InputHub', () => {
  it('suma las notas de las fuentes exactas', () => {
    const touch = new NoteInputSource('touch', manualClock());
    const midi = new SimulatedInput('midi');
    const hub = new InputHub([touch, midi]);
    const frames: ChordFrame[] = [];
    hub.subscribe((frame) => frames.push(frame));
    touch.noteOn(60);
    midi.feed({ t: 5, kind: 'on', midi: 67, velocity: 1 });
    expect(frames.at(-1)?.notes).toEqual([60, 67]);
    touch.noteOff(60);
    expect(hub.notes).toEqual([67]);
  });

  it('el concentrador conserva la nota atacada', () => {
    const touch = new NoteInputSource('touch', manualClock());
    const hub = new InputHub([touch]);
    const frames: ChordFrame[] = [];
    hub.subscribe((frame) => frames.push(frame));
    touch.noteOn(64);
    touch.noteOff(64);
    expect(frames[0]?.attack).toBe(64);
    expect(frames[1]?.attack).toBeUndefined();
  });

  it('con un MIDI activo ignora el micrófono', async () => {
    const midi = new SimulatedInput('midi');
    const mic = new SimulatedInput('mic');
    const hub = new InputHub([midi, mic]);
    const frames: ChordFrame[] = [];
    hub.subscribe((frame) => frames.push(frame));
    await midi.start();
    mic.feed({ t: 1, kind: 'on', midi: 61, velocity: 1 });
    expect(frames).toHaveLength(0);
    midi.stop();
    mic.feed({ t: 2, kind: 'on', midi: 62, velocity: 1 });
    expect(frames.at(-1)?.notes).toEqual([61, 62]);
  });

  it('dispose deja de reenviar', () => {
    const touch = new NoteInputSource('touch');
    const hub = new InputHub([touch]);
    const listener = vi.fn();
    hub.subscribe(listener);
    hub.dispose();
    touch.noteOn(60);
    expect(listener).not.toHaveBeenCalled();
  });
});

describe('reloj de las entradas', () => {
  const base = { contextTime: 10, performanceTime: 5000 };

  it('convierte entre el contexto de audio y performance.now', () => {
    expect(audioToPerformanceMs(10.5, base)).toBe(5500);
    expect(audioToPerformanceMs(9, base)).toBe(4000);
    expect(performanceToAudioTime(5500, base)).toBe(10.5);
  });

  it('el puente se calibra con getOutputTimestamp', () => {
    const bridge = new AudioClockBridge({
      getOutputTimestamp: () => ({ contextTime: 2, performanceTime: 3000 }),
    });
    expect(bridge.toPerformanceMs(3)).toBeNull();
    expect(bridge.sync()).toBe(true);
    expect(bridge.toPerformanceMs(3)).toBe(4000);
    expect(bridge.toAudioTime(3500)).toBe(2.5);
  });

  it('el puente avisa si el contexto aún no ofrece marca', () => {
    const bridge = new AudioClockBridge({ getOutputTimestamp: () => ({}) });
    expect(bridge.sync()).toBe(false);
  });
});
