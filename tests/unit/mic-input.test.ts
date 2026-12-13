import { describe, expect, it } from 'vitest';
import { DEFAULT_VALIDATION, validate } from '../../src/core/practice';
import { buildChord, buildChordFromName } from '../../src/core/theory/chords';
import { SilentAudioOut } from '../../src/engines/audio-out';
import { InputHub, MicInput, SimulatedInput, type ChordFrame } from '../../src/engines/input';
import { PlayState } from '../../src/state/play.svelte';
import { FakeMicBackend } from '../helpers/fake-mic';
import { renderNotes } from '../helpers/piano-render';

const C = buildChord(0, 'major');

function chordAudio(midis: readonly number[], at = 0.3, seconds = 1.2) {
  return renderNotes(
    midis.map((midi) => ({ midi, at, duration: seconds - at - 0.1, velocity: 0.75 })),
    seconds,
    { reverb: 0.15, noiseDb: -70, highPassHz: 90 },
  );
}

async function setup() {
  const backend = new FakeMicBackend();
  const source = new MicInput(() => backend);
  const frames: ChordFrame[] = [];
  source.subscribe((frame) => frames.push(frame));
  await source.start();
  return { backend, source, frames };
}

describe('MicInput', () => {
  it('arranca la captura al empezar y la detiene al parar', async () => {
    const { backend, source } = await setup();
    expect(source.active).toBe(true);
    expect(source.status).toBe('listening');
    source.stop();
    expect(backend.status).toBe('idle');
    expect(source.active).toBe(false);
  });

  it('emite el acorde esperado con el instante del ataque menos la latencia', async () => {
    const { backend, source, frames } = await setup();
    source.configure({ latencyMs: 40 });
    backend.offsetMs = 5000;
    source.expect([C]);
    backend.play(chordAudio([60, 64, 67]));
    const first = frames.find((frame) => frame.notes.length > 0) as ChordFrame;
    expect(first.source).toBe('mic');
    expect(first.onset).toBe(true);
    expect(first.chroma).toHaveLength(12);
    expect(first.confidence).toBeGreaterThan(0.4);
    expect(validate({ chord: C }, first.notes).status).toBe('ok');
    // Ataque en 5300 ms del reloj común, menos 40 ms de latencia.
    expect(Math.abs(first.t - 5260)).toBeLessThan(25);
  });

  it('solo emite cuando cambian las notas', async () => {
    const { backend, source, frames } = await setup();
    source.expect([C]);
    const analysed = backend.play(chordAudio([60, 64, 67]));
    expect(frames.length).toBeLessThan(analysed.length / 10);
  });

  it('un acorde equivocado no valida como acierto', async () => {
    const { backend, source, frames } = await setup();
    source.expect([buildChordFromName('A', 'minor')]);
    backend.play(chordAudio([60, 64, 67]));
    expect(frames.length).toBeGreaterThan(0);
    for (const frame of frames) {
      expect(validate({ chord: buildChordFromName('A', 'minor') }, frame.notes).status).not.toBe(
        'ok',
      );
    }
  });

  it('al parar suelta las notas que quedaban', async () => {
    const { backend, source, frames } = await setup();
    source.expect([C]);
    backend.play(chordAudio([60, 64, 67], 0.3, 0.8));
    source.stop();
    expect(frames.at(-1)?.notes).toEqual([]);
  });

  it('pasa el análisis y los armónicos a la captura', async () => {
    const { backend, source } = await setup();
    source.configure({ listen: { a4Hz: 442, lowMidi: 40 }, harmonics: [1, 0.5] });
    expect(backend.configured.at(-1)).toMatchObject({ a4Hz: 442, lowMidi: 40 });
    expect(backend.harmonics.at(-1)).toEqual([1, 0.5]);
  });
});

describe('InputHub con micrófono', () => {
  it('usa el micrófono si no suena ninguna entrada exacta', async () => {
    const { backend, source } = await setup();
    const midi = new SimulatedInput('midi');
    const hub = new InputHub([midi, source]);
    hub.expect([C]);
    backend.play(chordAudio([60, 64, 67]));
    expect(validate({ chord: C }, hub.notes).status).toBe('ok');
  });

  it('con un MIDI activo el micrófono no altera las notas', async () => {
    const { backend, source } = await setup();
    const midi = new SimulatedInput('midi');
    await midi.start();
    const hub = new InputHub([midi, source]);
    const seen: ChordFrame[] = [];
    hub.subscribe((frame) => seen.push(frame));
    hub.expect([C]);
    backend.play(chordAudio([60, 64, 67]));
    expect(hub.notes).toEqual([]);
    expect(seen).toHaveLength(0);
  });
});

describe('modo Tocar con micrófono', () => {
  it('cuenta un acierto con el mismo validador', async () => {
    const backend = new FakeMicBackend();
    const source = new MicInput(() => backend);
    await source.start();
    const hub = new InputHub([source]);
    const play = new PlayState({
      hub,
      audio: new SilentAudioOut(),
      options: () => DEFAULT_VALIDATION,
      rng: () => 0,
    });
    const chord = play.chord;
    hub.expect([chord]);
    const midis = chord.notes.map((note) => 60 + ((note.pitchClass + 12) % 12));
    backend.play(chordAudio(midis));
    expect(play.solved).toBe(1);
    expect(play.verdict?.status).toBe('ok');
    play.dispose();
  });
});
