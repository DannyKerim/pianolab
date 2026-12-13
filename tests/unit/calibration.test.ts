import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  DEFAULT_MATCH,
  DEFAULT_PERSONALIZATION,
  measureLatency,
  measureLevel,
  measureTuning,
  newProfile,
  tuningFromProfile,
  type CalibrationProfile,
} from '../../src/core/listen';
import { PianoLabDB } from '../../src/data/db';
import { createProfilesRepo } from '../../src/data/profiles-repo';
import { SilentAudioOut } from '../../src/engines/audio-out';
import { MicInput, SimulatedInput } from '../../src/engines/input';
import { CalibrationWizard, GUIDED_CHORDS, LATENCY_BPM } from '../../src/state/calibration.svelte';
import { ProfilesState } from '../../src/state/profiles.svelte';
import { FakeMicBackend } from '../helpers/fake-mic';
import { renderNotes } from '../helpers/piano-render';

describe('medidas de la calibración', () => {
  it('con sensibilidad media el perfil deja los valores del spike', () => {
    const tuning = tuningFromProfile(newProfile('a', 'Casa', 0));
    expect(tuning.decide.threshold).toBeCloseTo(DEFAULT_MATCH.threshold);
    expect(tuning.decide.margin).toBeCloseTo(DEFAULT_MATCH.margin);
    expect(tuning.decide.smoothing).toBe(1);
    expect(tuning.latencyMs).toBe(0);
  });

  it('la sensibilidad baja exige más y la alta acepta antes', () => {
    const strict = tuningFromProfile({ ...newProfile('a', 'Casa', 0), sensitivity: 0 });
    const loose = tuningFromProfile({ ...newProfile('a', 'Casa', 0), sensitivity: 1 });
    expect(strict.decide.threshold as number).toBeGreaterThan(loose.decide.threshold as number);
    expect(strict.decide.partialMargin as number).toBeGreaterThan(
      loose.decide.partialMargin as number,
    );
    expect(strict.decide.smoothing).toBe(2);
  });

  it('suma la latencia medida y la manual', () => {
    const profile = { ...newProfile('a', 'Casa', 0), latencyMs: 80, latencyOffsetMs: -15 };
    expect(tuningFromProfile(profile).latencyMs).toBe(65);
  });

  it('nivel: ganancia para llegar a la mitad del rango y aviso de saturación', () => {
    expect(measureLevel([{ peak: 0.1, sounding: true }]).gain).toBeCloseTo(5);
    expect(measureLevel([{ peak: 0.99, sounding: true }]).clipping).toBe(true);
    expect(measureLevel([{ peak: 0.004, sounding: true }]).tooQuiet).toBe(true);
    // El pico medido ya lleva la ganancia aplicada.
    expect(measureLevel([{ peak: 0.5, sounding: true }], 2).gain).toBeCloseTo(2);
  });

  it('afinación: mediana de los cents del La', () => {
    const frames = [12, 14, 13, 40, 13, 12].map((cents) => ({
      dominant: 69,
      dominantCents: cents,
      sounding: true,
    }));
    const result = measureTuning(frames);
    expect(result?.cents).toBe(13);
    expect(result?.a4Hz).toBeCloseTo(443.3, 1);
    expect(measureTuning(frames.slice(0, 3))).toBeNull();
  });

  it('latencia: mediana del retraso entre cada clic y su ataque', () => {
    const clicks = [0, 667, 1333, 2000, 2667, 3333];
    const onsets = [70, 750, 1400, 2075, 2740, 3410];
    expect(measureLatency(clicks, onsets)).toEqual({ latencyMs: 75, matched: 6 });
    expect(measureLatency(clicks, [70])).toBeNull();
  });
});

