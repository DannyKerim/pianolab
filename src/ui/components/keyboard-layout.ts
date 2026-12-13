/** Geometría del teclado en unidades de tecla blanca. Sin DOM, para poder probarla. */

/** El piano completo de 88 teclas: del La0 (21) al Do8 (108). Todas las vistas lo dibujan entero, toques con 61 teclas o con 88. */
export const PIANO_LOW_MIDI = 21;
export const PIANO_HIGH_MIDI = 108;

const BLACK_PITCH_CLASSES = new Set([1, 3, 6, 8, 10]);

export const BLACK_KEY_WIDTH = 0.62;

export interface KeyGeometry {
  midi: number;
  isBlack: boolean;
  /** Posición izquierda en unidades de tecla blanca. */
  left: number;
  /** Ancho en unidades de tecla blanca. */
  width: number;
  /** Índice de la tecla blanca (para una negra, el de la blanca que tiene a su izquierda). */
  whiteIndex: number;
}

export function isBlackKey(midi: number): boolean {
  return BLACK_PITCH_CLASSES.has(((midi % 12) + 12) % 12);
}

/** Teclas de `low` a `high` ambos incluidos. `low` debe ser una tecla blanca. */
export function buildKeys(low: number, high: number): KeyGeometry[] {
  const keys: KeyGeometry[] = [];
  let whites = 0;
  for (let midi = low; midi <= high; midi++) {
    if (isBlackKey(midi)) {
      keys.push({
        midi,
        isBlack: true,
        left: whites - BLACK_KEY_WIDTH / 2,
        width: BLACK_KEY_WIDTH,
        whiteIndex: whites - 1,
      });
    } else {
      keys.push({ midi, isBlack: false, left: whites, width: 1, whiteIndex: whites });
      whites++;
    }
  }
  return keys;
}

export function countWhiteKeys(low: number, high: number): number {
  let count = 0;
  for (let midi = low; midi <= high; midi++) if (!isBlackKey(midi)) count++;
  return count;
}

/** Cuántas teclas blancas caben en un ancho: entre 1,5 octavas en móvil y todo el rango en escritorio. */
export function visibleWhiteKeys(width: number, total: number, minKeyWidth = 34): number {
  if (width <= 0) return Math.min(total, 11);
  return Math.max(Math.min(11, total), Math.min(total, Math.round(width / minKeyWidth)));
}

/** Primera tecla blanca visible para que las notas indicadas queden centradas. */
export function centeredStart(
  keys: readonly KeyGeometry[],
  midis: readonly number[],
  visible: number,
  total: number,
): number {
  const maxStart = Math.max(0, total - visible);
  const positions = midis
    .map((midi) => keys.find((key) => key.midi === midi))
    .filter((key): key is KeyGeometry => key !== undefined)
    .map((key) => key.left + key.width / 2);
  if (positions.length === 0) {
    // Sin notas relevantes: ventana centrada en el rango completo.
    return Math.round(maxStart / 2);
  }
  const center = (Math.min(...positions) + Math.max(...positions)) / 2;
  return Math.min(maxStart, Math.max(0, Math.round(center - visible / 2)));
}

/**
 * Mueve la ventana lo justo para que las notas indicadas queden dentro, si caben. Si no caben
 * todas a la vez, la deja como está.
 */
export function includeRange(
  start: number,
  keys: readonly KeyGeometry[],
  midis: readonly number[],
  visible: number,
  total: number,
): number {
  const wanted = keys.filter((key) => midis.includes(key.midi));
  if (wanted.length === 0) return start;
  const low = Math.min(...wanted.map((key) => key.left));
  const high = Math.max(...wanted.map((key) => key.left + key.width));
  if (high - low > visible) return start;
  const maxStart = Math.max(0, total - visible);
  if (low < start) return Math.min(maxStart, Math.max(0, Math.floor(low)));
  if (high > start + visible) return Math.min(maxStart, Math.max(0, Math.ceil(high - visible)));
  return start;
}

/** Teclado del PC como piano: fila A-S-D-F para blancas y W-E-T-Y-U para negras, como en el plan. */
export const PC_KEY_OFFSETS: Record<string, number> = {
  KeyA: 0,
  KeyW: 1,
  KeyS: 2,
  KeyE: 3,
  KeyD: 4,
  KeyF: 5,
  KeyT: 6,
  KeyG: 7,
  KeyY: 8,
  KeyH: 9,
  KeyU: 10,
  KeyJ: 11,
  KeyK: 12,
  KeyO: 13,
  KeyL: 14,
  KeyP: 15,
  Semicolon: 16,
  Quote: 17,
};
