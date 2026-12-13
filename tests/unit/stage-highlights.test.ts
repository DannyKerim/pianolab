import { describe, expect, it } from 'vitest';
import { DEFAULT_VALIDATION, validate } from '../../src/core/practice';
import { parseSong } from '../../src/core/song';
import { buildTargets } from '../../src/state/stage.svelte';
import { buildHandPlans, pairHands, voiceHand } from '../../src/core/practice';
import { buildChord } from '../../src/core/theory';
import {
  chordHighlights,
  guideHighlights,
  handGuideHighlights,
} from '../../src/ui/components/stage-highlights';

const targets = buildTargets(parseSong('| C | Am | F/A |').song);
const [c, am, fa] = targets;

describe('teclado guía', () => {
  it('colorea cada tecla del acorde por su papel y la nombra', () => {
    const highlights = chordHighlights(c as NonNullable<typeof c>, 'americana');
    expect(highlights.map((h) => [h.role, h.label])).toEqual([
      ['root', 'C'],
      ['third', 'E'],
      ['fifth', 'G'],
    ]);
    expect(highlights[0]?.description).toContain('raíz de este acorde');
    expect(highlights.every((h) => h.color === undefined && h.mark === undefined)).toBe(true);
  });

  it('usa la notación activa', () => {
    const latin = chordHighlights(c as NonNullable<typeof c>, 'latina');
    expect(latin.map((h) => h.label)).toEqual(['Do', 'Mi', 'Sol']);
  });

  it('marca el bajo escrito en la tecla más grave', () => {
    const highlights = chordHighlights(fa as NonNullable<typeof fa>, 'americana');
    expect(highlights[0]?.role).toBe('bass');
    expect(highlights[0]?.label).toBe('A');
  });

  it('el siguiente acorde es más pálido y lleva una flecha', () => {
    const highlights = chordHighlights(am as NonNullable<typeof am>, 'americana', { next: true });
    expect(highlights.every((h) => h.mark === '▸')).toBe(true);
    expect(highlights.every((h) => h.color?.startsWith('color-mix('))).toBe(true);
    expect(highlights[0]?.description).toContain('siguiente acorde');
  });

  it('con el acorde en curso muestra ✓ en lo que suena, ✕ en lo que sobra y no nombra lo que falta', () => {
    const target = c as NonNullable<typeof c>;
    const played = [...(target.midi ?? []).slice(0, 2), 61];
    const verdict = validate(target, played, DEFAULT_VALIDATION);
    const highlights = guideHighlights({
      target,
      next: am ?? null,
      verdict,
      anticipate: false,
      notation: 'americana',
    });
    expect(highlights.filter((h) => h.mark === '✓')).toHaveLength(2);
    const wrong = highlights.find((h) => h.mark === '✕');
    expect(wrong?.midi).toBe(61);
    expect(wrong?.color).toBe('var(--pl-error)');
    expect(highlights).toHaveLength(4);
  });

  it('un pulso antes añade el siguiente acorde sin repetir las teclas comunes', () => {
    const base = {
      target: c ?? null,
      next: am ?? null,
      verdict: null,
      notation: 'americana',
    } as const;
    const early = guideHighlights({ ...base, anticipate: false });
    const late = guideHighlights({ ...base, anticipate: true });
    expect(early).toHaveLength(3);
    expect(late.length).toBeGreaterThan(3);
    const midis = late.map((h) => h.midi);
    expect(new Set(midis).size).toBe(midis.length);
    expect(late.filter((h) => h.mark === '▸').length).toBeGreaterThan(0);
  });

  it('sin acorde actual solo muestra lo siguiente', () => {
    const none = guideHighlights({
      target: null,
      next: null,
      verdict: null,
      anticipate: true,
      notation: 'americana',
    });
    expect(none).toEqual([]);
    const onlyNext = guideHighlights({
      target: null,
      next: c ?? null,
      verdict: null,
      anticipate: true,
      notation: 'americana',
    });
    expect(onlyNext).toHaveLength(3);
  });
});