describe('ProfilesState', () => {
  let db: PianoLabDB;
  let configured: unknown[];
  let activeId: string | null;
  let state: ProfilesState;
  let ids: number;

  beforeEach(async () => {
    db = new PianoLabDB(`perfiles-${Math.random()}`);
    configured = [];
    activeId = null;
    ids = 0;
    state = new ProfilesState(
      createProfilesRepo(db),
      { configure: (tuning) => configured.push(tuning), setDevice: async () => {} },
      {
        activeId: () => activeId,
        setActiveId: async (id) => {
          activeId = id;
        },
        makeId: () => `p${++ids}`,
        now: () => 1000,
      },
    );
    await state.load();
  });

  afterEach(() => db.close());

  it('sin perfiles usa uno por defecto sin guardarlo y lo aplica', () => {
    expect(state.saved).toBe(false);
    expect(state.active.name).toBe('Mi piano');
    expect(configured).toHaveLength(1);
  });

  it('el primer cambio guarda el perfil por defecto y lo deja activo', async () => {
    await state.update({ sensitivity: 0.8 });
    expect(state.saved).toBe(true);
    expect(activeId).toBe(state.active.id);
    expect((await db.calibrationProfiles.toArray())[0]?.sensitivity).toBe(0.8);
  });

  it('crea, cambia, renombra y borra perfiles', async () => {
    await state.update({ a4Hz: 442 });
    const second = await state.create('Teclado digital');
    expect(state.active.id).toBe(second.id);
    await state.rename('Aula');
    expect(state.active.name).toBe('Aula');
    await state.select('p1');
    expect(state.active.a4Hz).toBe(442);
    await state.remove('p1');
    expect(state.list.map((profile) => profile.name)).toEqual(['Aula']);
    expect(activeId).toBe(second.id);
  });

  it('restablecer la calibración conserva el nombre y la personalización', async () => {
    await state.update({ a4Hz: 436, latencyMs: 90, calibrated: ['tuning'], sensitivity: 0.2 });
    await state.resetCalibration();
    expect(state.active).toMatchObject({
      a4Hz: 440,
      latencyMs: 0,
      calibrated: [],
      sensitivity: 0.2,
    });
    expect(state.active.name).toBe('Mi piano');
    expect(DEFAULT_PERSONALIZATION.sensitivity).toBe(0.5);
  });
});

