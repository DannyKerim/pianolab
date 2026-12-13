/**
 * Figuras de duración: cómo se escribe un tramo de un compás con redondas, blancas, negras,
 * corcheas y semicorcheas, con puntillo y ligaduras. Las duraciones van en negras.
 */

/** Valor de la figura: 1 redonda, 2 blanca, 4 negra, 8 corchea, 16 semicorchea. */
export type NoteValue = 1 | 2 | 4 | 8 | 16;

export interface DurationPiece {
  /** Desde el inicio del compás, en negras. */
  pos: number;
  /** En negras. */
  len: number;
  value: NoteValue;
  dots: 0 | 1;
}

/** La rejilla más fina que se escribe: la semicorchea. */
const GRID = 0.25;

const CANDIDATES: { len: number; value: NoteValue; dots: 0 | 1 }[] = [
  { len: 4, value: 1, dots: 0 },
  { len: 3, value: 2, dots: 1 },
  { len: 2, value: 2, dots: 0 },
  { len: 1.5, value: 4, dots: 1 },
  { len: 1, value: 4, dots: 0 },
  { len: 0.75, value: 8, dots: 1 },
  { len: 0.5, value: 8, dots: 0 },
  { len: 0.25, value: 16, dots: 0 },
];

const EPS = 1e-6;

/** Ajusta a la rejilla de semicorcheas. */
function quantize(quarters: number): number {
  return Math.round(quarters / GRID) * GRID;
}

function isMultiple(value: number, unit: number): boolean {
  const ratio = value / unit;
  return Math.abs(ratio - Math.round(ratio)) < EPS;
}

/**
 * Reparte un tramo (`pos` y `len` en negras desde el inicio del compás) en figuras ligadas. Toma
 * la mayor que cabe y que empieza en un sitio natural: una figura más larga que el pulso
 * (`beatQuarters`) empieza en un pulso; una más corta, en un múltiplo de sí misma dentro de su
 * pulso y sin cruzarlo. La redonda y la blanca con puntillo, solo al principio del compás.
 */
export function splitDuration(
  pos: number,
  len: number,
  beatQuarters: number,
  barQuarters: number,
): DurationPiece[] {
  const pieces: DurationPiece[] = [];
  let at = quantize(pos);
  const end = Math.min(barQuarters, Math.max(at + GRID, quantize(pos + len)));
  while (at < end - EPS) {
    const left = end - at;
    const chosen =
      CANDIDATES.find((candidate) => {
        if (candidate.len > left + EPS) return false;
        if (candidate.len >= 3 && at > EPS) return false;
        if (candidate.len > beatQuarters + EPS) return isMultiple(at, beatQuarters);
        // Dentro del pulso: empieza en un múltiplo de sí misma y no cruza al pulso siguiente.
        const offset = at - Math.floor(at / beatQuarters + EPS) * beatQuarters;
        return isMultiple(offset, candidate.len) && offset + candidate.len <= beatQuarters + EPS;
      }) ?? (CANDIDATES.at(-1) as (typeof CANDIDATES)[number]);
    pieces.push({ pos: at, len: chosen.len, value: chosen.value, dots: chosen.dots });
    at += chosen.len;
  }
  return pieces;
}

/** Está en la rejilla de semicorcheas. */
export function onGrid(quarters: number): boolean {
  return isMultiple(quarters, GRID);
}

/**
 * Figura de tresillo de una duración que no cabe en la rejilla: tres de ellas ocupan lo que dos
 * de la figura (4/3 de negra es una blanca de tresillo). Null si no es un tresillo simple.
 */
export function tupletValue(quarters: number): NoteValue | null {
  const scaled = quarters * 1.5;
  const found = CANDIDATES.find(
    (candidate) => !candidate.dots && Math.abs(candidate.len - scaled) < EPS,
  );
  return found && found.value >= 2 ? found.value : null;
}

/** Grupos de figuras que se unen con barra: los que caben en el mismo pulso (o en la negra). */
export function beamUnit(beatQuarters: number): number {
  return beatQuarters >= 1 ? beatQuarters : 1;
}
