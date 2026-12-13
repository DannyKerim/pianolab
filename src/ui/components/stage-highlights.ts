import type { ChordTarget, Hand, HandPlan, Verdict } from '../../core/practice';
import { formatNote, sharpName, spokenNote, type Chord, type Notation } from '../../core/theory';
import type { KeyHighlight, KeyRole } from './Keyboard.svelte';

const ROLE_VAR: Record<KeyRole, string> = {
  root: 'var(--pl-int-root)',
  third: 'var(--pl-int-third)',
  fifth: 'var(--pl-int-fifth)',
  seventh: 'var(--pl-int-seventh)',
  ext: 'var(--pl-int-ext)',
  bass: 'var(--pl-int-bass)',
};

const ROLE_TEXT: Record<KeyRole, string> = {
  root: 'raíz',
  third: 'tercera',
  fifth: 'quinta',
  seventh: 'séptima',
  ext: 'extensión',
  bass: 'bajo',
};

function noteInfo(chord: Chord, midi: number, lowest: boolean): { role: KeyRole; name: string } {
  const pitchClass = ((midi % 12) + 12) % 12;
  const found = chord.notes.find((note) => note.pitchClass === pitchClass);
  const name =
    found?.name ??
    (chord.bass?.pitchClass === pitchClass ? chord.bass.name : sharpName(pitchClass));
  // El bajo escrito ("C/E") se marca como bajo en la tecla más grave.
  if (chord.bass && lowest && chord.bass.pitchClass === pitchClass) return { role: 'bass', name };
  return { role: found?.role ?? 'bass', name };
}

/** Las teclas de un acorde con el color y el texto de su papel, para el teclado guía. */
export function chordHighlights(
  target: ChordTarget,
  notation: Notation,
  options: {
    next?: boolean;
    correct?: ReadonlySet<number>;
    /** Notas del objetivo que todavía faltan: el resto cuenta como tocado, aunque suene en otra octava. */
    missing?: ReadonlySet<number>;
    hand?: Hand;
  } = {},
): KeyHighlight[] {
  const midis = [...(target.midi ?? [])].sort((a, b) => a - b);
  const hand = options.hand;
  const own = hand ? `var(--pl-hand-${hand})` : null;
  const handText = hand ? `, mano ${hand === 'right' ? 'derecha' : 'izquierda'}` : '';
  return midis.map((midi, index) => {
    const { role, name } = noteInfo(target.chord, midi, index === 0);
    const done = options.missing
      ? !options.missing.has(midi)
      : (options.correct?.has(midi) ?? false);
    const description = `${ROLE_TEXT[role]} de ${options.next ? 'el siguiente acorde' : 'este acorde'}${done ? ', ya tocada' : ''}${handText}`;
    // A dos manos el color de la tecla es el de su mano y la inicial la nombra: nunca solo color.
    const base = own ?? ROLE_VAR[role];
    return {
      midi,
      role,
      label: formatNote(name, notation),
      description: `${spokenNote(name, notation)}, ${description}`,
      ...(options.next
        ? {
            // El siguiente acorde se insinúa más pálido y con una flecha.
            color: `color-mix(in srgb, ${base} 45%, var(--pl-key-white))`,
            mark: '▸',
          }
        : own
          ? { color: own, ...(done ? { mark: '✓' } : {}) }
          : done
            ? { mark: '✓' }
            : {}),
    };
  });
}

/** Lo que pide aún el objetivo, o null si no se ha tocado nada (no hay nada que dar por tocado). */
function stillMissing(verdict: Verdict | null | undefined): ReadonlySet<number> | undefined {
  return verdict && verdict.status !== 'empty'
    ? new Set(verdict.missing.map((note) => note.midi))
    : undefined;
}

/**
 * Las notas que suenan y valen para el acorde pero en otra octava que la de la guía: se dibujan
 * donde se tocan, con el color de su papel y ✓, para que ninguna nota correcta quede sin verse.
 */
