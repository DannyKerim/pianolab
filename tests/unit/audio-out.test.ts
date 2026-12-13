import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ARPEGGIO_STEP, CHORD_DURATION, planChord } from '../../src/engines/audio-out/plan';
import { SilentAudioOut } from '../../src/engines/audio-out/silent-audio-out';
import { sampleUrls, samplesBaseUrl } from '../../src/engines/audio-out/samples';
import {
  DUCK_DB,
  KEEP_AWAKE_DB,
  KEEP_AWAKE_HZ,
  KEEP_AWAKE_IDLE_MS,
  ToneAudioOut,
} from '../../src/engines/audio-out/tone-audio-out';

describe('planChord', () => {
  it('ataca todas las notas a la vez en bloque', () => {
    const plan = planChord([67, 60, 64]);
    expect(plan.map((note) => note.midi)).toEqual([60, 64, 67]);
    expect(plan.every((note) => note.delay === 0 && note.duration === CHORD_DURATION)).toBe(true);
  });

  it('sube de grave a agudo en arpegio y todas terminan a la vez', () => {
    const plan = planChord([67, 60, 64], 'arpeggio');
    expect(plan.map((note) => note.delay)).toEqual([0, ARPEGGIO_STEP, ARPEGGIO_STEP * 2]);
    for (const note of plan) expect(note.delay + note.duration).toBeCloseTo(CHORD_DURATION);
  });
});

describe('samples', () => {
  it('mapea 17 archivos a notas con sostenido', () => {
    const urls = sampleUrls();
    expect(Object.keys(urls)).toHaveLength(17);
    expect(urls['D#4']).toBe('Ds4.mp3');
    expect(urls['F#2']).toBe('Fs2.mp3');
    expect(urls['C6']).toBe('C6.mp3');
  });

  it('cuelga de la base de la app', () => {
    expect(samplesBaseUrl('/pianolab/')).toBe('/pianolab/samples/piano/');
  });
});

