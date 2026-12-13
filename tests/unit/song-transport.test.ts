import { describe, expect, it } from 'vitest';
import type { BandEvent } from '../../src/core/song';
import { Timeline } from '../../src/core/song';
import { SilentAudioOut } from '../../src/engines/audio-out';
import {
  LOOKAHEAD_S,
  START_DELAY_S,
  SongTransport,
  type BeatInfo,
  type TransportConfig,
} from '../../src/engines/band';

/** Audio de mentira con reloj manual y un temporizador que se acciona a mano. */
function bench(config: Partial<TransportConfig> = {}) {
  const out = new SilentAudioOut();
  out.time = 100;
  let pump: (() => void) | null = null;
  const beats: { info: BeatInfo; heardAt: number }[] = [];
  const stops: string[] = [];
  const lateEvents: number[] = [];
  const schedule = out.schedule.bind(out);
  out.schedule = (events) => {
    for (const event of events) if (event.at < (out.time as number)) lateEvents.push(event.at);
    schedule(events);
  };
  const transport = new SongTransport(
    out,
    {
      onbeat: (info) => beats.push({ info, heardAt: out.time as number }),
      onstop: (reason) => stops.push(reason),
    },
    {
      setInterval: (callback) => {
        pump = callback;
        return 1;
      },
      clearInterval: () => {
        pump = null;
      },
    },
  );
  const base: TransportConfig = {
    bpm: 100,
    beatsPerBar: 4,
    countInBeats: 4,
    totalBeats: 16,
    loop: null,
    metronome: true,
    band: null,
    ...config,
  };
  return {
    out,
    transport,
    beats,
    stops,
    lateEvents,
    base,
    start: (extra: Partial<TransportConfig> = {}) => transport.start({ ...base, ...extra }),
    advance(seconds: number) {
      (out.time as number) += seconds;
      pump?.();
    },
    clicks: () => out.scheduled.flatMap((event) => (event.type === 'click' ? [event] : [])),
  };
}

/** Generador pseudoaleatorio con semilla, para retrasos del temporizador repetibles. */
function seeded(seed: number) {
  let state = seed;
  return () => (state = (state * 1103515245 + 12345) % 2147483648) / 2147483648;
}

