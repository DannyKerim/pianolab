/**
 * Spike de la Fase 4 (#32, ADR 0009). Renderiza tomas con los samples reales del piano (la verdad
 * son las notas MIDI), ajusta los armónicos con unas tomas de entrenamiento como haría la
 * calibración y barre ventana, salto, suavizado y márgenes.
 *
 * Uso: `npx jiti scripts/listen-spike.ts [--room=quiet|phone] [--count=120] [--windows=64]
 * [--hops=8] [--smoothing=1] [--thresholds=0.8] [--margins=0.01] [--partials=0.04] [--fit=yes|no]`
 */
import { fitHarmonics } from '../src/core/listen/calibration';
import { DEFAULT_HARMONICS, pitchClassesOf, type AnalysisFrame } from '../src/core/listen';
import {
  analyzeTake,
  bench,
  makeTakes,
  percentile,
  PHONE_ROOM,
  QUIET_ROOM,
  TETRADS,
  TRIADS,
  type Take,
} from '../tests/helpers/listen-bench';

const args = new Map(
  process.argv.slice(2).map((arg) => arg.replace(/^--/, '').split('=') as [string, string]),
);
const list = (name: string, fallback: string) =>
  (args.get(name) ?? fallback).split(',').map(Number);
const count = Number(args.get('count') ?? 120);
const windows = list('windows', '64');
const hops = list('hops', '8');
const smoothings = list('smoothing', '1');
const thresholds = list('thresholds', '0.8');
const margins = list('margins', '0.01');
const partials = list('partials', '0.04');
const fit = (args.get('fit') ?? 'yes') !== 'no';
const roomName = args.get('room') ?? 'quiet';
const room = roomName === 'phone' ? PHONE_ROOM : QUIET_ROOM;

const takes: Take[] = [
  ...makeTakes({ count, qualities: TRIADS, room, seed: 11, incomplete: 0.15 }),
  ...makeTakes({ count, qualities: TETRADS, room, seed: 23, incomplete: 0.15 }),
];
// Como el paso de timbre: cuatro calidades comunes, tomas distintas de las de prueba.
const training = makeTakes({
  count: 24,
  qualities: ['major', 'minor', 'dominant7', 'minor7'],
  room,
  seed: 99,
});
const pct = (a: number, b: number) => (b === 0 ? '-' : ((100 * a) / b).toFixed(1));
const ms = (value: number) => (value * 1000).toFixed(0);
const out = (line: string) => process.stdout.write(`${line}\n`);

out(`Sala: ${roomName}; ${takes.length} tomas; armónicos ${fit ? 'ajustados' : 'por defecto'}`);
out(
  '| ventana | salto | suav. | umbral | margen / incompleto | triadas | cuatriadas | falsos | incompletos aceptados | lat. p50 | lat. p95 | error ataque p95 |',
);
out('|---|---|---|---|---|---|---|---|---|---|---|---|');
for (const windowMs of windows)
  for (const hopMs of hops) {
    const config = { windowMs, hopMs };
    const harmonics = fit
      ? fitHarmonics(
          training.flatMap((take) =>
            analyzeTake(take, config)
              .filter((f) => f.sounding && f.time > take.onset + 0.1 && f.time < take.onset + 0.5)
              .map((f) => ({ chroma: f.chroma, pitchClasses: pitchClassesOf(take.chord) })),
          ),
        )
      : [...DEFAULT_HARMONICS];
    const cache = new Map<Take, AnalysisFrame[]>();
    const framesOf = (take: Take) => {
      let frames = cache.get(take);
      if (!frames) {
        frames = analyzeTake(take, config);
        cache.set(take, frames);
      }
      return frames;
    };
    for (const smoothing of smoothings)
      for (const threshold of thresholds)
        for (const margin of margins)
          for (const partialMargin of partials) {
            const r = bench(takes, framesOf, {
              smoothing,
              threshold,
              margin,
              partialMargin,
              harmonics,
            });
            out(
              `| ${windowMs} | ${hopMs} | ${smoothing} | ${threshold} | ${margin} / ${partialMargin} | ${pct(r.triadHits, r.triadTotal)} | ${pct(r.tetradHits, r.tetradTotal)} | ${pct(r.falseAccepts, r.wrongTotal)} | ${pct(r.incompleteAccepts, r.incompleteTotal)} | ${ms(percentile(r.latencies, 50))} | ${ms(percentile(r.latencies, 95))} | ${ms(percentile(r.onsetErrors.map(Math.abs), 95))} |`,
            );
          }
    if (fit) out(`Armónicos ajustados (v${windowMs}/s${hopMs}): ${harmonics.join(', ')}`);
  }
