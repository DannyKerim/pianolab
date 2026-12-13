import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  chordsOfTake,
  fromBase64,
  newProfile,
  takesFromJson,
  takesToJson,
  toBase64,
  type LabelledTake,
} from '../../src/core/listen';
import { PianoLabDB } from '../../src/data/db';
import { createTakesRepo } from '../../src/data/takes-repo';
import { MicInput, SimulatedInput } from '../../src/engines/input';
import { TAKE_IDLE_MS, TakesState } from '../../src/state/takes.svelte';
import { FakeMicBackend } from '../helpers/fake-mic';
import { renderNotes } from '../helpers/piano-render';

describe('formato de las tomas', () => {
  it('base64 ida y vuelta con cualquier longitud', () => {
    for (const length of [0, 1, 2, 3, 4, 5, 300]) {
      const bytes = Uint8Array.from({ length }, (_, i) => (i * 37 + 11) % 256);
      const back = new Uint8Array(fromBase64(toBase64(bytes.buffer)));
      expect([...back]).toEqual([...bytes]);
    }
    expect(toBase64(new TextEncoder().encode('Mano').buffer)).toBe('TWFubw==');
  });

  it('exporta y lee el JSON del ADR 0011', () => {
    const take: LabelledTake = {
      id: 't1',
      createdAt: 5,
      device: 'Micrófono + Piano',
      sampleRate: 16_000,
      audio: Int16Array.from([0, 1000, -1000, 32767]).buffer,
      events: [{ t: 10, kind: 'on', midi: 60, velocity: 0.5 }],
      durationMs: 1,
      profile: { a4Hz: 440, gain: 1, latencyMs: 0 },
    };
    const json = takesToJson([take]);
    expect(JSON.parse(json)).toMatchObject({ version: 1, kind: 'pianolab-takes' });
    const [back] = takesFromJson(json);
    expect([...new Int16Array(back?.audio as ArrayBuffer)]).toEqual([0, 1000, -1000, 32767]);
    expect(back?.events).toEqual(take.events);
    expect(takesFromJson('{"kind":"otra","takes":[]}')).toEqual([]);
  });

  it('agrupa en acordes las notas que empiezan casi a la vez', () => {
    const chords = chordsOfTake([
      { t: 100, kind: 'on', midi: 64, velocity: 1 },
      { t: 110, kind: 'on', midi: 60, velocity: 1 },
      { t: 140, kind: 'on', midi: 67, velocity: 1 },
      { t: 900, kind: 'off', midi: 60 },
      { t: 1000, kind: 'on', midi: 57, velocity: 1 },
      { t: 1010, kind: 'on', midi: 60, velocity: 1 },
      { t: 1020, kind: 'on', midi: 64, velocity: 1 },
    ]);
    expect(chords).toEqual([
      { start: 100, complete: 140, end: 900, midis: [60, 64, 67] },
      { start: 1000, complete: 1020, end: Infinity, midis: [57, 60, 64] },
    ]);
  });
});

describe('TakesState', () => {
  let db: PianoLabDB;
  beforeEach(() => {
    db = new PianoLabDB(`tomas-${Math.random()}`);
  });
  afterEach(() => db.close());

  async function setup() {
    const backend = new FakeMicBackend();
    backend.offsetMs = 2000;
    const mic = new MicInput(() => backend);
    await mic.start();
    const midi = new SimulatedInput('midi');
    await midi.start();
    const timers: (() => void)[] = [];
    const state = new TakesState({
      mic,
      midi,
      repo: createTakesRepo(db),
      profile: () => ({ ...newProfile('p', 'Casa', 0), deviceLabel: 'Interno', a4Hz: 442 }),
      makeId: () => 'toma',
      wallClock: () => 99,
      setTimer: (callback) => timers.push(callback),
      clearTimer: () => {},
    });
    return { backend, midi, state, timers };
  }

  it('graba sonido y MIDI a la vez y guarda la toma alineada', async () => {
    const { backend, midi, state, timers } = await setup();
    state.sync(true);
    // Primera nota a los 2300 ms del reloj común; el audio empieza en 2000 ms.
    midi.noteOn(60, 0.8, 2300);
    expect(state.recording).toBe(true);
    backend.play(renderNotes([{ midi: 60, at: 0.3, duration: 0.5, velocity: 0.8 }], 1), 0);
    midi.noteOff(60, 2800);
    expect(timers.length).toBeGreaterThan(0);
    await state.flush();
    expect(state.recording).toBe(false);
    expect(state.count).toBe(1);
    const [take] = await db.labelledTakes.toArray();
    expect(take?.events.map((event) => [event.kind, event.t])).toEqual([
      ['on', 300],
      ['off', 800],
    ]);
    expect(take?.durationMs).toBe(1000);
    expect(take?.profile.a4Hz).toBe(442);
    expect(new Int16Array(take?.audio as ArrayBuffer)).toHaveLength(16_000);
  });

  it('sin micrófono escuchando no graba', async () => {
    const { backend, midi, state } = await setup();
    backend.stop();
    state.sync(true);
    midi.noteOn(60);
    expect(state.recording).toBe(false);
  });

  it('apagar el ajuste cierra la toma en curso', async () => {
    const { midi, state } = await setup();
    state.sync(true);
    midi.noteOn(60, 0.8, 2100);
    state.sync(false);
    expect(state.recording).toBe(false);
    expect(TAKE_IDLE_MS).toBeGreaterThan(1000);
  });
});