describe('SongTransport', () => {
  it('no arranca sin reloj de audio', () => {
    const b = bench();
    b.out.time = null;
    b.start();
    expect(b.transport.playing).toBe(false);
    expect(b.out.scheduled).toEqual([]);
  });

  it('el primer clic cae tras el margen de arranque, que cubre lo ya programado', () => {
    expect(START_DELAY_S).toBeGreaterThan(LOOKAHEAD_S);
    const b = bench();
    b.start();
    b.advance(0.06);
    expect(b.clicks()[0]?.at).toBeCloseTo(100 + START_DELAY_S, 12);
  });

  it('programa solo la anticipación y no todo de golpe', () => {
    const b = bench();
    b.start();
    // A 100 BPM un pulso son 0,6 s: con 150 ms de anticipación solo entra el primero.
    expect(b.clicks()).toHaveLength(0);
    b.advance(0.06);
    expect(b.clicks()).toHaveLength(1);
    b.advance(0.5);
    expect(b.clicks()).toHaveLength(1);
    b.advance(0.1);
    expect(b.clicks()).toHaveLength(2);
  });

  it('acentúa el primer pulso de cada compás, también en la cuenta previa', () => {
    const b = bench({ totalBeats: 8 });
    b.start();
    for (let step = 0; step < 400; step++) b.advance(0.05);
    expect(b.clicks().map((click) => click.accent)).toEqual([
      ...[true, false, false, false],
      ...[true, false, false, false, true, false, false, false],
    ]);
    expect(b.beats.map((beat) => beat.info.countIn)).toEqual([
      1,
      2,
      3,
      4,
      null,
      null,
      null,
      null,
      null,
      null,
      null,
      null,
    ]);
    expect(b.beats.slice(4).map((beat) => beat.info.songBeat)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
  });

  it('sin cuenta previa empieza directamente en la canción', () => {
    const b = bench({ countInBeats: 0, totalBeats: 4 });
    b.start();
    for (let step = 0; step < 100; step++) b.advance(0.05);
    expect(b.beats[0]?.info).toMatchObject({ songBeat: 0, countIn: null });
    expect(b.clicks()[0]?.accent).toBe(true);
  });

  it('termina al acabar la canción, avisa y corta lo programado', () => {
    const b = bench({ totalBeats: 4 });
    b.start();
    for (let step = 0; step < 300; step++) b.advance(0.05);
    expect(b.stops).toEqual(['ended']);
    expect(b.transport.playing).toBe(false);
    expect(b.out.calls.filter((call) => call.type === 'cancelScheduled')).toHaveLength(1);
    expect(b.beats).toHaveLength(8);
  });

  it('stop corta lo programado y avisa una sola vez', () => {
    const b = bench();
    b.start();
    b.advance(0.3);
    b.transport.stop();
    b.transport.stop();
    expect(b.stops).toEqual(['stopped']);
    expect(b.out.calls.filter((call) => call.type === 'cancelScheduled')).toHaveLength(1);
    expect(b.transport.position()).toBeNull();
  });

  it('el metrónomo se puede apagar y encender en marcha', () => {
    const b = bench({ countInBeats: 0, totalBeats: 64 });
    b.start();
    b.advance(1);
    const before = b.clicks().length;
    b.transport.setMetronome(false);
    for (let step = 0; step < 100; step++) b.advance(0.05);
    expect(b.clicks()).toHaveLength(before);
    b.transport.setMetronome(true);
    for (let step = 0; step < 100; step++) b.advance(0.05);
    expect(b.clicks().length).toBeGreaterThan(before);
  });
});

describe('bucle', () => {
  it('repite sin hueco: los pulsos siguen a la misma distancia al volver', () => {
    const b = bench({ countInBeats: 0, totalBeats: 16, loop: { from: 4, to: 8 } });
    b.start({ from: 4 });
    for (let step = 0; step < 600; step++) b.advance(0.05);
    const songBeats = b.beats.map((beat) => beat.info.songBeat);
    expect(songBeats.slice(0, 10)).toEqual([4, 5, 6, 7, 4, 5, 6, 7, 4, 5]);
    const times = b.clicks().map((click) => click.at);
    for (let index = 1; index < times.length; index++) {
      expect((times[index] as number) - (times[index - 1] as number)).toBeCloseTo(0.6, 9);
    }
    expect(b.beats.map((beat) => beat.info.loops).slice(0, 9)).toEqual([0, 0, 0, 0, 1, 1, 1, 1, 2]);
  });

  it('un bucle puesto en marcha empieza a valer al llegar a su final', () => {
    const b = bench({ countInBeats: 0, totalBeats: 32 });
    b.start();
    for (let step = 0; step < 100; step++) b.advance(0.05);
    b.transport.setLoop({ from: 2, to: 6 });
    for (let step = 0; step < 300; step++) b.advance(0.05);
    const songBeats = b.beats.map((beat) => beat.info.songBeat as number);
    expect(Math.max(...songBeats)).toBeLessThan(10);
    expect(
      songBeats.some((beat, index) => index > 0 && beat < (songBeats[index - 1] as number)),
    ).toBe(true);
    b.transport.setLoop(null);
    for (let step = 0; step < 600; step++) b.advance(0.05);
    expect(b.stops).toEqual(['ended']);
  });

  it('ignora un bucle vacío o invertido', () => {
    const b = bench({ countInBeats: 0, totalBeats: 4, loop: { from: 3, to: 3 } });
    b.start();
    for (let step = 0; step < 200; step++) b.advance(0.05);
    expect(b.stops).toEqual(['ended']);
  });
});

describe('tempo', () => {
  it('un cambio de tempo vale desde el siguiente pulso, sin hueco ni solape', () => {
    const b = bench({ countInBeats: 0, totalBeats: 64 });
    b.start();
    for (let step = 0; step < 20; step++) b.advance(0.05);
    const scheduled = b.clicks().length;
    b.transport.setBpm(200);
    for (let step = 0; step < 200; step++) b.advance(0.05);
    const times = b.clicks().map((click) => click.at);
    const gaps = times.slice(1).map((time, index) => time - (times[index] as number));
    expect(gaps.slice(0, scheduled - 1).every((gap) => Math.abs(gap - 0.6) < 1e-9)).toBe(true);
    expect(gaps.slice(scheduled).every((gap) => Math.abs(gap - 0.3) < 1e-9)).toBe(true);
    expect(gaps[scheduled - 1]).toBeCloseTo(0.6, 9);
  });

  it('la rampa sube el tempo sin saltos y llega al de destino', () => {
    const b = bench({ countInBeats: 4, totalBeats: 64, bpm: 120, rampFromBpm: 60, rampBeats: 32 });
    b.start();
    for (let step = 0; step < 3000; step++) b.advance(0.02);
    const times = b.clicks().map((click) => click.at);
    const timeline = new Timeline(0, 100 + START_DELAY_S, 60).rampFrom(4, {
      toBpm: 120,
      beats: 32,
    });
    times.forEach((time, index) => expect(time).toBeCloseTo(timeline.timeAt(index), 9));
    const gaps = times.slice(1).map((time, index) => time - (times[index] as number));
    expect(gaps[0]).toBeCloseTo(1, 9);
    expect(gaps.at(-1)).toBeCloseTo(0.5, 9);
    for (let index = 1; index < gaps.length; index++) {
      expect(Math.abs((gaps[index] as number) - (gaps[index - 1] as number))).toBeLessThan(0.03);
    }
  });

  it('cambiar el tempo cancela la rampa', () => {
    const b = bench({ countInBeats: 0, totalBeats: 64, bpm: 120, rampFromBpm: 60, rampBeats: 64 });
    b.start();
    for (let step = 0; step < 100; step++) b.advance(0.05);
    b.transport.setBpm(90);
    for (let step = 0; step < 300; step++) b.advance(0.05);
    const times = b.clicks().map((click) => click.at);
    expect((times.at(-1) as number) - (times.at(-2) as number)).toBeCloseTo(60 / 90, 9);
  });
});

describe('banda', () => {
  const band: BandEvent[] = [
    { type: 'note', beat: 0, track: 'bass', midi: 36, beats: 2, velocity: 0.8 },
    { type: 'drum', beat: 0, piece: 'kick', velocity: 1 },
    { type: 'drum', beat: 0.5, piece: 'hat', velocity: 0.5 },
    { type: 'note', beat: 1, track: 'pad', midi: 60, beats: 3, velocity: 0.4 },
  ];

  it('reparte los sonidos por pulso y por fracción en el reloj del audio', () => {
    const b = bench({ countInBeats: 0, totalBeats: 4, band });
    b.start();
    for (let step = 0; step < 200; step++) b.advance(0.05);
    const start = 100 + START_DELAY_S;
    const events = b.out.scheduled.filter((event) => event.type !== 'click');
    const close = (value: number) => expect.closeTo(value, 9);
    expect(events).toEqual([
      {
        type: 'note',
        track: 'bass',
        at: close(start),
        midi: 36,
        duration: close(1.2),
        velocity: 0.8,
      },
      { type: 'drum', at: close(start), piece: 'kick', velocity: 1 },
      { type: 'drum', at: close(start + 0.3), piece: 'hat', velocity: 0.5 },
      {
        type: 'note',
        track: 'pad',
        at: close(start + 0.6),
        midi: 60,
        duration: close(1.8),
        velocity: 0.4,
      },
    ]);
  });

  it('la banda no suena en la cuenta previa', () => {
    const b = bench({ countInBeats: 4, totalBeats: 4, band });
    b.start();
    for (let step = 0; step < 200; step++) b.advance(0.05);
    const first = b.out.scheduled.find((event) => event.type !== 'click');
    expect(first?.at).toBeCloseTo(100 + START_DELAY_S + 4 * 0.6, 9);
  });

  it('en el bucle vuelve a tocar lo mismo en cada vuelta', () => {
    const b = bench({ countInBeats: 0, totalBeats: 4, band, loop: { from: 0, to: 4 } });
    b.start();
    for (let step = 0; step < 400; step++) b.advance(0.05);
    const kicks = b.out.scheduled.filter(
      (event) => event.type === 'drum' && event.piece === 'kick',
    );
    expect(kicks.length).toBeGreaterThanOrEqual(3);
    expect(kicks[1]?.at).toBeCloseTo((kicks[0]?.at as number) + 4 * 0.6, 9);
  });

  it('setBand cambia lo que se programa a partir de ahí', () => {
    const b = bench({ countInBeats: 0, totalBeats: 64, band: null });
    b.start();
    for (let step = 0; step < 20; step++) b.advance(0.05);
    expect(b.out.scheduled.filter((event) => event.type !== 'click')).toHaveLength(0);
    b.transport.setBand([{ type: 'drum', beat: 6, piece: 'snare', velocity: 1 }]);
    for (let step = 0; step < 200; step++) b.advance(0.05);
    expect(b.out.scheduled.filter((event) => event.type === 'drum')).toHaveLength(1);
  });
});

describe('sincronía en 5 minutos (ADR 0013)', () => {
  const bandEvents: BandEvent[] = Array.from({ length: 16 }, (_, bar) => [
    { type: 'drum', beat: bar * 4, piece: 'kick', velocity: 1 } as const,
    { type: 'note', beat: bar * 4 + 2, track: 'bass', midi: 40, beats: 1, velocity: 0.8 } as const,
  ]).flat();

  it('metrónomo, banda y posición siguen la línea ideal con un temporizador irregular', () => {
    const random = seeded(42);
    const b = bench({
      totalBeats: 64,
      countInBeats: 4,
      loop: { from: 0, to: 64 },
      band: bandEvents,
    });
    b.start();
    const startTime = 100 + START_DELAY_S;
    let drift = 0;
    let worstPosition = 0;
    // 5 minutos a 100 BPM; el temporizador despierta cada 16 ms más un retraso de hasta 90 ms.
    const end = 100 + 300;
    while ((b.out.time as number) < end) {
      b.advance(0.016 + random() * 0.09);
      const now = b.out.time as number;
      const position = b.transport.position();
      if (position !== null) {
        const beats = ((now - startTime) * 100) / 60 - 4;
        const ideal = ((beats % 64) + 64) % 64;
        const error = Math.abs(position - ideal);
        // Cerca del salto del bucle la fracción puede quedar en el pulso vecino.
        if (error < 32) worstPosition = Math.max(worstPosition, error);
      }
    }
    b.clicks().forEach((click, index) => {
      drift = Math.max(drift, Math.abs(click.at - (startTime + index * 0.6)));
    });
    expect(b.clicks().length).toBeGreaterThan(490);
    expect(drift).toBeLessThan(1e-9);
    // La banda cae en su pulso exacto, vuelta tras vuelta.
    const kicks = b.out.scheduled.filter((event) => event.type === 'drum');
    kicks.forEach((kick, index) => {
      const bar = index % 16;
      const lap = Math.floor(index / 16);
      expect(Math.abs(kick.at - (startTime + (4 + lap * 64 + bar * 4) * 0.6))).toBeLessThan(1e-9);
    });
    expect(worstPosition).toBeLessThan(1e-6);
    // Nada llegó tarde con retrasos del temporizador menores que la anticipación.
    expect(b.lateEvents).toEqual([]);
    // Los avisos del carril llegan en cuanto el reloj los alcanza: nunca antes, y tarde como mucho lo que tardó el temporizador.
    const delays = b.beats.map((beat) => beat.heardAt - beat.info.time);
    expect(Math.min(...delays)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...delays)).toBeLessThan(0.106);
  });

  it('con un temporizador regular de 16 ms el aviso del carril se retrasa menos de un ciclo', () => {
    const b = bench({ totalBeats: 64, countInBeats: 0, loop: { from: 0, to: 64 } });
    b.start();
    while ((b.out.time as number) < 100 + 300) b.advance(0.016);
    const delays = b.beats.map((beat) => beat.heardAt - beat.info.time);
    expect(Math.max(...delays)).toBeLessThan(0.016 + 1e-9);
  });
});

