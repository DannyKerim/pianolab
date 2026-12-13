import { describe, expect, it } from 'vitest';
import {
  Analyzer,
  chordTemplate,
  cosine,
  Decimator,
  extractNotes,
  FFT,
  hann,
  midiToHz,
  recognizeChord,
  type AnalysisFrame,
} from '../../src/core/listen';
import { buildChord } from '../../src/core/theory/chords';
import { synthTones } from '../helpers/piano-render';

const RATE = 16_000;

function sine(hz: number, seconds: number, rate = RATE, amplitude = 0.5): Float32Array {
  return Float32Array.from(
    { length: Math.round(seconds * rate) },
    (_, i) => amplitude * Math.sin((2 * Math.PI * hz * i) / rate),
  );
}

function analyze(signal: Float32Array, config: ConstructorParameters<typeof Analyzer>[0] = {}) {
  const analyzer = new Analyzer({ sampleRate: RATE, ...config });
  const frames: AnalysisFrame[] = [];
  for (let offset = 0; offset < signal.length; offset += 171) {
    frames.push(...analyzer.push(signal.subarray(offset, offset + 171), offset / RATE));
  }
  return frames;
}

describe('FFT y ventana', () => {
  it('da el módulo de un seno en su bin', () => {
    const fft = new FFT(1024);
    const out = new Float32Array(513);
    fft.magnitudes(sine((RATE * 64) / 1024, 1024 / RATE, RATE, 1), out);
    expect(out[64]).toBeCloseTo(512, 0);
    expect(out[10]).toBeLessThan(1e-3);
  });

  it('rechaza tamaños que no son potencia de dos', () => {
    expect(() => new FFT(1000)).toThrow();
  });

  it('la ventana de Hann es simétrica y nula en los extremos', () => {
    const taper = hann(65);
    expect(taper[0]).toBeCloseTo(0, 6);
    expect(taper[32]).toBeCloseTo(1, 6);
    expect(taper[10]).toBeCloseTo(taper[54] as number, 6);
  });
});

describe('Decimator', () => {
  const level = (signal: Float32Array) =>
    Math.sqrt(signal.reduce((sum, value) => sum + value * value, 0) / signal.length);

  it('deja pasar el rango del piano y atenúa lo que se doblaría', () => {
    const pass = new Decimator(3).process(sine(1000, 0.5, 48_000));
    const stop = new Decimator(3).process(sine(9000, 0.5, 48_000));
    expect(pass.length).toBe(8000);
    expect(level(pass.subarray(100))).toBeGreaterThan(0.3);
    expect(level(stop.subarray(100))).toBeLessThan(0.005);
  });

  it('elige el factor entero que deja al menos 16 kHz', () => {
    expect(Decimator.factorFor(48_000)).toBe(3);
    expect(Decimator.factorFor(44_100)).toBe(2);
    expect(Decimator.factorFor(16_000)).toBe(1);
  });
});

describe('Analyzer: espectro por semitonos', () => {
  it('coloca un La4 en la nota 69 y mide su desviación en cents', () => {
    const frames = analyze(sine(440 * 2 ** (30 / 1200), 0.5));
    const frame = frames.at(-1) as AnalysisFrame;
    expect(frame.dominant).toBe(69);
    expect(frame.dominantCents as number).toBeGreaterThan(22);
    expect(frame.dominantCents as number).toBeLessThan(38);
  });

  it('usa la afinación calibrada como referencia', () => {
    const frames = analyze(sine(midiToHz(69, 446), 0.5), { a4Hz: 446 });
    const frame = frames.at(-1) as AnalysisFrame;
    expect(frame.dominant).toBe(69);
    expect(Math.abs(frame.dominantCents as number)).toBeLessThan(8);
  });

  it('el silencio no suena ni da notas', () => {
    const frames = analyze(new Float32Array(RATE / 2));
    expect(frames.every((frame) => !frame.sounding && frame.notes.length === 0)).toBe(true);
  });

  it('resta el piso de ruido medido', () => {
    const noise = new Float32Array(128);
    noise[69] = 10;
    const frames = analyze(sine(440, 0.5, RATE, 0.01), { noiseFloor: noise });
    expect((frames.at(-1) as AnalysisFrame).pitches[69]).toBe(0);
  });
});

