import type { ChordMode } from './types';

export interface PlannedNote {
  midi: number;
  /** Segundos desde el inicio hasta el ataque. */
  delay: number;
  duration: number;
}

export const CHORD_DURATION = 1.8;
export const ARPEGGIO_STEP = 0.22;

/**
 * Reparte las notas de un acorde en el tiempo. En bloque atacan todas a la vez; en arpegio
 * suben de grave a agudo y todas terminan a la vez para que se oiga el acorde completo.
 */
export function planChord(midis: readonly number[], mode: ChordMode = 'block'): PlannedNote[] {
  const sorted = [...midis].sort((a, b) => a - b);
  return sorted.map((midi, index) => {
    const delay = mode === 'arpeggio' ? index * ARPEGGIO_STEP : 0;
    return { midi, delay, duration: CHORD_DURATION - delay };
  });
}
