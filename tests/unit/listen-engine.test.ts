import { describe, expect, it } from 'vitest';
import { DspEngine, MAX_RECORD_SECONDS } from '../../src/engines/listen/engine';
import { captureConstraints, constraintReport } from '../../src/engines/listen/capture';
import { synthTones } from '../helpers/piano-render';

const INPUT_RATE = 48_000;

/** Entrega la señal en trozos de 256 muestras, como el worklet, con su instante. */
function feed(engine: DspEngine, signal: Float32Array, start = 10) {
  const frames = [];
  for (let offset = 0; offset < signal.length; offset += 256) {
    frames.push(
      ...engine.process({
        samples: signal.slice(offset, offset + 256),
        time: start + offset / INPUT_RATE,
      }),
    );
  }
  return frames;
}

describe('DspEngine', () => {
  it('diezma 48 kHz a 16 kHz y analiza una ventana cada 8 ms', () => {
    const engine = new DspEngine(INPUT_RATE);
    expect(engine.analysisRate).toBe(16_000);
    const frames = feed(engine, synthTones([60, 64, 67], 1, { sampleRate: INPUT_RATE, at: 0.2 }));
    // Un segundo menos la primera ventana de 64 ms, a 125 ventanas por segundo.
    expect(frames.length).toBeGreaterThan(110);
    expect(frames.length).toBeLessThan(120);
    for (let i = 1; i < frames.length; i++) {
      const step = (frames[i]?.time as number) - (frames[i - 1]?.time as number);
      expect(step).toBeCloseTo(0.008, 3);
    }
  });

  it('marca el ataque en el reloj de la captura, compensando el retardo del filtro', () => {
    const engine = new DspEngine(INPUT_RATE);
    const frames = feed(engine, synthTones([57, 60, 64], 1, { sampleRate: INPUT_RATE, at: 0.4 }));
    const onset = frames.find((frame) => frame.onset);
    expect(onset?.onsetTime).not.toBeNull();
    expect(Math.abs((onset?.onsetTime as number) - 10.4)).toBeLessThan(0.03);
  });

  it('graba la señal analizada en PCM de 16 bits con el instante de la primera muestra', () => {
    const engine = new DspEngine(INPUT_RATE);
    engine.startRecording();
    feed(engine, synthTones([60], 0.5, { sampleRate: INPUT_RATE }), 3);
    const recording = engine.stopRecording();
    expect(recording?.sampleRate).toBe(16_000);
    expect(recording?.samples.length).toBeGreaterThan(7900);
    expect(recording?.samples.length).toBeLessThanOrEqual(8000);
    expect(recording?.startTime).toBeCloseTo(3, 2);
    expect(Math.max(...(recording?.samples ?? []))).toBeGreaterThan(1000);
    expect(engine.stopRecording()).toBeNull();
  });

  it('no graba más de un minuto', () => {
    const engine = new DspEngine(16_000);
    engine.startRecording();
    const silence = new Float32Array(16_000);
    for (let second = 0; second < MAX_RECORD_SECONDS + 2; second++) {
      engine.process({ samples: silence, time: second });
    }
    expect(engine.stopRecording()?.samples.length).toBe(MAX_RECORD_SECONDS * 16_000);
  });
});

describe('restricciones de captura', () => {
  it('pide desactivar los filtros pensados para la voz', () => {
    const audio = captureConstraints('abc').audio as MediaTrackConstraints;
    expect(audio.echoCancellation).toBe(false);
    expect(audio.noiseSuppression).toBe(false);
    expect(audio.autoGainControl).toBe(false);
    expect(audio.deviceId).toEqual({ exact: 'abc' });
    expect((captureConstraints().audio as MediaTrackConstraints).deviceId).toBeUndefined();
  });

  it('avisa si el navegador deja algún filtro activado', () => {
    const ok = constraintReport(
      { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
      'USB',
      48_000,
    );
    expect(ok.respected).toBe(true);
    const ignored = constraintReport(
      { echoCancellation: false, noiseSuppression: true, autoGainControl: false },
      'Interno',
      48_000,
    );
    expect(ignored.respected).toBe(false);
    expect(constraintReport({}, '', 44_100).echoCancellation).toBeNull();
  });
});