describe('teclado guía a dos manos', () => {
  const plans = buildHandPlans([c!.chord, am!.chord], {
    right: 4,
    left: 3,
  }).plans;

  it('cada mano lleva el color de su mano y su nombre en la descripción, sin letras en la tecla', () => {
    const highlights = handGuideHighlights({
      plan: plans[0] ?? null,
      next: null,
      verdicts: null,
      anticipate: false,
      notation: 'americana',
    });
    expect(highlights).toHaveLength(6);
    expect(highlights.some((h) => h.badge !== undefined)).toBe(false);
    const right = highlights.filter((h) => h.description?.includes('mano derecha'));
    const left = highlights.filter((h) => h.description?.includes('mano izquierda'));
    expect(right).toHaveLength(3);
    expect(left).toHaveLength(3);
    expect(right.every((h) => h.color === 'var(--pl-hand-right)')).toBe(true);
    expect(left.every((h) => h.color === 'var(--pl-hand-left)')).toBe(true);
    expect(Math.max(...left.map((h) => h.midi))).toBeLessThan(
      Math.min(...right.map((h) => h.midi)),
    );
    expect(left[0]?.description).toContain('mano izquierda');
  });

  it('marca ✓ en lo tocado y ✕ en lo que sobra de cada mano', () => {
    const plan = plans[0] as NonNullable<(typeof plans)[0]>;
    const leftNotes = plan.left.midi ?? [];
    const verdicts = {
      right: validate(plan.right, [], DEFAULT_VALIDATION),
      left: validate(plan.left, [...leftNotes, leftNotes[0]! + 1], DEFAULT_VALIDATION),
    };
    const highlights = handGuideHighlights({
      plan,
      next: null,
      verdicts,
      anticipate: false,
      notation: 'americana',
    });
    expect(
      highlights.filter((h) => h.mark === '✓' && h.color === 'var(--pl-hand-left)'),
    ).toHaveLength(3);
    expect(highlights.filter((h) => h.mark === '✕')).toHaveLength(1);
    expect(
      highlights.filter((h) => h.color === 'var(--pl-hand-right)' && h.mark === '✓'),
    ).toHaveLength(0);
  });

  it('el siguiente acorde de cada mano sale pálido con flecha', () => {
    const highlights = handGuideHighlights({
      plan: plans[0] ?? null,
      next: plans[1] ?? null,
      verdicts: null,
      anticipate: true,
      notation: 'americana',
    });
    const next = highlights.filter((h) => h.mark === '▸');
    expect(next.length).toBeGreaterThan(0);
    expect(next.every((h) => h.color?.includes('--pl-hand-'))).toBe(true);
    const midis = highlights.map((h) => h.midi);
    expect(new Set(midis).size).toBe(midis.length);
  });
});

describe('teclado guía con una mano en silencio o con otro acorde', () => {
  const right = voiceHand([buildChord(0, 'major')], 'right', 4)[0] ?? null;
  const left = voiceHand([buildChord(9, 'minor')], 'left', 3)[0] ?? null;

  it('una mano callada no pinta teclas y la otra sí', () => {
    const plan = pairHands(right, null, { right: 4, left: 3 });
    const highlights = handGuideHighlights({
      plan,
      next: null,
      verdicts: null,
      anticipate: false,
      notation: 'americana',
    });
    expect(highlights).toHaveLength(3);
    expect(highlights.every((h) => h.color === 'var(--pl-hand-right)')).toBe(true);
  });

  it('cada mano pinta su propio acorde y el siguiente solo de la que se anticipa', () => {
    const plan = pairHands(right, left, { right: 4, left: 3 });
    const next = pairHands(null, voiceHand([buildChord(5, 'major')], 'left', 3)[0] ?? null, {
      right: 4,
      left: 3,
    });
    const highlights = handGuideHighlights({
      plan,
      next,
      verdicts: null,
      anticipate: true,
      notation: 'americana',
    });
    const names = (color: string) =>
      highlights.filter((h) => h.color?.includes(color) && h.mark !== '▸').map((h) => h.label);
    expect(names('hand-right')).toEqual(['C', 'E', 'G']);
    expect(names('hand-left')).toEqual(['A', 'C', 'E']);
    expect(highlights.some((h) => h.mark === '▸' && h.color?.includes('hand-left'))).toBe(true);
    expect(highlights.some((h) => h.mark === '▸' && h.color?.includes('hand-right'))).toBe(false);
  });
});

