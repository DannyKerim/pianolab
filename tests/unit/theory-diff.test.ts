import { describe, expect, it } from 'vitest';
import { buildTriad, describeChange, describeDiff, diffTriads } from '../../src/core/theory';

describe('diffTriads', () => {
  it('mayor a menor baja la tercera un semitono', () => {
    const diff = diffTriads(buildTriad(4, 'major'), buildTriad(4, 'minor'));
    expect(diff.sameRoot).toBe(true);
    expect(diff.changes).toHaveLength(1);
    expect(diff.changes[0]).toMatchObject({ role: 'third', movement: -1 });
    expect(describeDiff(diff, 'latina')).toEqual([
      'la tercera baja de Sol# a Sol: de 4 a 3 semitonos',
    ]);
  });

  it('explica el ejemplo del plan: la tercera de Mi baja a Mib', () => {
    const [change] = diffTriads(buildTriad(0, 'major'), buildTriad(0, 'minor')).changes;
    expect(describeChange(change!, true, 'latina')).toBe(
      'la tercera baja de Mi a Mib: de 4 a 3 semitonos',
    );
  });

  it('mayor a aumentada sube la quinta', () => {
    const diff = diffTriads(buildTriad(0, 'major'), buildTriad(0, 'augmented'));
    expect(diff.changes).toHaveLength(1);
    expect(describeDiff(diff, 'americana')).toEqual([
      'la quinta sube de G a G#: de 7 a 8 semitonos',
    ]);
  });

  it('mayor a disminuida mueve tercera y quinta', () => {
    const diff = diffTriads(buildTriad(0, 'major'), buildTriad(0, 'diminished'));
    expect(diff.changes.map((change) => [change.role, change.movement])).toEqual([
      ['third', -1],
      ['fifth', -1],
    ]);
  });

  it('menor a aumentada sube tercera y quinta', () => {
    const diff = diffTriads(buildTriad(9, 'minor'), buildTriad(9, 'augmented'));
    expect(diff.changes.map((change) => [change.role, change.movement])).toEqual([
      ['third', 1],
      ['fifth', 1],
    ]);
  });

  it('disminuida a aumentada sube la tercera y la quinta dos semitonos', () => {
    const diff = diffTriads(buildTriad(0, 'diminished'), buildTriad(0, 'augmented'));
    expect(diff.changes.map((change) => change.movement)).toEqual([1, 2]);
  });

  it('un acorde idéntico no produce cambios', () => {
    expect(diffTriads(buildTriad(7, 'minor'), buildTriad(7, 'minor')).changes).toEqual([]);
  });

  it('con otra raíz mueve las tres voces por el camino más corto', () => {
    const diff = diffTriads(buildTriad(0, 'major'), buildTriad(7, 'major'));
    expect(diff.sameRoot).toBe(false);
    expect(diff.changes.map((change) => change.movement)).toEqual([-5, -5, -5]);
    expect(describeDiff(diff, 'americana')[0]).toBe('la raíz baja de C a G: 5 semitonos');
  });

  it('usa singular para un semitono', () => {
    const diff = diffTriads(buildTriad(0, 'major'), buildTriad(1, 'major'));
    expect(describeDiff(diff, 'americana')[0]).toBe('la raíz sube de C a Db: 1 semitono');
  });
});