function otherOctaveHighlights(
  target: ChordTarget,
  verdict: Verdict | null | undefined,
  notation: Notation,
  hand?: Hand,
): KeyHighlight[] {
  if (!verdict) return [];
  const guide = new Set(target.midi ?? []);
  const handText = hand ? `, mano ${hand === 'right' ? 'derecha' : 'izquierda'}` : '';
  return verdict.correct
    .filter((midi) => !guide.has(midi))
    .map((midi) => {
      const { role, name } = noteInfo(target.chord, midi, false);
      return {
        midi,
        role,
        label: formatNote(name, notation),
        mark: '✓',
        ...(hand ? { color: `var(--pl-hand-${hand})` } : {}),
        description: `${spokenNote(name, notation)}, ${ROLE_TEXT[role]} de este acorde tocada en otra octava${handText}`,
      };
    });
}

/**
 * Teclado guía: las notas del acorde que suena (con ✓ en las que ya se tocan y ✕ en las que
 * sobran) y, un pulso antes de que cambie, las del siguiente con más suavidad.
 */
export function guideHighlights(input: {
  target: ChordTarget | null;
  next: ChordTarget | null;
  verdict: Verdict | null;
  anticipate: boolean;
  notation: Notation;
}): KeyHighlight[] {
  const { target, next, verdict, anticipate, notation } = input;
  const result: KeyHighlight[] = [];
  if (target) {
    const missing = stillMissing(verdict);
    result.push(
      ...chordHighlights(target, notation, {
        correct: new Set(verdict?.correct ?? []),
        ...(missing ? { missing } : {}),
      }),
      ...otherOctaveHighlights(target, verdict, notation),
    );
  }
  for (const extra of verdict?.extra ?? []) {
    result.push({
      midi: extra.midi,
      role: 'ext',
      color: 'var(--pl-error)',
      mark: '✕',
      label: formatNote(sharpName(extra.midi % 12), notation),
      description: extra.reason === 'duplicate' ? 'nota repetida, sobra' : 'nota que sobra',
    });
  }
  if (anticipate && next) {
    const taken = new Set(result.map((highlight) => highlight.midi));
    result.push(
      ...chordHighlights(next, notation, { next: true }).filter(
        (highlight) => !taken.has(highlight.midi),
      ),
    );
  }
  return result;
}

/** Teclado guía a dos manos: cada mano con su color, ✓ en lo tocado, ✕ en lo que sobra y el siguiente acorde más pálido. */
export function handGuideHighlights(input: {
  plan: HandPlan | null;
  next: HandPlan | null;
  verdicts: Record<Hand, Verdict> | null;
  anticipate: boolean;
  notation: Notation;
}): KeyHighlight[] {
  const { plan, next, verdicts, anticipate, notation } = input;
  const result: KeyHighlight[] = [];
  for (const hand of ['right', 'left'] as const) {
    const own = plan?.[hand];
    if (own) {
      result.push(
        ...chordHighlights(own, notation, {
          hand,
          correct: new Set(verdicts?.[hand].correct ?? []),
          ...(stillMissing(verdicts?.[hand]) ? { missing: stillMissing(verdicts?.[hand]) } : {}),
        }),
        ...otherOctaveHighlights(own, verdicts?.[hand], notation, hand),
      );
    }
    for (const extra of verdicts?.[hand].extra ?? []) {
      result.push({
        midi: extra.midi,
        role: 'ext',
        color: 'var(--pl-error)',
        mark: '✕',
        label: formatNote(sharpName(extra.midi % 12), notation),
        description: `nota que sobra, mano ${hand === 'right' ? 'derecha' : 'izquierda'}`,
      });
    }
  }
  if (anticipate && next) {
    const taken = new Set(result.map((highlight) => highlight.midi));
    for (const hand of ['right', 'left'] as const) {
      const upcoming = next[hand];
      if (!upcoming) continue;
      result.push(
        ...chordHighlights(upcoming, notation, { next: true, hand }).filter(
          (highlight) => !taken.has(highlight.midi),
        ),
      );
    }
  }
  return result;
}