describe('notas correctas en otra octava', () => {
  const chord = buildChord(0, 'major');
  const target = { chord, inversion: 0, midi: [60, 64, 67] };
  const NOTATION = 'americana' as const;

  it('la misma nota en otra octava se dibuja donde suena, con su papel y ✓, y da por tocada la de la guía', () => {
    const verdict = validate(target, [72, 76], DEFAULT_VALIDATION);
    const highlights = guideHighlights({
      target,
      next: null,
      verdict,
      anticipate: false,
      notation: NOTATION,
    });
    const byMidi = new Map(highlights.map((h) => [h.midi, h]));
    // Do5 y Mi5 suenan: se ven con ✓ y el papel que tienen en el acorde.
    expect(byMidi.get(72)).toMatchObject({ role: 'root', mark: '✓', label: 'C' });
    expect(byMidi.get(76)).toMatchObject({ role: 'third', mark: '✓', label: 'E' });
    expect(byMidi.get(72)?.description).toContain('otra octava');
    // Las teclas de la guía cuyas notas ya suenan en otra octava cuentan como tocadas; Sol sigue pendiente.
    expect(byMidi.get(60)?.mark).toBe('✓');
    expect(byMidi.get(64)?.mark).toBe('✓');
    expect(byMidi.get(67)?.mark).toBeUndefined();
    expect(highlights).toHaveLength(5);
  });

  it('sin tocar nada no se da nada por tocado', () => {
    const verdict = validate(target, [], DEFAULT_VALIDATION);
    const highlights = guideHighlights({
      target,
      next: null,
      verdict,
      anticipate: false,
      notation: NOTATION,
    });
    expect(highlights).toHaveLength(3);
    expect(highlights.every((h) => h.mark === undefined)).toBe(true);
  });

  it('con la octava exacta una nota de otra octava sobra y no cuenta como tocada', () => {
    const verdict = validate(target, [72], { ...DEFAULT_VALIDATION, octave: 'exact' });
    const highlights = guideHighlights({
      target,
      next: null,
      verdict,
      anticipate: false,
      notation: NOTATION,
    });
    expect(highlights.find((h) => h.midi === 72)?.mark).toBe('✕');
    expect(highlights.find((h) => h.midi === 60)?.mark).toBeUndefined();
  });

  it('a dos manos cada nota en otra octava lleva el color de su mano', () => {
    const plan = pairHands(
      voiceHand([chord], 'right', 4)[0] ?? null,
      voiceHand([chord], 'left', 3)[0] ?? null,
      { right: 4, left: 3 },
    );
    const verdicts = {
      right: validate(plan.right!, [plan.right!.midi![0]! + 12], DEFAULT_VALIDATION),
      left: validate(plan.left!, [], DEFAULT_VALIDATION),
    };
    const highlights = handGuideHighlights({
      plan,
      next: null,
      verdicts,
      anticipate: false,
      notation: NOTATION,
    });
    const played = highlights.find((h) => h.midi === plan.right!.midi![0]! + 12);
    expect(played).toMatchObject({ mark: '✓', color: 'var(--pl-hand-right)' });
    expect(played?.description).toContain('mano derecha');
    expect(played?.description).toContain('otra octava');
  });
});