describe('Analyzer: cromagrama de acordes sintéticos', () => {
  it('reconoce las 24 triadas mayores y menores en tres octavas', () => {
    let right = 0;
    let total = 0;
    for (const quality of ['major', 'minor'] as const)
      for (let root = 0; root < 12; root++)
        for (const base of [48, 60, 72]) {
          const chord = buildChord(root, quality);
          const midis = chord.notes.map(
            (note) => base + ((note.pitchClass - (base % 12) + 12) % 12),
          );
          const frames = analyze(synthTones(midis, 0.5));
          const frame = frames.at(-1) as AnalysisFrame;
          const found = recognizeChord(frame.chroma);
          total++;
          if (found?.chord.rootPitchClass === root && found.chord.quality === quality) right++;
          expect(
            cosine(frame.chroma, chordTemplate(chord.notes.map((n) => n.pitchClass))),
          ).toBeGreaterThan(0.8);
        }
    expect(right / total).toBeGreaterThanOrEqual(0.95);
  });

  it('las notas estimadas no confunden los armónicos con notas tocadas', () => {
    const frame = analyze(synthTones([60, 64, 67], 0.5)).at(-1) as AnalysisFrame;
    const notes = frame.notes.map((note) => note.midi);
    expect(notes).toEqual(expect.arrayContaining([60, 64, 67]));
    // Sol5 es el tercer armónico del Do4 y Si5 el tercero del Mi4.
    expect(notes).not.toContain(79);
    expect(notes).not.toContain(83);
  });

  it('la supresión de armónicos respeta una nota tocada que coincide con un armónico', () => {
    const scratch = new Float32Array(128);
    const spectrum = new Float32Array(128);
    // Do4 con sus armónicos y, además, un Sol5 tocado más fuerte que el armónico.
    spectrum[60] = 1;
    spectrum[72] = 0.6;
    spectrum[79] = 1.2;
    spectrum[84] = 0.14;
    const notes = extractNotes(spectrum, { lowMidi: 36, highMidi: 96 }, scratch).map((n) => n.midi);
    expect(notes).toEqual(expect.arrayContaining([60, 79]));
    expect(spectrum[79]).toBeCloseTo(1.2, 5);
  });
});

describe('Analyzer: ataques', () => {
  it('detecta cada acorde nuevo con menos de 30 ms de error y sin ataques de más', () => {
    const times = [0.3, 0.95, 1.6, 2.2];
    const chords = [
      [60, 64, 67],
      [57, 60, 64],
      [53, 57, 60],
      [55, 59, 62],
    ];
    const signal = new Float32Array(Math.round(2.8 * RATE));
    times.forEach((at, index) => {
      // Cada acorde se apaga cuando entra el siguiente, como al levantar las manos.
      const end = times[index + 1] ?? 2.8;
      const tone = synthTones(chords[index] as number[], end, { at });
      for (let i = Math.round(at * RATE); i < Math.min(tone.length, end * RATE); i++)
        signal[i] = (signal[i] as number) + (tone[i] as number);
    });
    const onsets = analyze(signal)
      .filter((frame) => frame.onset)
      .map((frame) => frame.onsetTime as number);
    expect(onsets).toHaveLength(times.length);
    onsets.forEach((onset, index) => {
      expect(Math.abs(onset - (times[index] as number))).toBeLessThan(0.03);
    });
  });

  it('no ve ataques mientras una nota se apaga', () => {
    const frames = analyze(synthTones([60, 64, 67], 2, { at: 0.2 }));
    expect(frames.filter((frame) => frame.onset)).toHaveLength(1);
  });
});
