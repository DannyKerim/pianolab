import Dexie from 'dexie';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_VALIDATION, validate, validateWindow } from '../../src/core/practice';
import { buildChord } from '../../src/core/theory';
import { PianoLabDB } from '../../src/data/db';
import {
  createMidiSessionsRepo,
  parseSessionsJson,
  summarize,
} from '../../src/data/midi-sessions-repo';
import {
  MidiInput,
  SessionRecorder,
  SimulatedInput,
  chordEvents,
  type MidiSession,
  type NoteEvent,
} from '../../src/engines/input';
import { RecordingState } from '../../src/state/recording.svelte';
import { FakeMidiAccess, FakeMidiPort } from '../helpers/fake-midi';

let database: PianoLabDB;

beforeEach(() => {
  database = new PianoLabDB(`pianolab-test-${crypto.randomUUID()}`);
});

afterEach(async () => {
  await database.delete();
});

function fakeClock() {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
  return {
    now: () => performance.now(),
    setTimeout: (callback: () => void, delay: number) => setTimeout(callback, delay),
    clearTimeout: (handle: unknown) => clearTimeout(handle as ReturnType<typeof setTimeout>),
  };
}

describe('SessionRecorder', () => {
  afterEach(() => vi.useRealTimers());

  function setup(idleMs = 1000) {
    const source = new SimulatedInput('midi');
    const sessions: MidiSession[] = [];
    let id = 0;
    const recorder = new SessionRecorder({
      source,
      onsession: (session) => sessions.push(session),
      device: () => 'Piano de prueba',
      idleMs,
      clock: fakeClock(),
      wallClock: () => 1_700_000_000_000,
      makeId: () => `s${++id}`,
    });
    return { source, sessions, recorder };
  }

  it('graba una sesión con los eventos normalizados al primero', () => {
    const { source, sessions, recorder } = setup();
    recorder.start();
    source.feedAll(chordEvents([60, 64, 67], 5000, 400));
    recorder.stop();
    expect(sessions).toHaveLength(1);
    expect(sessions[0]).toMatchObject({
      id: 's1',
      startedAt: 1_700_000_000_000,
      device: 'Piano de prueba',
      durationMs: 400,
    });
    expect(sessions[0]?.events[0]).toEqual({ t: 0, kind: 'on', midi: 60, velocity: 0.8 });
    expect(sessions[0]?.events.at(-1)).toMatchObject({ t: 400, kind: 'off' });
  });

  it('cierra la sesión tras un silencio y abre otra con la siguiente nota', () => {
    const { source, sessions, recorder } = setup(1000);
    recorder.start();
    source.noteOn(60);
    source.noteOff(60);
    vi.advanceTimersByTime(1001);
    expect(sessions).toHaveLength(1);
    source.noteOn(62);
    source.noteOff(62);
    recorder.flush();
    expect(sessions).toHaveLength(2);
  });

  it('una sesión que empieza con el pedal abajo lo recuerda', () => {
    const { source, sessions, recorder } = setup();
    recorder.start();
    source.setSustain(true, 100);
    source.noteOn(60, 1, 200);
    recorder.stop();
    expect(sessions[0]?.events.slice(0, 2)).toEqual([
      { t: 0, kind: 'sustain', down: true },
      { t: 0, kind: 'on', midi: 60, velocity: 1 },
    ]);
  });

  it('no guarda sesiones sin ninguna nota', () => {
    const { source, sessions, recorder } = setup();
    recorder.start();
    source.setSustain(true);
    source.noteOff(60);
    recorder.stop();
    expect(sessions).toHaveLength(0);
    expect(recorder.pending).toBe(0);
  });

  it('parado no graba', () => {
    const { source, sessions, recorder } = setup();
    source.noteOn(60);
    recorder.start();
    recorder.stop();
    source.noteOn(62);
    expect(sessions).toHaveLength(0);
    expect(recorder.recording).toBe(false);
  });
});