describe('ToneAudioOut: salida despierta', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  async function ready() {
    const fake = fakeTone();
    const out = new ToneAudioOut({ importTone: async () => fake.tone, baseUrl: '/x/' });
    await out.prepare();
    return { out, fake };
  }

  /** Deja que se resuelva el desbloqueo del contexto (`tone.start()` es asíncrono). */
  const settle = () => vi.advanceTimersByTimeAsync(0);

  it('arranca un tono inaudible con la primera nota, cuando el contexto ya suena', async () => {
    const { out, fake } = await ready();
    out.noteOn(60);
    await settle();
    expect(fake.awake.created).toEqual([
      { frequency: KEEP_AWAKE_HZ, volume: KEEP_AWAKE_DB.normal },
    ]);
    expect(fake.awake.started).toBe(1);
  });

  it('los niveles superan el umbral de silencio y el normal sigue siendo casi inaudible', () => {
    // La potencia de una sinusoide es 3 dB menor que su amplitud; el umbral de silencio ronda los -72 dBFS.
    const power = (amplitudeDb: number) => amplitudeDb - 3;
    expect(power(KEEP_AWAKE_DB.normal)).toBeGreaterThan(-72 + 6);
    expect(power(KEEP_AWAKE_DB.alto)).toBeGreaterThan(power(KEEP_AWAKE_DB.normal) + 6);
    expect(KEEP_AWAKE_DB.alto).toBeLessThanOrEqual(-40);
    expect(KEEP_AWAKE_HZ).toBeLessThanOrEqual(40);
  });

  it('cambiar el nivel en marcha ajusta el tono que suena', async () => {
    const { out, fake } = await ready();
    out.noteOn(60);
    await settle();
    out.keepAwake(true, 'alto');
    expect(fake.awake.created).toHaveLength(1);
    expect(fake.awake.volumes).toEqual([KEEP_AWAKE_DB.alto]);
    out.keepAwake(true, 'normal');
    expect(fake.awake.volumes).toEqual([KEEP_AWAKE_DB.alto, KEEP_AWAKE_DB.normal]);
  });

  it('un tono creado después ya sale al nivel elegido', async () => {
    const { out, fake } = await ready();
    out.keepAwake(true, 'alto');
    out.noteOn(60);
    await settle();
    expect(fake.awake.created[0]?.volume).toBe(KEEP_AWAKE_DB.alto);
  });

  it('con un solo tono para todas las notas siguientes', async () => {
    const { out, fake } = await ready();
    out.noteOn(60);
    await settle();
    out.noteOn(62);
    out.playChord([60, 64, 67]);
    out.click();
    out.schedule([{ type: 'click', at: 13, accent: true }]);
    expect(fake.awake.started).toBe(1);
  });

  it('se apaga tras 5 minutos sin actividad y vuelve con la siguiente nota', async () => {
    const { out, fake } = await ready();
    out.noteOn(60);
    await settle();
    vi.advanceTimersByTime(KEEP_AWAKE_IDLE_MS - 1000);
    expect(fake.awake.stopped).toBe(0);
    vi.advanceTimersByTime(1000);
    expect(fake.awake.stopped).toBe(1);
    expect(fake.awake.disposed).toBe(1);
    out.noteOn(62);
    expect(fake.awake.started).toBe(2);
  });

  it('cada nota renueva el plazo', async () => {
    const { out, fake } = await ready();
    out.noteOn(60);
    await settle();
    vi.advanceTimersByTime(KEEP_AWAKE_IDLE_MS - 1000);
    out.noteOn(62);
    vi.advanceTimersByTime(KEEP_AWAKE_IDLE_MS - 1000);
    expect(fake.awake.stopped).toBe(0);
    vi.advanceTimersByTime(1000);
    expect(fake.awake.stopped).toBe(1);
  });

  it('un gesto en la página lo arranca y lo renueva', async () => {
    const { out, fake } = await ready();
    out.noteOn(60);
    await settle();
    vi.advanceTimersByTime(KEEP_AWAKE_IDLE_MS + 1);
    expect(fake.awake.stopped).toBe(1);
    document.dispatchEvent(new Event('pointerdown'));
    expect(fake.awake.started).toBe(2);
    vi.advanceTimersByTime(KEEP_AWAKE_IDLE_MS - 1000);
    document.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyA' }));
    vi.advanceTimersByTime(KEEP_AWAKE_IDLE_MS - 1000);
    expect(fake.awake.stopped).toBe(1);
  });

  it('se apaga al ocultarse la pestaña', async () => {
    const { out, fake } = await ready();
    out.noteOn(60);
    await settle();
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
    expect(fake.awake.stopped).toBe(1);
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
  });

  it('keepAwake(false) lo apaga y no vuelve hasta activarlo', async () => {
    const { out, fake } = await ready();
    out.noteOn(60);
    await settle();
    out.keepAwake(false);
    expect(fake.awake.stopped).toBe(1);
    out.noteOn(62);
    document.dispatchEvent(new Event('pointerdown'));
    expect(fake.awake.started).toBe(1);
    out.keepAwake(true);
    expect(fake.awake.started).toBe(2);
  });

  it('desactivado antes del primer sonido, nunca arranca', async () => {
    const { out, fake } = await ready();
    out.keepAwake(false);
    out.noteOn(60);
    await settle();
    expect(fake.awake.created).toEqual([]);
  });

  it('un fallo del tono no impide que suene el piano', async () => {
    const { out, fake } = await ready();
    fake.awake.fail = true;
    out.noteOn(60);
    await settle();
    expect(() => out.playNote(62)).not.toThrow();
    expect(fake.played.some((entry) => entry.note === 'n62')).toBe(true);
    fake.awake.fail = false;
    out.playNote(64);
    expect(fake.awake.started).toBe(1);
  });
});

describe('SilentAudioOut programado', () => {
  it('guarda lo programado, el volumen por pista y el reloj manual', () => {
    const out = new SilentAudioOut();
    out.time = 3;
    out.schedule([{ type: 'click', at: 3.5, accent: true }]);
    out.setTrackVolume('bass', -6);
    out.cancelScheduled();
    expect(out.audioTime()).toBe(3);
    expect(out.scheduled).toEqual([{ type: 'click', at: 3.5, accent: true }]);
    expect(out.volumes).toEqual({ bass: -6 });
    expect(out.calls).toEqual([{ type: 'cancelScheduled' }]);
  });
});

describe('SilentAudioOut', () => {
  it('registra las llamadas y avisa del estado', async () => {
    const out = new SilentAudioOut();
    const listener = vi.fn();
    out.subscribe(listener);
    await out.load();
    out.playChord([60, 64, 67], 'arpeggio');
    out.click(true);
    out.stop();
    expect(listener).toHaveBeenCalledWith('ready');
    expect(out.calls).toEqual([
      { type: 'load' },
      { type: 'playChord', midis: [60, 64, 67], mode: 'arpeggio' },
      { type: 'click', accent: true },
      { type: 'stop' },
    ]);
  });
});

