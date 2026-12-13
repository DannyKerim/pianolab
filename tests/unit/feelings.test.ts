import { describe, expect, it } from 'vitest';
import { COMPARE_WITH, FEELINGS, feelingOf } from '../../src/content/feelings';
import { CHORD_QUALITIES } from '../../src/core/theory';

describe('catálogo de sensaciones', () => {
  it('tiene una entrada por cada calidad de acorde', () => {
    expect(Object.keys(FEELINGS).sort()).toEqual([...CHORD_QUALITIES].sort());
  });

  it.each([...CHORD_QUALITIES])('%s tiene descripción, etiquetas y referencias', (quality) => {
    const feeling = feelingOf(quality);
    expect(feeling.description.length).toBeGreaterThan(40);
    expect(feeling.description.length).toBeLessThan(260);
    expect(feeling.moods.length).toBeGreaterThanOrEqual(2);
    expect(feeling.references.length).toBeGreaterThanOrEqual(2);
    expect(feeling.references.length).toBeLessThanOrEqual(3);
    for (const reference of feeling.references) {
      expect(reference.title).not.toBe('');
      expect(reference.artist).not.toBe('');
    }
  });

  it('cada calidad se compara con otras dos o tres distintas de sí misma', () => {
    for (const quality of CHORD_QUALITIES) {
      const others = COMPARE_WITH[quality];
      expect(others.length).toBeGreaterThanOrEqual(2);
      expect(others).not.toContain(quality);
    }
  });

  it('respeta el estilo de redacción (sin raya ni muletillas)', () => {
    const text = JSON.stringify(FEELINGS);
    expect(text).not.toMatch(/[—§]/);
  });
});
