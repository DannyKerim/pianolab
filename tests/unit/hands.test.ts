import { describe, expect, it } from 'vitest';
import {
  DEFAULT_VALIDATION,
  MIN_LEFT_MIDI,
  buildHandPlans,
  combineHits,
  defaultSplit,
  evaluateHits,
  handOf,
  handVerdicts,
  handWindow,
  hitTimes,
  notesOfHand,
  pairHands,
  setHandOctave,
  voiceHand,
  type HandedFrame,
} from '../../src/core/practice';
import { buildChord } from '../../src/core/theory';
import { SimulatedInput, type NoteEvent } from '../../src/engines/input';

const C = buildChord(0, 'major');
const OCTAVES = { right: 4, left: 3 };

describe('buildHandPlans', () => {
  it('cada mano toca el mismo acorde en su octava', () => {
    const { plans, rights } = buildHandPlans([C], OCTAVES);
    expect(rights[0]?.midi).toEqual([60, 64, 67]);
    expect(plans[0]?.left.midi).toEqual([48, 52, 55]);
    expect(plans[0]?.split).toBe(57.5);
  });

  it('la octava elegida mueve el acorde entero, también la sexta de la derecha', () => {
    const high = buildHandPlans([C], { right: 6, left: 5 }).plans[0]!;
    expect(high.right.midi).toEqual([84, 88, 91]);
    expect(high.left.midi).toEqual([72, 76, 79]);
    const low = buildHandPlans([C], { right: 3, left: 2 }).plans[0]!;
    expect(low.right.midi).toEqual([48, 52, 55]);
    expect(low.left.midi).toEqual([36, 40, 43]);
  });

  it('con cualquier combinación de octavas cada mano queda en la suya y nunca se pisan', () => {
    const chords = [
      C,
      buildChord(9, 'minor'),
      buildChord(5, 'major'),
      buildChord(7, 'dominant7'),
      buildChord(11, 'halfDiminished7'),
      buildChord(0, 'major7'),
      buildChord(2, 'minor7'),
    ];
    for (let right = 3; right <= 6; right++) {
      for (let left = 2; left < right; left++) {
        const { plans } = buildHandPlans(chords, { right, left });
        const rightWindow = handWindow('right', right);
        const leftWindow = handWindow('left', left);
        for (const plan of plans) {
          const rightMidi = plan.right.midi ?? [];
          const leftMidi = plan.left.midi ?? [];
          expect(Math.max(...leftMidi), `izq ${left} / der ${right}`).toBeLessThan(
            Math.min(...rightMidi),
          );
          expect(Math.min(...rightMidi)).toBeGreaterThanOrEqual(rightWindow.low);
          expect(Math.max(...rightMidi)).toBeLessThanOrEqual(rightWindow.high);
          expect(Math.max(...leftMidi)).toBeLessThanOrEqual(leftWindow.high);
          expect(Math.min(...leftMidi)).toBeGreaterThanOrEqual(MIN_LEFT_MIDI - 12);
          expect(handOf(Math.max(...leftMidi), plan.split)).toBe('left');
          expect(handOf(Math.min(...rightMidi), plan.split)).toBe('right');
        }
      }
    }
  });

  it('un acorde más ancho que la ventana se sale lo mínimo y las manos siguen sin pisarse', () => {
    const wide = buildChord(4, 'add9');
    for (let right = 3; right <= 6; right++) {
      const { plans } = buildHandPlans([wide], { right, left: right - 1 });
      const plan = plans[0]!;
      expect(Math.max(...(plan.left.midi ?? []))).toBeLessThan(
        Math.min(...(plan.right.midi ?? [])),
      );
    }
  });

  it('las voces se conducen: los acordes seguidos se mueven poco dentro de la ventana', () => {
    const chords = [C, buildChord(9, 'minor'), buildChord(5, 'major'), buildChord(7, 'major')];
    const { rights } = buildHandPlans(chords, OCTAVES);
    const lows = rights.map((target) => Math.min(...(target.midi ?? [])));
    expect(Math.max(...lows) - Math.min(...lows)).toBeLessThanOrEqual(7);
  });

  it('la derecha toca el acorde sin el bajo escrito y la izquierda lo lleva debajo', () => {
    const slash = buildChord(0, 'major', { bass: 'E' });
    const { rights, plans } = buildHandPlans([slash], OCTAVES);
    expect(rights[0]?.chord.bass).toBeNull();
    const left = plans[0]!.left.midi ?? [];
    expect(left.length).toBe(4);
    expect(left[0]! % 12).toBe(4);
  });

  it('un silencio de una mano deja a la otra con su plan y un corte razonable', () => {
    const right = voiceHand([C], 'right', 4)[0]!;
    const only = pairHands(right, null, OCTAVES);
    expect(only.left).toBeNull();
    expect(handOf(Math.min(...(right.midi ?? [])), only.split)).toBe('right');
    const both = pairHands(null, null, OCTAVES);
    expect(both.split).toBe(defaultSplit(OCTAVES));
  });
});