/** Tone.js mínimo: registra lo que se toca y deja decidir si los samples cargan. */
function fakeTone(options: { samplesFail?: boolean } = {}) {
  const played: {
    voice: string;
    event: string;
    note: string;
    duration?: number;
    time?: number;
  }[] = [];
  const voice = (name: string) =>
    class {
      onload?: () => void;
      onerror?: (error: Error) => void;
      constructor(config: { onload?: () => void; onerror?: (error: Error) => void } = {}) {
        this.onload = config.onload;
        this.onerror = config.onerror;
        if (name === 'sampler') {
          queueMicrotask(() =>
            options.samplesFail ? this.onerror?.(new Error('404')) : this.onload?.(),
          );
        }
      }
      toDestination() {
        return this;
      }
      connect() {
        return this;
      }
      triggerAttack(note: string) {
        played.push({ voice: name, event: 'on', note });
      }
      triggerRelease(note: string) {
        played.push({ voice: name, event: 'off', note });
      }
      triggerAttackRelease(note: string, duration: number, time?: number) {
        played.push({ voice: name, event: 'play', note, duration, time });
      }
      releaseAll() {
        played.push({ voice: name, event: 'releaseAll', note: '' });
      }
    };

  const state = {
    context: 'suspended',
    started: 0,
    latencyHint: undefined as unknown,
    currentTime: 12.5,
  };
  const ducks: number[] = [];
  const levels: number[] = [];
  const awake = {
    created: [] as { frequency: number; volume: number }[],
    volumes: [] as number[],
    started: 0,
    stopped: 0,
    disposed: 0,
    fail: false,
  };
  const tone = {
    Context: class {
      constructor(config: { latencyHint: unknown }) {
        state.latencyHint = config.latencyHint;
      }
    },
    setContext: vi.fn(),
    getContext: () => ({ state: state.context, currentTime: state.currentTime }),
    start: vi.fn(async () => {
      state.started++;
      state.context = 'running';
    }),
    immediate: () => 0,
    Frequency: (midi: number) => ({ toNote: () => `n${midi}` }),
    Oscillator: class {
      constructor(config: { frequency: number; volume: number }) {
        if (awake.fail) throw new Error('sin oscilador');
        awake.created.push({ frequency: config.frequency, volume: config.volume });
      }
      get volume() {
        return {
          get value() {
            return 0;
          },
          set value(db: number) {
            awake.volumes.push(db);
          },
        };
      }
      toDestination() {
        return this;
      }
      start() {
        awake.started++;
      }
      stop() {
        awake.stopped++;
      }
      dispose() {
        awake.disposed++;
      }
    },
    Synth: voice('click'),
    PolySynth: voice('synth'),
    Sampler: voice('sampler'),
    Volume: class {
      volume = {
        value: 0,
        rampTo: (value: number) => {
          ducks.push(value);
          levels.push(value);
        },
      };
      toDestination() {
        return this;
      }
    },
  };
  return { tone: tone as never, played, state, ducks, levels, awake };
}

