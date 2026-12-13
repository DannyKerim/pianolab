import { describe, expect, it } from 'vitest';
import { MAX_BPM, MIN_BPM, Sequencer, stepDuration, type Clock } from '../../src/engines/sequencer';

/** Reloj manual: `advance` ejecuta los temporizadores vencidos en orden. */
class FakeClock implements Clock {
  time = 0;
  /** Retraso fijo de cada temporizador, como el de un navegador ocupado. */
  jitter = 0;
  #timers = new Map<number, { at: number; callback: () => void }>();
  #next = 1;

  now() {
    return this.time;
  }

  setTimeout(callback: () => void, delayMs: number) {
    const id = this.#next++;
    this.#timers.set(id, { at: this.time + delayMs + this.jitter, callback });
    return id;
  }

  clearTimeout(handle: unknown) {
    this.#timers.delete(handle as number);
  }

  get pending() {
    return this.#timers.size;
  }

  advance(ms: number) {
    const target = this.time + ms;
    for (;;) {
      const due = [...this.#timers.entries()]
        .filter(([, timer]) => timer.at <= target)
        .sort((a, b) => a[1].at - b[1].at)[0];
      if (!due) break;
      this.#timers.delete(due[0]);
      this.time = due[1].at;
      due[1].callback();
    }
    this.time = target;
  }

  /** Salta de golpe sin ejecutar nada intermedio, como una pestaña dormida. */
  sleep(ms: number) {
    this.time += ms;
  }

  /** Ejecuta el siguiente temporizador aunque ya esté vencido. */
  runNext() {
    const due = [...this.#timers.entries()].sort((a, b) => a[1].at - b[1].at)[0];
    if (!due) return;
    this.#timers.delete(due[0]);
    this.time = Math.max(this.time, due[1].at);
    due[1].callback();
  }
}

function setup(options: { throwOnStep?: () => void } = {}) {
  const clock = new FakeClock();
  const events: string[] = [];
  const times: number[] = [];
  const sequencer = new Sequencer(
    {
      onstep: (index, loop) => {
        events.push(`step ${index} loop ${loop}`);
        times.push(clock.time);
        options.throwOnStep?.();
      },
      onstop: (reason) => events.push(`stop ${reason}`),
    },
    clock,
  );
  return { clock, events, times, sequencer };
}

describe('Sequencer', () => {
  it('la duración de un paso sale de los pulsos y el tempo', () => {
    expect(stepDuration(4, 120)).toBe(2000);
    expect(stepDuration(2, 60)).toBe(2000);
    expect(stepDuration(1, 100)).toBe(600);
  });

  it('dispara el primer paso al empezar y los siguientes a tempo', () => {
    const { clock, events, times, sequencer } = setup();
    sequencer.start([{ beats: 4 }, { beats: 4 }, { beats: 8 }], { bpm: 120, loop: false });
    expect(events).toEqual(['step 0 loop 0']);
    clock.advance(1999);
    expect(events).toHaveLength(1);
    clock.advance(1);
    expect(events).toEqual(['step 0 loop 0', 'step 1 loop 0']);
    clock.advance(2000);
    expect(events.at(-1)).toBe('step 2 loop 0');
    expect(times).toEqual([0, 2000, 4000]);
    clock.advance(4000);
    expect(events.at(-1)).toBe('stop ended');
    expect(sequencer.playing).toBe(false);
    expect(clock.pending).toBe(0);
  });

  it('un temporizador que llega tarde no desplaza los pasos siguientes', () => {
    const { clock, times, sequencer } = setup();
    clock.jitter = 30;
    sequencer.start([{ beats: 4 }], { bpm: 120, loop: true });
    clock.advance(10_100);
    // Cada paso sale 30 ms tarde respecto a su instante previsto, pero el retraso no se acumula.
    expect(times.map((time, index) => time - index * 2000)).toEqual([0, 30, 30, 30, 30, 30]);
  });

  it('con loop cuenta las vueltas', () => {
    const { clock, events, sequencer } = setup();
    sequencer.start([{ beats: 1 }, { beats: 1 }], { bpm: 60, loop: true });
    clock.advance(2000);
    clock.advance(2000);
    expect(events).toEqual([
      'step 0 loop 0',
      'step 1 loop 0',
      'step 0 loop 1',
      'step 1 loop 1',
      'step 0 loop 2',
    ]);
  });

  it('stop cancela el temporizador y avisa una sola vez', () => {
    const { clock, events, sequencer } = setup();
    sequencer.start([{ beats: 4 }, { beats: 4 }], { bpm: 120 });
    clock.advance(500);
    sequencer.stop();
    sequencer.stop();
    clock.advance(10_000);
    expect(events).toEqual(['step 0 loop 0', 'stop stopped']);
    expect(clock.pending).toBe(0);
  });

  it('reiniciar descarta la ejecución anterior', () => {
    const { clock, events, sequencer } = setup();
    sequencer.start([{ beats: 4 }, { beats: 4 }], { bpm: 120 });
    clock.advance(1000);
    sequencer.start([{ beats: 2 }], { bpm: 60, from: 0 });
    expect(clock.pending).toBe(1);
    clock.advance(2000);
    expect(events.filter((e) => e.startsWith('step 1'))).toHaveLength(0);
    expect(events.filter((e) => e === 'step 0 loop 1')).toHaveLength(1);
  });

  it('un cambio de tempo vale desde el siguiente paso', () => {
    const { clock, times, sequencer } = setup();
    sequencer.start([{ beats: 4 }, { beats: 4 }, { beats: 4 }], { bpm: 120, loop: false });
    clock.advance(500);
    sequencer.setBpm(60);
    clock.advance(1500); // termina el primer paso como estaba previsto (2 s)
    expect(times).toEqual([0, 2000]);
    clock.advance(4000); // el segundo dura 4 s a 60 BPM
    expect(times).toEqual([0, 2000, 6000]);
  });

  it('limita el tempo', () => {
    const { sequencer } = setup();
    sequencer.start([{ beats: 1 }], { bpm: 9999 });
    expect(sequencer.bpm).toBe(MAX_BPM);
    sequencer.setBpm(1);
    expect(sequencer.bpm).toBe(MIN_BPM);
  });

  it('puede empezar por un paso intermedio', () => {
    const { events, sequencer } = setup();
    sequencer.start([{ beats: 1 }, { beats: 1 }, { beats: 1 }], { bpm: 100, from: 2 });
    expect(events[0]).toBe('step 2 loop 0');
  });

  it('parar desde onstep no deja temporizadores pendientes', () => {
    const clock = new FakeClock();
    const events: string[] = [];
    const sequencer: Sequencer = new Sequencer(
      {
        onstep: (index) => {
          events.push(`step ${index}`);
          sequencer.stop();
        },
        onstop: (reason) => events.push(`stop ${reason}`),
      },
      clock,
    );
    sequencer.start([{ beats: 1 }], { bpm: 100 });
    expect(events).toEqual(['step 0', 'stop stopped']);
    expect(clock.pending).toBe(0);
  });

  it('si el sistema duerme más de un paso, retoma desde ahora', () => {
    const { clock, times, sequencer } = setup();
    sequencer.start([{ beats: 1 }], { bpm: 60, loop: true });
    clock.sleep(10_000);
    clock.runNext();
    clock.runNext();
    // No dispara de golpe los 10 pasos perdidos: el siguiente llega un paso después.
    expect(times).toEqual([0, 10_000, 11_000]);
  });

  it('ignora una lista vacía', () => {
    const { events, sequencer } = setup();
    sequencer.start([], { bpm: 100 });
    expect(events).toEqual([]);
    expect(sequencer.playing).toBe(false);
  });
});
