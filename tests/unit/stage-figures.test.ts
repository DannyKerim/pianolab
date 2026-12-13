import { describe, expect, it } from 'vitest';
import { DEFAULT_VALIDATION } from '../../src/core/practice';
import { SilentAudioOut } from '../../src/engines/audio-out';
import { InputHub, SimulatedInput } from '../../src/engines/input';
import { StageState, type StageSettings } from '../../src/state/stage.svelte';

/** Dos compases a 120 BPM (2 s cada uno): la izquierda arpegia Do y la derecha canta en Sol. */
const SONG = `{title: Figuras}
{tempo: 120}
{time: 4/4}
| C | G |
{start_of_right}
| C | mi5 . re5 . |
{end_of_right}
{start_of_left}
| C@arp | G |
{end_of_left}`;

const T0 = 50.2;
const BAR = 2;

function setup() {
  const audio = new SilentAudioOut();
  audio.time = 50;
  const clock = { now: () => (audio.time as number) * 1000 };
  const midi = new SimulatedInput('midi', clock);
  const hub = new InputHub([midi]);
  const settings: StageSettings = {
    stageBand: false,
    stageMetronome: false,
    bandStyleId: 'pop',
    countInBars: 0,
    trackVolumes: { bass: 80, drums: 80, pad: 80, click: 80 },
  };
  const timer: { run: (() => void) | null } = { run: null };
  const stage = new StageState({
    hub,
    audio,
    settings: () => settings,
    options: () => DEFAULT_VALIDATION,
    now: clock.now,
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
  const advanceTo = (seconds: number) => {
    while ((audio.time as number) < seconds - 1e-9) {
      audio.time = Math.min(seconds, (audio.time as number) + 0.01);
      timer.run?.();
    }
  };
  const press = (at: number, notes: readonly number[], hold: number) => {
    advanceTo(at);
    for (const note of notes) midi.noteOn(note, 0.8);
    advanceTo(at + hold);
    for (const note of notes) midi.noteOff(note);
  };
  return { stage, audio, advanceTo, press };
}

describe('StageState: figuras de las manos (ADR 0029)', () => {
  it('las notas sueltas se piden tal como están escritas', () => {
    const { stage } = setup();
    stage.load(SONG);
    stage.setTwoHands(true);
    expect(stage.handTargets.right[1]?.midi).toEqual([76]);
    expect(stage.handTargets.right[2]?.midi).toEqual([74]);
    expect(stage.handSteps.left.filter((step) => step.beat < 4)).toHaveLength(8);
  });

  it('un arpegio tocado nota a nota vale como el acorde, a tiempo desde su primera nota', async () => {
    const { stage, advanceTo, press } = setup();
    stage.load(SONG);
    stage.setTwoHands(true);
    await stage.start();
    const right = stage.handTargets.right[0]?.midi ?? [];
    const left = stage.handTargets.left[0]?.midi ?? [];
    // La derecha toca el acorde y la izquierda lo arpegia: ninguna nota suena junto a las demás.
    press(T0 + 0.03, [...right], 0.1);
    left.forEach((note, index) => press(T0 + 0.2 + index * 0.4, [note], 0.15));
    expect(stage.heard.length).toBeGreaterThanOrEqual(left.length + right.length - 1);
    // En el segundo compás la izquierda toca Sol y la derecha canta Mi y Re: el Mi no sobra.
    const g = stage.handTargets.left[1]?.midi ?? [];
    press(T0 + BAR + 0.02, [...g, 76], 0.5);
    press(T0 + BAR + 1.0, [74], 0.5);
    advanceTo(T0 + 2 * BAR + 0.5);
    expect(stage.attempts.map((attempt) => attempt.status)).toEqual(['ok', 'ok']);
    expect(stage.attempts[0]?.deviationMs).toBeLessThan(100);
  });

  it('sin figuras no se acumula: notas sueltas de un acorde no lo completan', async () => {
    const { stage, advanceTo, press } = setup();
    stage.load('{tempo: 120}\n| C | G |');
    await stage.start();
    const target = stage.targets[0]?.midi ?? [];
    target.forEach((note, index) => press(T0 + 0.03 + index * 0.4, [note], 0.15));
    advanceTo(T0 + 2 * BAR + 0.5);
    expect(stage.attempts[0]?.status).not.toBe('ok');
  });

  it('la vista previa toca cada paso del arpegio en su sitio', async () => {
    const { stage, audio, advanceTo } = setup();
    stage.load(SONG);
    stage.setTwoHands(true);
    await stage.startPreview();
    const left = stage.handSteps.left;
    const played = () =>
      audio.calls.filter(
        (call) => call.type === 'playNote' && left.some((step) => step.midis.includes(call.midi)),
      ).length;
    advanceTo(T0 + 0.1);
    const first = played();
    expect(first).toBeGreaterThanOrEqual(1);
    advanceTo(T0 + 1.1);
    expect(played()).toBeGreaterThan(first + 2);
    stage.stop();
  });
});
