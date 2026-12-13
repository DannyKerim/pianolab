import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { pitchClassesOf, takesFromJson, takesToJson } from '../../src/core/listen';
import { fitHarmonics } from '../../src/core/listen/calibration';
import {
  analyzeTake,
  bench,
  evaluateTake,
  makeTakes,
  renderTake,
  percentile,
  QUIET_ROOM,
  TETRADS,
  TRIADS,
  type BenchResult,
  type TakeResult,
} from '../helpers/listen-bench';

/**
 * Regresión del detector con tomas renderizadas con los samples reales del piano (ADR 0009).
 * Los criterios de la Fase 4: 90 % de triadas, 80 % de cuatriadas y menos de 5 % de falsos
 * aciertos en sala tranquila con el perfil calibrado.
 */
function falseRate(result: BenchResult): number {
  return (
    (result.falseAccepts + result.incompleteAccepts) / (result.wrongTotal + result.incompleteTotal)
  );
}

describe('detector con samples de piano', () => {
  const config = { windowMs: 64, hopMs: 8 };
  const training = makeTakes({
    count: 16,
    qualities: ['major', 'minor', 'dominant7', 'minor7'],
    room: QUIET_ROOM,
    seed: 99,
  });
  const harmonics = fitHarmonics(
    training.flatMap((take) =>
      analyzeTake(take, config)
        .filter((f) => f.sounding && f.time > take.onset + 0.1 && f.time < take.onset + 0.5)
        .map((f) => ({ chroma: f.chroma, pitchClasses: pitchClassesOf(take.chord) })),
    ),
  );

  it('cumple los criterios de la fase en sala tranquila', () => {
    const takes = [
      ...makeTakes({ count: 60, qualities: TRIADS, room: QUIET_ROOM, seed: 31, incomplete: 0.15 }),
      ...makeTakes({ count: 60, qualities: TETRADS, room: QUIET_ROOM, seed: 37, incomplete: 0.15 }),
    ];
    const result = bench(takes, (take) => analyzeTake(take, config), { harmonics });
    expect(result.triadHits / result.triadTotal).toBeGreaterThanOrEqual(0.9);
    expect(result.tetradHits / result.tetradTotal).toBeGreaterThanOrEqual(0.8);
    expect(falseRate(result)).toBeLessThan(0.05);
    expect(percentile(result.latencies, 95)).toBeLessThan(0.15);
    expect(percentile(result.onsetErrors.map(Math.abs), 95)).toBeLessThan(0.03);
  }, 30_000);
});

/** Una progresión con triadas y cuatriadas en varias octavas, como la tocaría el usuario. */
const PROGRESSION = [
  [48, 60, 64, 67],
  [57, 60, 64],
  [53, 57, 60, 65],
  [55, 59, 62, 67],
  [52, 55, 59],
  [50, 53, 57, 60],
  [43, 55, 59, 62, 65],
  [60, 64, 67, 71],
  [57, 60, 64, 67],
  [62, 65, 69],
  [64, 67, 71, 74],
  [45, 57, 60, 64],
];

function check(result: TakeResult) {
  expect(result.triadHits / result.triadTotal).toBeGreaterThanOrEqual(0.9);
  expect(result.tetradHits / result.tetradTotal).toBeGreaterThanOrEqual(0.8);
  expect(result.falseAccepts / result.wrongTotal).toBeLessThan(0.05);
}

describe('conjunto etiquetado (ADR 0011)', () => {
  it('una toma con su MIDI sobrevive a la exportación y se evalúa', () => {
    const take = renderTake(PROGRESSION, { ...QUIET_ROOM, detuneCents: 8 });
    const [back] = takesFromJson(takesToJson([take]));
    expect(back).toBeDefined();
    const result = evaluateTake(back as NonNullable<typeof back>);
    expect(result.triadTotal + result.tetradTotal).toBe(PROGRESSION.length);
    check(result);
  }, 20_000);

  const folder = join(process.cwd(), 'tests/fixtures/audio/takes');
  const files = readdirSync(folder).filter((file) => file.endsWith('.json'));
  for (const file of files) {
    it(`toma exportada: ${file}`, () => {
      for (const take of takesFromJson(readFileSync(join(folder, file), 'utf-8'))) {
        check(evaluateTake(take));
      }
    }, 60_000);
  }
});