describe('estado fundamental', () => {
  it('sin inversiones cada acorde de cada mano empieza en su raíz', () => {
    const chords = [C, buildChord(9, 'minor'), buildChord(5, 'major'), buildChord(7, 'dominant7')];
    for (const [right, left] of [
      [4, 3],
      [6, 5],
      [3, 2],
    ] as const) {
      const { plans } = buildHandPlans(chords, { right, left }, { rootPosition: true });
      plans.forEach((plan, index) => {
        const root = chords[index]!.rootPitchClass;
        expect(plan.right.inversion).toBe(0);
        expect(plan.left.inversion).toBe(0);
        expect(Math.min(...(plan.right.midi ?? [])) % 12).toBe(root);
        expect(Math.min(...(plan.left.midi ?? [])) % 12).toBe(root);
        expect(Math.max(...(plan.left.midi ?? []))).toBeLessThan(
          Math.min(...(plan.right.midi ?? [])),
        );
      });
    }
  });
});

describe('setHandOctave', () => {
  const start = { right: 4, left: 3 };

  it('acota cada mano a su rango', () => {
    expect(setHandOctave(start, 'right', 9).right).toBe(6);
    expect(setHandOctave(start, 'left', 0).left).toBe(2);
    expect(setHandOctave(start, 'right', Number.NaN).right).toBe(4);
  });

  it('la izquierda se queda siempre por debajo de la derecha', () => {
    expect(setHandOctave(start, 'left', 5)).toEqual({ right: 6, left: 5 });
    expect(setHandOctave(start, 'right', 3)).toEqual({ right: 3, left: 2 });
    expect(setHandOctave({ right: 6, left: 5 }, 'left', 5)).toEqual({ right: 6, left: 5 });
  });
});

describe('manos', () => {
  const { plans } = buildHandPlans([C], OCTAVES);
  const plan = plans[0]!;

  it('reparte las notas por el punto de corte', () => {
    expect(notesOfHand([48, 52, 60, 67], 'left', plan.split)).toEqual([48, 52]);
    expect(notesOfHand([48, 52, 60, 67], 'right', plan.split)).toEqual([60, 67]);
  });

  it('el veredicto en vivo es de cada mano', () => {
    const live = handVerdicts(plan, [48, 52, 55, 60], DEFAULT_VALIDATION);
    expect(live.left.status).toBe('ok');
    expect(live.right.status).toBe('partial');
    expect(live.right.missing.map((note) => note.name)).toEqual(['E', 'G']);
  });

  it('el reparto de tiempos es a partes iguales', () => {
    expect(hitTimes(1000, 2000, 1)).toEqual([1000]);
    expect(hitTimes(0, 2000, 3).map(Math.round)).toEqual([0, 667, 1333]);
    expect(hitTimes(0, 2000, 4)).toEqual([0, 500, 1000, 1500]);
  });
});