describe('espera del modo estricto (ADR 0026)', () => {
  const band: BandEvent[] = [0, 1, 2, 3, 4, 5, 6, 7].map((beat) => ({
    type: 'drum' as const,
    beat,
    piece: 'kick' as const,
    velocity: 1,
  }));

  it('repite el tramo en espera sin hueco en el reloj y marca los pulsos repetidos', () => {
    const b = bench({ countInBeats: 0, totalBeats: 8, band });
    b.start();
    b.transport.setHold({ from: 0, to: 2 });
    for (let step = 0; step < 60; step++) b.advance(0.05);
    // 3 s a 100 BPM: cinco pulsos que dan vueltas al tramo 0-1.
    expect(b.beats.map((beat) => beat.info.songBeat)).toEqual([0, 1, 0, 1, 0]);
    expect(b.beats.map((beat) => beat.info.held)).toEqual([false, false, true, false, true]);
    expect(b.beats.every((beat) => beat.info.loops === 0)).toBe(true);
    const clicks = b.clicks().map((click) => click.at);
    clicks
      .slice(1)
      .forEach((at, index) => expect(at - (clicks[index] as number)).toBeCloseTo(0.6, 9));
    const kicks = b.out.scheduled.filter((event) => event.type === 'drum');
    expect(kicks).toHaveLength(clicks.length);
  });

  it('al soltar la espera sigue la canción desde el final del tramo', () => {
    const b = bench({ countInBeats: 0, totalBeats: 8, band });
    b.start();
    b.transport.setHold({ from: 0, to: 2 });
    for (let step = 0; step < 30; step++) b.advance(0.05);
    expect(b.transport.hold).toEqual({ from: 0, to: 2 });
    b.transport.setHold(null);
    for (let step = 0; step < 40; step++) b.advance(0.05);
    const songBeats = b.beats.map((beat) => beat.info.songBeat);
    expect(songBeats.slice(0, 3)).toEqual([0, 1, 0]);
    expect(songBeats.slice(3, 6)).toEqual([1, 2, 3]);
  });

  it('esperar en el último acorde no termina la canción', () => {
    const b = bench({ countInBeats: 0, totalBeats: 4 });
    b.start();
    b.transport.setHold({ from: 2, to: 4 });
    for (let step = 0; step < 200; step++) b.advance(0.05);
    expect(b.stops).toEqual([]);
    expect(b.transport.playing).toBe(true);
    b.transport.setHold(null);
    for (let step = 0; step < 60; step++) b.advance(0.05);
    expect(b.stops).toEqual(['ended']);
  });

  it('la espera se borra al empezar de nuevo', () => {
    const b = bench({ countInBeats: 0, totalBeats: 4 });
    b.start();
    b.transport.setHold({ from: 0, to: 1 });
    b.start();
    expect(b.transport.hold).toBeNull();
  });
});