describe('repositorio de sesiones y esquema v3', () => {
  const session: MidiSession = {
    id: 'a',
    startedAt: 2000,
    device: 'Piano',
    durationMs: 500,
    events: chordEvents([60, 64, 67], 0, 500),
  };

  it('guarda, lista, exporta, lee y borra', async () => {
    const repo = createMidiSessionsRepo(database);
    await repo.save(session);
    await repo.save({ ...session, id: 'b', startedAt: 3000 });
    expect((await repo.list()).map((item) => item.id)).toEqual(['b', 'a']);
    expect(await repo.count()).toBe(2);
    expect(summarize(session)).toMatchObject({ notes: 3, durationMs: 500 });
    const restored = parseSessionsJson(await repo.exportJson());
    expect(restored.map((item) => item.id)).toEqual(['a', 'b']);
    expect(restored[0]).toEqual(session);
    await repo.remove('a');
    expect(await repo.count()).toBe(1);
    await repo.clear();
    expect(await repo.count()).toBe(0);
  });

  it('parseSessionsJson descarta lo que no tiene forma de sesión', () => {
    expect(
      parseSessionsJson('{"sessions":[{"id":1},{"id":"x","startedAt":1,"events":[]}]}'),
    ).toHaveLength(1);
    expect(parseSessionsJson('{}')).toEqual([]);
  });

  it('la versión 3 conserva los datos de la 2', async () => {
    const name = `pianolab-migration-${crypto.randomUUID()}`;
    const old = new Dexie(name);
    old.version(1).stores({ settings: 'id' });
    old.version(2).stores({ settings: 'id', chordMastery: 'id, kind, dueAt' });
    await old.open();
    await old.table('chordMastery').put({ id: 'quality:major:white', kind: 'quality', dueAt: 1 });
    old.close();

    const upgraded = new PianoLabDB(name);
    await upgraded.open();
    expect(await upgraded.chordMastery.count()).toBe(1);
    await upgraded.midiSessions.put(session);
    expect(await upgraded.midiSessions.count()).toBe(1);
    await upgraded.delete();
  });
});

describe('RecordingState con un teclado MIDI de mentira', () => {
  afterEach(() => vi.useRealTimers());

  it('graba lo que toca el piano, lo guarda y se puede reproducir como fuente simulada', async () => {
    const access = new FakeMidiAccess();
    const piano = access.add(new FakeMidiPort('p1', 'Digital Piano'));
    const input = new MidiInput({ requestAccess: async () => access.asAccess() });
    const repo = createMidiSessionsRepo(database);
    const state = new RecordingState(input, repo, () => input.start());

    await state.sync(true);
    expect(state.recording).toBe(true);
    // Un Do mayor tocado con las teclas y el pedal.
    piano.sustain(true, performance.now());
    for (const note of [60, 64, 67]) piano.noteOn(note, 90, performance.now());
    for (const note of [60, 64, 67]) piano.noteOff(note, performance.now());
    state.flush();
    await vi.waitFor(() => expect(state.count).toBe(1));
    expect(state.notes).toBe(3);

    const [stored] = parseSessionsJson(await state.exportJson());
    expect(stored?.device).toBe('Digital Piano');

    // Se reproduce como fuente simulada y el validador da el mismo veredicto.
    const replay = new SimulatedInput('midi');
    replay.feedAll(stored?.events as NoteEvent[]);
    const frames = replay.frames.map((frame) => ({
      t: frame.t,
      notes: frame.notes,
      onset: frame.onset,
    }));
    expect(replay.frames.some((frame) => frame.sustain)).toBe(true);
    const target = { chord: buildChord(0, 'major') };
    expect(validate(target, replay.frames.at(-1)?.notes ?? []).status).toBe('ok');
    const result = validateWindow(target, frames, { from: 0, to: 1000 }, DEFAULT_VALIDATION);
    expect(result.verdict.status).toBe('ok');

    await state.sync(false);
    expect(state.recording).toBe(false);
    await state.clear();
    expect(state.count).toBe(0);
  });

  it('apagada no guarda nada', async () => {
    const access = new FakeMidiAccess();
    const piano = access.add(new FakeMidiPort('p1', 'Piano'));
    const input = new MidiInput({ requestAccess: async () => access.asAccess() });
    const state = new RecordingState(input, createMidiSessionsRepo(database), () => input.start());
    await input.start();
    piano.noteOn(60, 90, performance.now());
    state.flush();
    await state.refresh();
    expect(state.count).toBe(0);
  });
});