describe('evaluateHits: tres contra dos en un compás de 2000 ms', () => {
  const { plans } = buildHandPlans([C], OCTAVES);
  const plan = plans[0]!;
  const counts = { rightHits: 3, leftHits: 2 };
  const RIGHT = [60, 64, 67];
  const LEFT = [48, 52, 55];

  function frames(strikes: { at: number; notes: number[]; hold?: number }[]): HandedFrame[] {
    const source = new SimulatedInput('midi');
    const events: NoteEvent[] = strikes.flatMap(({ at, notes, hold = 120 }) => [
      ...notes.map((midi, i) => ({ t: at + i * 4, kind: 'on' as const, midi, velocity: 0.8 })),
      ...notes.map((midi) => ({ t: at + hold, kind: 'off' as const, midi })),
    ]);
    source.feedAll(events.sort((a, b) => a.t - b.t));
    return source.frames;
  }

  it('todos los golpes a tiempo dan acierto con su desviación', () => {
    const hits = evaluateHits(
      plan,
      frames([
        { at: 5, notes: RIGHT },
        { at: 12, notes: LEFT, hold: 900 },
        { at: 690, notes: RIGHT },
        { at: 1010, notes: LEFT },
        { at: 1340, notes: RIGHT },
      ]),
      0,
      2000,
      counts,
      DEFAULT_VALIDATION,
    );
    expect(hits).toHaveLength(5);
    expect(hits.map((hit) => `${hit.hand}${hit.slot}:${hit.status}`)).toEqual([
      'right0:ok',
      'right1:ok',
      'right2:ok',
      'left0:ok',
      'left1:ok',
    ]);
    expect(hits[0]?.deviationMs).toBe(13);
    expect(combineHits(hits)).toBe('ok');
  });

  it('un golpe que falta deja ese hueco vacío y el acorde en parcial', () => {
    const hits = evaluateHits(
      plan,
      frames([
        { at: 5, notes: RIGHT },
        { at: 8, notes: LEFT },
        { at: 1340, notes: RIGHT },
        { at: 1010, notes: LEFT },
      ]),
      0,
      2000,
      counts,
      DEFAULT_VALIDATION,
    );
    expect(hits.find((hit) => hit.hand === 'right' && hit.slot === 1)?.status).toBe('empty');
    expect(combineHits(hits)).toBe('partial');
  });

  it('mantener el acorde pulsado no vale como golpes nuevos', () => {
    const hits = evaluateHits(
      plan,
      frames([
        { at: 5, notes: RIGHT, hold: 1900 },
        { at: 8, notes: LEFT, hold: 1900 },
      ]),
      0,
      2000,
      counts,
      DEFAULT_VALIDATION,
    );
    expect(
      hits.filter((hit) => hit.status === 'ok').map((hit) => `${hit.hand}${hit.slot}`),
    ).toEqual(['right0', 'left0']);
  });

  it('un golpe de la mano izquierda no cuenta como golpe de la derecha', () => {
    const hits = evaluateHits(
      plan,
      frames([{ at: 5, notes: LEFT }]),
      0,
      2000,
      counts,
      DEFAULT_VALIDATION,
    );
    expect(hits.filter((hit) => hit.hand === 'right').every((hit) => hit.status === 'empty')).toBe(
      true,
    );
    expect(hits.find((hit) => hit.hand === 'left' && hit.slot === 0)?.status).toBe('ok');
  });

  it('un acorde equivocado en un golpe es error o parcial según lo que acierte', () => {
    const hits = evaluateHits(
      plan,
      frames([{ at: 5, notes: [61, 66, 70] }]),
      0,
      2000,
      { rightHits: 1, leftHits: 1 },
      DEFAULT_VALIDATION,
    );
    expect(hits.find((hit) => hit.hand === 'right')?.status).toBe('error');
  });

  it('con un solo golpe por mano vale tocar en cualquier momento del compás', () => {
    const hits = evaluateHits(
      plan,
      frames([
        { at: 1500, notes: RIGHT },
        { at: 1600, notes: LEFT },
      ]),
      0,
      2000,
      { rightHits: 1, leftHits: 1 },
      DEFAULT_VALIDATION,
    );
    expect(hits.map((hit) => hit.status)).toEqual(['ok', 'ok']);
  });

  it('un ataque del compás siguiente (adelantado) no cuenta en el último golpe', () => {
    const hits = evaluateHits(
      plan,
      frames([{ at: 1950, notes: RIGHT }]),
      0,
      2000,
      counts,
      DEFAULT_VALIDATION,
    );
    expect(hits.filter((hit) => hit.hand === 'right').every((hit) => hit.status === 'empty')).toBe(
      true,
    );
  });
});

describe('combineHits', () => {
  const hit = (status: 'ok' | 'partial' | 'error' | 'empty') => ({
    hand: 'right' as const,
    slot: 0,
    status,
    deviationMs: null,
  });
  it('acierto solo con todos los golpes', () => {
    expect(combineHits([hit('ok'), hit('ok')])).toBe('ok');
    expect(combineHits([hit('ok'), hit('empty')])).toBe('partial');
    expect(combineHits([hit('partial'), hit('error')])).toBe('partial');
    expect(combineHits([hit('error'), hit('empty')])).toBe('error');
    expect(combineHits([hit('empty')])).toBe('empty');
    expect(combineHits([])).toBe('empty');
  });
});
