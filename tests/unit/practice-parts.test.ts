import { describe, expect, it } from 'vitest';
import { bassNote, partNotes, partTarget, validatePart } from '../../src/core/practice';
import { parseSong } from '../../src/core/song';
import { buildChord, buildChordFromName } from '../../src/core/theory';
import { buildTargets } from '../../src/state/stage.svelte';

const C = { chord: buildChord(0, 'major'), midi: [60, 64, 67] };
const C_E = buildTargets(parseSong('| C/E |').song)[0]!;
const G_F = buildTargets(parseSong('| G/F |').song)[0]!;

describe('práctica por manos', () => {
  it('el bajo es el escrito o, sin barra, la raíz', () => {
    expect(bassNote(buildChord(9, 'minor')).name).toBe('A');
    expect(bassNote(buildChordFromName('C', 'major', { bass: 'E' })).name).toBe('E');
  });

  it('ambas manos valida como siempre', () => {
    expect(validatePart(C_E, [52, 60, 64, 67], 'both').status).toBe('ok');
    expect(validatePart(C_E, [48, 64, 67], 'both').status).toBe('partial');
  });

  it('solo bajo: vale la raíz en cualquier octava y solo cuenta la nota más grave', () => {
    expect(validatePart(C, [36], 'bass').status).toBe('ok');
    expect(validatePart(C, [48, 64, 67, 72], 'bass').status).toBe('ok');
    expect(validatePart(C, [43], 'bass').status).toBe('error');
    expect(validatePart(C, [], 'bass').status).toBe('empty');
    const target = partTarget(C, 'bass');
    expect(target.midi).toEqual([48]);
    expect(target.chord.bass?.name).toBe('C');
  });

  it('solo bajo con bajo escrito exige ese bajo y no la raíz', () => {
    expect(validatePart(C_E, [40], 'bass').status).toBe('ok');
    expect(validatePart(C_E, [36], 'bass').status).toBe('error');
    const target = partTarget(C_E, 'bass');
    expect((target.midi?.[0] ?? 0) % 12).toBe(4);
    expect(target.midi?.[0]).toBe(C_E.midi?.[0]);
  });

  it('solo acorde: no exige el bajo escrito ni lo cuenta como sobrante', () => {
    expect(validatePart(C_E, [60, 64, 67], 'chord').status).toBe('ok');
    expect(validatePart(G_F, [55, 59, 62], 'chord').status).toBe('ok');
    expect(validatePart(G_F, [41, 55, 59, 62], 'chord').status).toBe('ok');
    expect(validatePart(G_F, [55, 59], 'chord').status).toBe('partial');
    const target = partTarget(G_F, 'chord');
    expect(target.chord.bass).toBeNull();
    expect(target.midi?.some((midi) => midi % 12 === 5)).toBe(false);
    expect(partNotes(G_F, [41, 55, 59, 62], 'chord')).toEqual([55, 59, 62]);
  });
});
