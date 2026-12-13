import { CHORD_QUALITIES, buildChord, withBass } from './chords';
import type { Chord } from './types';

/**
 * Reconoce el acorde que forman unas notas MIDI (de cualquier octava y orden). Compara
 * las clases de nota con cada raíz y calidad conocidas; si la nota más grave no es la raíz,
 * devuelve el acorde con bajo (Do/Mi). Con varias lecturas posibles gana la que tiene
 * la raíz en el bajo y, después, la calidad que se ofrece antes en los selectores.
 * Devuelve null con menos de dos clases de nota distintas o si no encaja ninguna calidad.
 */
export function detectChord(midis: readonly number[]): Chord | null {
  if (midis.length === 0) return null;
  const lowest = Math.min(...midis);
  const bassPc = ((lowest % 12) + 12) % 12;
  const pcs = new Set(midis.map((midi) => ((midi % 12) + 12) % 12));
  if (pcs.size < 2) return null;

  let best: { chord: Chord; rank: number } | null = null;
  for (const root of pcs) {
    for (const [order, quality] of CHORD_QUALITIES.entries()) {
      const chord = buildChord(root, quality);
      const chordPcs = new Set(chord.notes.map((note) => note.pitchClass));
      if (chordPcs.size !== pcs.size || [...pcs].some((pc) => !chordPcs.has(pc))) continue;
      const rank = (root === bassPc ? 0 : 100) + order;
      if (!best || rank < best.rank) best = { chord, rank };
    }
  }
  if (!best) return null;

  const bass = best.chord.notes.find((note) => note.pitchClass === bassPc);
  return bass && bassPc !== best.chord.rootPitchClass
    ? withBass(best.chord, bass.name)
    : best.chord;
}