describe('CalibrationWizard', () => {
  /** Temporizadores manuales: se disparan con `run`. */
  function timers() {
    let now = 10_000;
    const pending: { at: number; callback: () => void; handle: number }[] = [];
    let next = 1;
    return {
      now: () => now,
      setTimer: (callback: () => void, ms: number) => {
        const handle = next++;
        pending.push({ at: now + ms, callback, handle });
        return handle;
      },
      clearTimer: (handle: unknown) => {
        const index = pending.findIndex((timer) => timer.handle === handle);
        if (index >= 0) pending.splice(index, 1);
      },
      /** Avanza el reloj hasta `ms` más tarde disparando lo que venza. */
      advance(ms: number) {
        const target = now + ms;
        for (;;) {
          pending.sort((a, b) => a.at - b.at);
          const first = pending[0];
          if (!first || first.at > target) break;
          pending.shift();
          now = first.at;
          first.callback();
        }
        now = target;
      },
    };
  }

  const room = { reverb: 0.15, noiseDb: -66, highPassHz: 90, detuneCents: 18 };

  function chord(midis: readonly number[], seconds = 1.2) {
    return renderNotes(
      midis.map((midi) => ({ midi, at: 0.3, duration: seconds - 0.4, velocity: 0.8 })),
      seconds,
      room,
    );
  }

  async function setup(midiActive = false) {
    const clock = timers();
    const backend = new FakeMicBackend();
    const source = new MicInput(() => backend);
    let saved: Partial<CalibrationProfile> = {};
    const profile = newProfile('p1', 'Casa', 0);
    const midi = new SimulatedInput('midi');
    const clicks: number[] = [];
    const audio = new SilentAudioOut();
    audio.click = () => {
      clicks.push(clock.now());
    };
    const wizard = new CalibrationWizard({
      mic: source,
      audio,
      profile: () => ({ ...profile, ...saved }),
      save: async (patch) => {
        saved = { ...saved, ...patch };
      },
      midi: { active: () => midiActive, subscribe: (listener) => midi.subscribe(listener) },
      ...clock,
    });
    // El reloj de la captura va con el de la app: el instante 0 s es el 0 ms.
    const play = (signal: Float32Array, atMs = clock.now()) => backend.play(signal, atMs / 1000);
    await wizard.begin();
    return { wizard, backend, clock, play, clicks, midi, saved: () => saved };
  }

  it('recorre los seis pasos y guarda lo medido en el perfil', async () => {
    const { wizard, clock, play, clicks, saved } = await setup();
    expect(wizard.open).toBe(true);
    expect(wizard.devices).toHaveLength(2);

    await wizard.measure();
    expect(wizard.phase).toBe('done');
    await wizard.next();

    // Silencio
    await wizard.measure();
    play(renderNotes([], 3, room));
    clock.advance(3000);
    expect(wizard.phase).toBe('done');
    await wizard.next();

    // Nivel
    await wizard.measure();
    play(chord([48, 60, 64, 67]));
    clock.advance(1500);
    expect(wizard.phase).toBe('done');
    expect(wizard.draft.gain as number).toBeGreaterThan(0.5);
    await wizard.next();

    // Afinación: La4 en un piano 18 cents alto.
    await wizard.measure();
    play(chord([69], 1.5));
    clock.advance(1600);
    expect(wizard.phase).toBe('done');
    expect(wizard.draft.a4Hz as number).toBeGreaterThan(443);
    expect(wizard.draft.a4Hz as number).toBeLessThan(446);
    await wizard.next();

    // Timbre: los cuatro acordes guiados.
    await wizard.measure();
    const voicings = [
      [60, 64, 67],
      [45, 48, 52],
      [77, 81, 84],
      [55, 59, 62],
    ];
    expect(GUIDED_CHORDS).toHaveLength(voicings.length);
    for (const voicing of voicings) {
      play(chord(voicing));
      clock.advance(1300);
    }
    expect(wizard.phase).toBe('done');
    expect(wizard.draft.harmonics).toHaveLength(8);
    await wizard.next();

    // Latencia: el usuario toca 70 ms después de cada clic.
    await wizard.measure();
    const beat = 60_000 / LATENCY_BPM;
    for (let i = 0; i < 8; i++) {
      clock.advance(i === 0 ? 0 : beat);
      play(chord([60, 64, 67], 0.6), (clicks.at(-1) as number) + 70 - 300);
    }
    clock.advance(1200);
    expect(wizard.phase).toBe('done');
    expect(Math.abs((wizard.draft.latencyMs as number) - 70)).toBeLessThan(25);

    await wizard.next();
    expect(wizard.open).toBe(false);
    expect(saved().calibrated).toEqual([
      'device',
      'silence',
      'level',
      'tuning',
      'timbre',
      'latency',
    ]);
    expect(saved().noiseFloor).toHaveLength(128);
    expect(wizard.elapsedSeconds as number).toBeLessThan(120);
  });

  it('un paso sin sonido falla y se puede omitir', async () => {
    const { wizard, clock } = await setup();
    await wizard.next();
    await wizard.next();
    await wizard.measure();
    clock.advance(9000);
    expect(wizard.phase).toBe('failed');
    expect(wizard.message).toMatch(/No se oyó/);
    await wizard.next();
    expect(wizard.step).toBe('tuning');
  });

  it('con MIDI el timbre se aprende de lo que dice el teclado', async () => {
    const { wizard, clock, play, midi } = await setup(true);
    for (let i = 0; i < 4; i++) await wizard.next();
    expect(wizard.step).toBe('timbre');
    await wizard.measure();
    expect(wizard.midiTimbre).toBe(true);
    const voicings = [
      [60, 64, 67],
      [57, 60, 64],
      [53, 57, 60, 65],
      [55, 59, 62, 67],
      [52, 55, 59],
    ];
    for (const voicing of voicings) {
      const start = clock.now();
      voicing.forEach((note) => midi.noteOn(note, 0.8, start + 300));
      play(chord(voicing, 1.2), start);
      voicing.forEach((note) => midi.noteOff(note, start + 1100));
      clock.advance(1300);
    }
    clock.advance(12_000);
    expect(wizard.phase).toBe('done');
    expect(wizard.completed).toContain('timbre');
  });

  it('cancelar no guarda nada', async () => {
    const { wizard, saved } = await setup();
    await wizard.measure();
    wizard.cancel();
    expect(wizard.open).toBe(false);
    expect(saved()).toEqual({});
  });
});
