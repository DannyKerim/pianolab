import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ToneAudioOut } from '../../src/engines/audio-out/tone-audio-out';

interface Log {
  voice: string;
  note?: string;
  duration: number;
  time?: number;
  velocity?: number;
}

/** Tone.js mínimo con las voces de la banda: registra qué voz suena y a qué hora. */
function fakeTone() {
  const log: Log[] = [];
  const connections: [string, string][] = [];
  const volumes: { id: string; value: number }[] = [];
  let created = 0;
  const gates: { mute: boolean }[] = [];
  let failNext = false;
  const samplerFails = { value: false };
  const samplers: {
    id: string;
    baseUrl: string;
    urls: Record<string, string>;
    volume: number | undefined;
    attack: number | undefined;
    release: number | undefined;
    load: () => void;
  }[] = [];

  const synth = (name: string) =>
    class {
      id = `${name}${++created}`;
      constructor(..._args: unknown[]) {}
      connect(target: { id?: string }) {
        connections.push([this.id, target.id ?? '?']);
        return this;
      }
      triggerAttackRelease(note: string, duration: number, time?: number, velocity?: number) {
        if (failNext) {
          failNext = false;
          throw new RangeError('Start time must be strictly greater than previous start time');
        }
        log.push({ voice: name, note, duration, time, velocity });
      }
      triggerAttack() {}
      triggerRelease() {}
      releaseAll() {
        log.push({ voice: `${name}.releaseAll`, duration: 0 });
      }
      toDestination() {
        return this;
      }
    };
  const noise = (name: string) =>
    class {
      id = `${name}${++created}`;
      connect(target: { id?: string }) {
        connections.push([this.id, target.id ?? '?']);
        return this;
      }
      triggerAttackRelease(duration: number, time?: number, velocity?: number) {
        log.push({ voice: name, duration, time, velocity });
      }
    };
  class Volume {
    id = `volume${++created}`;
    mute = false;
    volume = {
      value: 0,
      rampTo: (value: number) => volumes.push({ id: this.id, value }),
    };
    constructor(value = 0) {
      this.volume.value = value;
      volumes.push({ id: this.id, value });
      gates.push(this);
    }
    connect(target: { id?: string }) {
      connections.push([this.id, target.id ?? '?']);
      return this;
    }
    toDestination() {
      connections.push([this.id, 'destination']);
      return this;
    }
  }
  const tone = {
    Context: class {},
    setContext: vi.fn(),
    getContext: () => ({ state: 'running', currentTime: 5 }),
    start: vi.fn(),
    immediate: () => 0,
    Frequency: (midi: number) => ({ toNote: () => `n${midi}` }),
    Synth: synth('synth'),
    PolySynth: class extends synth('poly') {
      constructor(voice: { name?: string }) {
        super();
        this.id = `poly-${voice === tone.MembraneSynth ? 'membrane' : 'synth'}${created}`;
      }
      override triggerAttackRelease(
        note: string,
        duration: number,
        time?: number,
        velocity?: number,
      ) {
        const kind = this.id.includes('membrane') ? 'kick' : 'poly';
        if (failNext) {
          failNext = false;
          throw new RangeError('orden');
        }
        log.push({
          voice: kind === 'kick' ? 'kick' : `${this.id}`,
          note,
          duration,
          time,
          velocity,
        });
      }
    },
    MembraneSynth: synth('membrane'),
    NoiseSynth: class extends noise('noise') {
      constructor(options: { noise?: unknown; volume?: number }) {
        super();
        this.id = `noise-${options.volume}`;
      }
      override triggerAttackRelease(duration: number, time?: number, velocity?: number) {
        log.push({ voice: this.id, duration, time, velocity });
      }
    },
    Filter: class {
      id = `filter${++created}`;
      constructor(..._args: unknown[]) {}
      connect(target: { id?: string }) {
        connections.push([this.id, target.id ?? '?']);
        return this;
      }
    },
    Volume,
    Sampler: class extends synth('sampler') {
      config: {
        urls?: Record<string, string>;
        baseUrl?: string;
        volume?: number;
        attack?: number;
        release?: number;
        onload?: () => void;
      };
      constructor(config: {
        urls?: Record<string, string>;
        baseUrl?: string;
        volume?: number;
        attack?: number;
        release?: number;
        onload?: () => void;
      }) {
        super();
        if (samplerFails.value && config.volume !== undefined) throw new Error('sin sampler');
        this.config = config;
        this.id = `sampler:${config.baseUrl ?? '?'}`;
        samplers.push({
          id: this.id,
          baseUrl: config.baseUrl ?? '',
          urls: config.urls ?? {},
          volume: config.volume,
          attack: config.attack,
          release: config.release,
          load: () => config.onload?.(),
        });
        // El piano del usuario carga solo; los instrumentos de la banda, cuando la prueba lo pida.
        if (config.volume === undefined) queueMicrotask(() => config.onload?.());
      }
      override triggerAttackRelease(
        note: string,
        duration: number,
        time?: number,
        velocity?: number,
      ) {
        log.push({ voice: this.id, note, duration, time, velocity });
      }
    },
  };
  return {
    samplerFails,
    samplers,
    tone: tone as never,
    log,
    connections,
    volumes,
    gates,
    failNext: () => (failNext = true),
  };
}