describe('ToneAudioOut', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  async function ready(fake = fakeTone()) {
    const out = new ToneAudioOut({ importTone: async () => fake.tone, baseUrl: '/x/' });
    await out.prepare();
    return { out, fake };
  }

  it('el clic del metrónomo suena con su propio sintetizador y acentúa el primer pulso', async () => {
    const { out, fake } = await ready();
    out.click(true);
    out.click();
    const clicks = fake.played.filter((entry) => entry.voice === 'click');
    expect(clicks.map((entry) => entry.note)).toEqual(['C6', 'G5']);
    expect(clicks.every((entry) => entry.duration !== undefined && entry.duration < 0.1)).toBe(
      true,
    );
  });

  it('programa los clics en el reloj del audio y da la hora del contexto', async () => {
    const { out, fake } = await ready();
    expect(out.audioTime()).toBe(12.5);
    out.schedule([
      { type: 'click', at: 13, accent: true },
      { type: 'click', at: 13.6, accent: false },
    ]);
    const clicks = fake.played.filter((entry) => entry.voice === 'click');
    expect(clicks.map((entry) => [entry.note, entry.time])).toEqual([
      ['C6', 13],
      ['G5', 13.6],
    ]);
  });

  it('el volumen del clic se ajusta aparte y el clic no se atenúa con duck', async () => {
    const { out, fake } = await ready();
    out.schedule([{ type: 'click', at: 13, accent: false }]);
    out.setTrackVolume('click', -9);
    out.duck(true);
    expect(fake.levels).toEqual([-9, -12]);
  });

  it('sin módulo no hay hora ni programación', () => {
    const fake = fakeTone();
    const out = new ToneAudioOut({ importTone: async () => fake.tone });
    expect(out.audioTime()).toBeNull();
    out.schedule([{ type: 'click', at: 1, accent: false }]);
    expect(fake.played).toEqual([]);
  });

  it('el clic antes de preparar el módulo se ignora', () => {
    const fake = fakeTone();
    const out = new ToneAudioOut({ importTone: async () => fake.tone });
    out.click();
    expect(fake.played).toEqual([]);
  });

  it('un acorde pedido antes de preparar el módulo suena en cuanto está listo, no se pierde', async () => {
    const fake = fakeTone();
    const out = new ToneAudioOut({ importTone: async () => fake.tone });
    out.playChord([60, 64, 67]);
    expect(fake.played).toEqual([]);
    await vi.waitFor(() =>
      expect(fake.played.filter((entry) => entry.event === 'play')).toHaveLength(3),
    );
  });

  it('no toca nada antes de preparar el módulo y no falla', () => {
    const fake = fakeTone();
    const out = new ToneAudioOut({ importTone: async () => fake.tone });
    out.noteOn(60);
    out.playChord([60, 64, 67]);
    expect(fake.played).toEqual([]);
    expect(out.status).toBe('idle');
  });

  it('crea el contexto con latencia interactiva', async () => {
    const { fake } = await ready();
    expect(fake.state.latencyHint).toBe('interactive');
  });

  it('suena con el sintetizador mientras cargan los samples y luego con el piano', async () => {
    const { out, fake } = await ready();
    const states: string[] = [];
    out.subscribe((status) => states.push(status));

    out.playNote(60);
    expect(fake.played.at(-1)).toMatchObject({ voice: 'synth', event: 'play', note: 'n60' });

    await out.load();
    expect(states).toEqual(['loading', 'ready']);

    out.playNote(62);
    expect(fake.played.at(-1)).toMatchObject({ voice: 'sampler', event: 'play', note: 'n62' });
  });

  it('desbloquea el contexto en el primer gesto', async () => {
    const { out, fake } = await ready();
    out.noteOn(60);
    expect(fake.state.started).toBe(1);
    out.noteOn(62);
    expect(fake.state.started).toBe(1);
  });

  it('mantiene la nota hasta soltarla, en la misma voz', async () => {
    const { out, fake } = await ready();
    out.noteOn(60);
    await out.load();
    out.noteOff(60);
    const [on, off] = [
      fake.played.find((p) => p.event === 'on'),
      fake.played.filter((p) => p.event === 'off').at(-1),
    ];
    expect(on?.voice).toBe('synth');
    expect(off).toMatchObject({ voice: 'synth', note: 'n60' });
  });

  it('el arpegio se programa por tiempo y stop lo cancela', async () => {
    const { out, fake } = await ready();
    await out.load();
    out.playChord([60, 64, 67], 'arpeggio');
    expect(fake.played.filter((p) => p.event === 'play')).toHaveLength(1);
    vi.advanceTimersByTime(ARPEGGIO_STEP * 1000 + 5);
    expect(fake.played.filter((p) => p.event === 'play')).toHaveLength(2);
    out.stop();
    vi.advanceTimersByTime(2000);
    expect(fake.played.filter((p) => p.event === 'play')).toHaveLength(2);
  });

  it('se queda con el sintetizador si los samples fallan y permite reintentar', async () => {
    const { out, fake } = await ready(fakeTone({ samplesFail: true }));
    await out.load();
    expect(out.status).toBe('fallback');
    out.playNote(60);
    expect(fake.played.at(-1)?.voice).toBe('synth');
    await out.load();
    expect(out.status).toBe('fallback');
  });

  it('duck baja el bus del piano y lo devuelve, sin tocar el metrónomo', async () => {
    const { out, fake } = await ready();
    out.duck(true);
    out.duck(false);
    expect(fake.ducks).toEqual([DUCK_DB, 0]);
    out.click();
    expect(fake.played.at(-1)?.voice).toBe('click');
  });
});