describe('ToneAudioOut: voces de la banda', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  async function ready() {
    const fake = fakeTone();
    const out = new ToneAudioOut({
      importTone: async () => fake.tone,
      bandBaseUrl: (folder) => `/band/${folder}/`,
    });
    await out.prepare();
    return { out, fake };
  }

  it('toca el bajo y el pad con su instante y su duración en el reloj del audio', async () => {
    const { out, fake } = await ready();
    out.schedule([
      { type: 'note', track: 'bass', at: 6, midi: 36, duration: 0.5, velocity: 0.8 },
      { type: 'note', track: 'pad', at: 6.5, midi: 60, duration: 2, velocity: 0.3 },
    ]);
    const played = fake.log.filter((entry) => entry.note);
    expect(played.map((entry) => [entry.note, entry.duration, entry.time, entry.velocity])).toEqual(
      [
        ['n36', 0.5, 6, 0.8],
        ['n60', 2, 6.5, 0.3],
      ],
    );
    expect(played[0]?.voice).not.toBe(played[1]?.voice);
  });

  it('el bombo, la caja y el hi-hat son voces distintas y la caja no suena como el hi-hat', async () => {
    const { out, fake } = await ready();
    out.schedule([
      { type: 'drum', at: 7, piece: 'kick', velocity: 1 },
      { type: 'drum', at: 7.5, piece: 'snare', velocity: 0.6 },
      { type: 'drum', at: 8, piece: 'hat', velocity: 0.3 },
    ]);
    expect(fake.log).toHaveLength(3);
    expect(fake.log.map((entry) => entry.time)).toEqual([7, 7.5, 8]);
    expect(new Set(fake.log.map((entry) => entry.voice)).size).toBe(3);
    expect(fake.log[1]?.duration).toBeGreaterThan(fake.log[2]?.duration as number);
  });

  it('las voces de la banda salen por el mismo bus que atenúa duck', async () => {
    const { out, fake } = await ready();
    out.schedule([{ type: 'note', track: 'bass', at: 6, midi: 36, duration: 0.5, velocity: 0.8 }]);
    const bus = fake.connections.find(([, target]) => target === 'destination')?.[0];
    expect(bus).toBeDefined();
    // gate (Volume de la banda) -> bus del piano
    const [gate] =
      fake.connections.find(([, target]) => target === bus && !target.startsWith('poly')) ?? [];
    expect(gate).toBeDefined();
  });

  it('el volumen por pista vale antes y después de crear las voces', async () => {
    const { out, fake } = await ready();
    out.setTrackVolume('bass', -6);
    out.schedule([{ type: 'drum', at: 7, piece: 'kick', velocity: 1 }]);
    const bassVolume = fake.volumes.find((entry) => entry.value === -6);
    expect(bassVolume).toBeDefined();
    const before = fake.volumes.length;
    out.setTrackVolume('drums', -12);
    out.setTrackVolume('pad', -3);
    expect(fake.volumes.slice(before).map((entry) => entry.value)).toEqual([-12, -3]);
  });

  it('cancelar corta las voces, silencia lo ya programado y lo devuelve poco después', async () => {
    const { out, fake } = await ready();
    out.schedule([{ type: 'note', track: 'pad', at: 6, midi: 60, duration: 2, velocity: 0.3 }]);
    const gate = fake.gates[1] as { mute: boolean };
    out.cancelScheduled();
    expect(
      fake.log.filter((entry) => entry.voice.endsWith('.releaseAll')).length,
    ).toBeGreaterThanOrEqual(2);
    expect(gate.mute).toBe(true);
    vi.advanceTimersByTime(200);
    expect(gate.mute).toBe(false);
    out.cancelScheduled();
    out.cancelScheduled();
    vi.advanceTimersByTime(200);
    expect(gate.mute).toBe(false);
  });

  it('cancelar antes de que haya banda no falla', async () => {
    const { out } = await ready();
    expect(() => out.cancelScheduled()).not.toThrow();
  });

  it('un error de Tone con un instante atrasado no corta el resto de la programación', async () => {
    const { out, fake } = await ready();
    fake.failNext();
    expect(() =>
      out.schedule([
        { type: 'note', track: 'bass', at: 6, midi: 36, duration: 0.5, velocity: 0.8 },
        { type: 'note', track: 'bass', at: 6.5, midi: 38, duration: 0.5, velocity: 0.8 },
      ]),
    ).not.toThrow();
    expect(fake.log.filter((entry) => entry.note)).toHaveLength(1);
  });

  const bandSamplers = (fake: Awaited<ReturnType<typeof ready>>['fake']) =>
    fake.samplers.filter((sampler) => sampler.baseUrl.startsWith('/band/'));
  const note = (track: 'bass' | 'pad', midi: number, at = 6) =>
    ({ type: 'note', track, at, midi, duration: 0.5, velocity: 0.8 }) as const;

  it('por defecto el bajo y el acorde son sonidos de síntesis, sin bajar ninguna muestra', async () => {
    const { out, fake } = await ready();
    out.schedule([note('bass', 36), note('pad', 60)]);
    expect(bandSamplers(fake)).toEqual([]);
    expect(fake.log.filter((entry) => entry.note)).toHaveLength(2);
  });

  it('el sub y la nota corta del reggaetón son de síntesis y no bajan muestras', async () => {
    const { out, fake } = await ready();
    out.setBandSound({ bass: 'sub', pad: 'stab' });
    expect(bandSamplers(fake)).toEqual([]);
    out.schedule([note('bass', 36), note('pad', 60)]);
    expect(
      fake.log.filter((entry) => entry.note).every((entry) => entry.voice.startsWith('poly')),
    ).toBe(true);
  });

  it('elegir los instrumentos baja sus muestras ya, cada uno de su carpeta, con su nivel', async () => {
    const { out, fake } = await ready();
    out.setBandSound({ bass: 'contrabass', pad: 'violin' });
    const loaded = bandSamplers(fake);
    expect(loaded.map((sampler) => sampler.baseUrl)).toEqual([
      '/band/contrabass/',
      '/band/violin/',
    ]);
    expect(Object.keys(loaded[0]?.urls ?? {})).toEqual([
      'A#1',
      'C2',
      'E2',
      'G#2',
      'C#3',
      'E3',
      'G#3',
      'B3',
    ]);
    expect(loaded[0]?.urls['G#2']).toBe('Gs2.mp3');
    expect(loaded.map((sampler) => sampler.volume)).toEqual([-21, -15]);
    expect(loaded[1]?.attack).toBeGreaterThan(0.1);
    out.setBandSound({ bass: 'contrabass', pad: 'violin' });
    expect(bandSamplers(fake)).toHaveLength(2);
  });

  it('mientras bajan suena la reserva de síntesis y al cargar pasa al instrumento', async () => {
    const { out, fake } = await ready();
    out.setBandSound({ bass: 'electric', pad: 'organ' });
    out.schedule([note('bass', 40, 6)]);
    expect(fake.log.at(-1)?.voice).toMatch(/^poly/);
    bandSamplers(fake)[0]?.load();
    out.schedule([note('bass', 40, 7)]);
    expect(fake.log.at(-1)).toMatchObject({
      voice: 'sampler:/band/bass-electric/',
      note: 'n40',
      time: 7,
    });
  });

  it('el bajo y el acorde pasan por sus propios volúmenes, que siguen al volumen por pista', async () => {
    const { out, fake } = await ready();
    out.setBandSound({ bass: 'contrabass', pad: 'guitar' });
    const [bass, pad] = bandSamplers(fake);
    const target = (id: string | undefined) => fake.connections.find(([from]) => from === id)?.[1];
    expect(target(bass?.id)).toBeDefined();
    expect(target(pad?.id)).toBeDefined();
    expect(target(bass?.id)).not.toBe(target(pad?.id));
    const before = fake.volumes.length;
    out.setTrackVolume('bass', -9);
    expect(fake.volumes.slice(before).map((entry) => entry.value)).toEqual([-9]);
  });

  it('cada instrumento toca dentro de su registro: las notas que no caben pasan de octava', async () => {
    const { out, fake } = await ready();
    out.setBandSound({ bass: 'contrabass', pad: 'violin' });
    for (const sampler of bandSamplers(fake)) sampler.load();
    // El violín no baja de Sol3 (55): un Do3 (48) sube una octava.
    out.schedule([note('pad', 48), note('pad', 64, 6.5), note('bass', 36, 7)]);
    const played = fake.log.filter((entry) => entry.note);
    expect(played.map((entry) => entry.note)).toEqual(['n60', 'n64', 'n36']);
  });

  it('cambiar de estilo cambia de instrumento y deja el anterior listo por si se vuelve', async () => {
    const { out, fake } = await ready();
    out.setBandSound({ bass: 'contrabass', pad: 'violin' });
    out.setBandSound({ bass: 'electric', pad: 'organ' });
    expect(bandSamplers(fake).map((sampler) => sampler.baseUrl)).toEqual([
      '/band/contrabass/',
      '/band/violin/',
      '/band/bass-electric/',
      '/band/organ/',
    ]);
    for (const sampler of bandSamplers(fake)) sampler.load();
    out.schedule([note('bass', 40)]);
    expect(fake.log.at(-1)?.voice).toBe('sampler:/band/bass-electric/');
    out.setBandSound({ bass: 'contrabass', pad: 'violin' });
    expect(bandSamplers(fake)).toHaveLength(4);
    out.schedule([note('bass', 40, 8)]);
    expect(fake.log.at(-1)?.voice).toBe('sampler:/band/contrabass/');
  });

  it('cancelar corta también los instrumentos de muestras', async () => {
    const { out, fake } = await ready();
    out.setBandSound({ bass: 'contrabass', pad: 'violin' });
    out.cancelScheduled();
    const released = fake.log
      .filter((entry) => entry.voice.endsWith('.releaseAll'))
      .map((entry) => entry.voice);
    // Los dos instrumentos de muestras (aparte de las voces de síntesis y el bombo).
    expect(released.filter((voice) => voice === 'sampler.releaseAll')).toHaveLength(2);
  });

  it('si un instrumento no se puede crear, suena la reserva y nada falla', async () => {
    const { out, fake } = await ready();
    fake.samplerFails.value = true;
    expect(() => out.setBandSound({ bass: 'contrabass', pad: 'violin' })).not.toThrow();
    out.schedule([note('bass', 40), note('pad', 60)]);
    expect(
      fake.log.filter((entry) => entry.note).every((entry) => entry.voice.startsWith('poly')),
    ).toBe(true);
  });

  it('elegir los instrumentos antes de preparar Tone se aplica al preparar', async () => {
    const fake = fakeTone();
    const out = new ToneAudioOut({
      importTone: async () => fake.tone,
      bandBaseUrl: (f) => `/band/${f}/`,
    });
    out.setBandSound({ bass: 'electric', pad: 'organ' });
    expect(fake.samplers).toEqual([]);
    await out.prepare();
    out.schedule([note('bass', 40)]);
    expect(bandSamplers(fake).map((sampler) => sampler.baseUrl)).toEqual([
      '/band/bass-electric/',
      '/band/organ/',
    ]);
  });
});
