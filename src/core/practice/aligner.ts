import {
  DEFAULT_VALIDATION,
  validate,
  type ChordTarget,
  type TimedNotes,
  type ValidationOptions,
  type Verdict,
  type VerdictStatus,
} from './validator';

/**
 * Alineador de acordes tocados y esperados (ADR 0025). Núcleo puro: recibe los acordes de la
 * canción a medida que suenan y la corriente de notas con su marca de tiempo, y decide qué acorde
 * tocado corresponde a qué acorde esperado. No sabe de dónde vienen las notas ni de qué canción.
 */

/** Un acorde de la canción en una vuelta concreta, con el instante en que empieza a sonar. */
export interface ExpectedChord {
  /** Orden dentro de la sesión (0 es el primero que sonó). */
  seq: number;
  /** Posición del acorde en la canción. */
  index: number;
  /** Vuelta del bucle (0 es la primera). */
  loop: number;
  target: ChordTarget;
  /** Instante en que empieza, en ms de la línea de tiempo de las entradas (ADR 0008). */
  startMs: number;
  /** Fin previsto. Al llegar el acorde siguiente, el alineador usa su inicio. */
  endMs: number;
}

export interface AlignedFrame extends TimedNotes {
  /** Entrada que tocó las notas (`midi`, `mic`...). Solo se copia al intento. */
  source?: string;
  /**
   * Instante que cuenta para la puntualidad cuando las notas se acumulan (un arpegio): el de su
   * primer ataque, no el de la nota que completa el acorde (ADR 0029).
   */
  anchor?: number;
}

export type Timing = 'early' | 'onTime' | 'late';

/** Resultado de un acorde esperado: la base de `Attempt` (ADR 0028) y de la puntuación (ADR 0027). */
export interface AlignedAttempt {
  seq: number;
  index: number;
  loop: number;
  /** Estado que puntúa: el armónico, rebajado a parcial si el acierto llegó fuera de tiempo o tras fallar. */
  status: VerdictStatus;
  /** El mejor veredicto de las notas, sin mirar el tiempo. */
  harmonic: VerdictStatus;
  /** Instante del acierto menos el inicio del acorde (modo `follow`, solo con acierto armónico). */
  deviationMs: number | null;
  timing: Timing | null;
  /** Tiempo desde que empieza el acorde hasta el acierto (modo `wait`). */
  reactionMs: number | null;
  /** Intentos fallidos antes del acierto (modo `wait`). */
  tries: number;
  /** Duración del acorde en ms. */
  durationMs: number;
  /** Clases de nota que faltaron en el mejor intento. */
  missing: number[];
  /** Notas que sobraron. */
  extra: number[];
  /** Notas del mejor intento, de grave a aguda. */
  played: number[];
  source: string | null;
  /** Se dio por bueno a mano (micrófono en modo estricto). */
  forced: boolean;
}

/** Cómo se juzgan unas notas frente a un acorde. Por defecto, `validate` con las opciones. */
export type Judge = (target: ChordTarget, notes: readonly number[]) => Verdict;

export interface AlignerOptions {
  /** Ventana de aceptación a cada lado del inicio del acorde, en ms. */
  windowMs: number;
  validation?: ValidationOptions;
  judge?: Judge;
}

const RANK: Record<VerdictStatus, number> = { empty: 0, error: 1, partial: 2, ok: 3 };

interface Candidate {
  t: number;
  /** Instante para la puntualidad, si no es `t`. */
  anchor?: number;
  verdict: Verdict;
  notes: readonly number[];
  source: string | null;
  held: boolean;
}

function judgeOf(options: AlignerOptions): Judge {
  if (options.judge) return options.judge;
  const validation = options.validation ?? DEFAULT_VALIDATION;
  return (target, notes) => validate(target, notes, validation);
}

/** Gana el estado más alto y, a igualdad, el más temprano. */
function better(a: Candidate | null, b: Candidate): boolean {
  if (!a) return true;
  const diff = RANK[b.verdict.status] - RANK[a.verdict.status];
  return diff > 0 || (diff === 0 && b.t < a.t);
}

function emptyAttempt(chord: ExpectedChord, durationMs: number): AlignedAttempt {
  return {
    seq: chord.seq,
    index: chord.index,
    loop: chord.loop,
    status: 'empty',
    harmonic: 'empty',
    deviationMs: null,
    timing: null,
    reactionMs: null,
    tries: 0,
    durationMs,
    missing: [],
    extra: [],
    played: [],
    source: null,
    forced: false,
  };
}

function detailsOf(candidate: Candidate) {
  return {
    missing: candidate.verdict.missing.map((note) => note.pitchClass),
    extra: candidate.verdict.extra.map((note) => note.midi),
    played: [...candidate.notes].sort((a, b) => a - b),
    source: candidate.source,
  };
}

/** Primer índice con `t >= value` en una lista ordenada por tiempo. */
function lowerBound(frames: readonly AlignedFrame[], value: number): number {
  let low = 0;
  let high = frames.length;
  while (low < high) {
    const mid = (low + high) >> 1;
    if ((frames[mid] as AlignedFrame).t < value) low = mid + 1;
    else high = mid;
  }
  return low;
}

/**
 * Modo fluido: la canción sigue al tempo y cada acorde tiene su tramo de tiempo, que empieza
 * `windowMs` antes de su inicio y acaba `windowMs` antes del siguiente. Dentro del tramo gana el
 * mejor veredicto y, a igualdad, el más temprano. Para tolerar adelantos y retrasos, un acierto
 * claro del acorde vecino que cae cerca del cambio se le pasa a ese vecino (el siguiente si se
 * adelantó, el anterior si se retrasó y aún no lo tenía). Un acorde que ya suena al empezar su
 * tramo (repetido y sostenido) cuenta como acierto a tiempo. Como el tramo lo fija el reloj, el
 * alineador se recupera solo cuando el usuario se pierde y vuelve a entrar.
 */
export class FollowAligner {
  readonly #windowMs: number;
  readonly #judge: Judge;
  #chords: ExpectedChord[] = [];
  #frames: AlignedFrame[] = [];
  #done = 0;
  #cache = new Map<string, Verdict>();

  constructor(options: AlignerOptions) {
    this.#windowMs = Math.max(0, options.windowMs);
    this.#judge = judgeOf(options);
  }

  /** Acordes ya cerrados. */
  get finalized(): number {
    return this.#done;
  }

  /** Avisa de que empieza un acorde. El anterior acaba donde empieza este. */
  add(chord: ExpectedChord): void {
    const last = this.#chords.at(-1);
    if (last && chord.startMs > last.startMs) last.endMs = chord.startMs;
    this.#chords.push({ ...chord });
  }

  push(frame: AlignedFrame): void {
    const last = this.#frames.at(-1);
    if (!last || frame.t >= last.t) this.#frames.push(frame);
    else this.#frames.splice(lowerBound(this.#frames, frame.t + 1e-9), 0, frame);
  }

  /** Cierra los acordes a los que ya no puede llegar ninguna nota y devuelve sus resultados. */
  advance(nowMs: number): AlignedAttempt[] {
    const out: AlignedAttempt[] = [];
    while (this.#done < this.#chords.length - 1) {
      const next = this.#done + 1;
      const chord = this.#chords[next] as ExpectedChord;
      if (nowMs < chord.startMs + this.#reach(next)) break;
      out.push(this.#resolve(this.#done));
      this.#done++;
    }
    return out;
  }

  /** Cierra todo lo pendiente (al parar o al terminar la canción). */
  flush(): AlignedAttempt[] {
    const out: AlignedAttempt[] = [];
    while (this.#done < this.#chords.length) {
      out.push(this.#resolve(this.#done));
      this.#done++;
    }
    return out;
  }

  /** Resultado provisional de un acorde aún abierto, para el marcador en vivo. */
  peek(seq: number): AlignedAttempt | null {
    const index = this.#chords.findIndex((chord) => chord.seq === seq);
    return index < this.#done || index < 0 ? null : this.#resolve(index);
  }

  // ---------- Interno ----------

  #start(i: number): number {
    return (this.#chords[i] as ExpectedChord).startMs;
  }

  #end(i: number): number {
    const next = this.#chords[i + 1];
    return next ? next.startMs : (this.#chords[i] as ExpectedChord).endMs;
  }

  #duration(i: number): number {
    return Math.max(0, this.#end(i) - this.#start(i));
  }

  /** Hasta dónde llega un adelanto o un retraso desde el cambio de acorde. */
  #reach(i: number): number {
    return Math.max(this.#windowMs, this.#duration(i) / 2);
  }

  #lo(i: number): number {
    return this.#start(i) - this.#windowMs;
  }

  #hi(i: number): number {
    const next = this.#chords[i + 1];
    return next ? next.startMs - this.#windowMs : (this.#chords[i] as ExpectedChord).endMs;
  }

  #verdict(i: number, frameIndex: number): Verdict {
    const key = `${i}:${frameIndex}`;
    const known = this.#cache.get(key);
    if (known) return known;
    const chord = this.#chords[i] as ExpectedChord;
    const frame = this.#frames[frameIndex] as AlignedFrame;
    const verdict = this.#judge(chord.target, frame.notes);
    this.#cache.set(key, verdict);
    return verdict;
  }

  /** Índices de los fotogramas del tramo propio de un acorde. */
  #own(i: number): number[] {
    const from = lowerBound(this.#frames, this.#lo(i));
    const to = lowerBound(this.#frames, this.#hi(i));
    return Array.from({ length: Math.max(0, to - from) }, (_, k) => from + k);
  }

  #candidate(i: number, frameIndex: number): Candidate | null {
    const frame = this.#frames[frameIndex] as AlignedFrame;
    const verdict = this.#verdict(i, frameIndex);
    // Soltar notas no es un intento: solo cuenta si deja el acorde bien.
    if (frame.onset === false && verdict.status !== 'ok') return null;
    return {
      t: frame.t,
      ...(frame.anchor === undefined ? {} : { anchor: frame.anchor }),
      verdict,
      notes: frame.notes,
      source: frame.source ?? null,
      held: false,
    };
  }

  /**
   * El acorde ya suena cuando empieza y se pulsó antes de su tramo: viene sostenido (un acorde
   * repetido). Cuenta como acierto a tiempo; si no es acierto, no cuenta.
   */
  #held(i: number): Candidate | null {
    const atStart = lowerBound(this.#frames, this.#start(i) + 1e-6) - 1;
    const frame = this.#frames[atStart];
    if (!frame || frame.t >= this.#lo(i) || frame.notes.length === 0) return null;
    const verdict = this.#judge((this.#chords[i] as ExpectedChord).target, frame.notes);
    if (verdict.status !== 'ok') return null;
    return {
      t: this.#start(i),
      verdict,
      notes: frame.notes,
      source: frame.source ?? null,
      held: true,
    };
  }

  /** Lo mejor de su propio tramo, sin préstamos: decide si el acorde ya tenía su acierto. */
  #base(i: number): Candidate | null {
    let best = this.#held(i);
    for (const frameIndex of this.#own(i)) {
      const candidate = this.#candidate(i, frameIndex);
      if (candidate && better(best, candidate)) best = candidate;
    }
    return best;
  }

  /** A qué vecino se pasa un fotograma del tramo de `i`, si a alguno. */
  #stolen(i: number, frameIndex: number): 'next' | 'prev' | null {
    const frame = this.#frames[frameIndex] as AlignedFrame;
    // Soltar notas solo vale para el acorde de su tramo: no es un adelanto ni un retraso.
    if (frame.onset === false || this.#verdict(i, frameIndex).status === 'ok') return null;
    const t = frame.t;
    const reach = this.#reach(i);
    const next = i + 1 < this.#chords.length ? i + 1 : null;
    if (
      next !== null &&
      this.#start(next) - t <= reach &&
      this.#verdict(next, frameIndex).status === 'ok'
    ) {
      return 'next';
    }
    const prev = i > 0 ? i - 1 : null;
    if (
      prev !== null &&
      t - this.#start(i) <= reach &&
      this.#verdict(prev, frameIndex).status === 'ok' &&
      this.#base(prev)?.verdict.status !== 'ok'
    ) {
      return 'prev';
    }
    return null;
  }

  #resolve(i: number): AlignedAttempt {
    const chord = this.#chords[i] as ExpectedChord;
    let best = this.#held(i);
    // Los fotogramas propios que no se llevan los vecinos y los que este acorde toma de ellos.
    const consider = (frameIndex: number) => {
      const candidate = this.#candidate(i, frameIndex);
      if (candidate && better(best, candidate)) best = candidate;
    };
    for (const frameIndex of this.#own(i)) {
      if (this.#stolen(i, frameIndex) === null) consider(frameIndex);
    }
    if (i > 0) {
      for (const frameIndex of this.#own(i - 1)) {
        if (this.#stolen(i - 1, frameIndex) === 'next') consider(frameIndex);
      }
    }
    if (i + 1 < this.#chords.length) {
      for (const frameIndex of this.#own(i + 1)) {
        if (this.#stolen(i + 1, frameIndex) === 'prev') consider(frameIndex);
      }
    }
    return this.#attempt(chord, best, this.#duration(i));
  }

  #attempt(chord: ExpectedChord, best: Candidate | null, durationMs: number): AlignedAttempt {
    const base = emptyAttempt(chord, durationMs);
    if (!best || best.verdict.status === 'empty') return base;
    const harmonic = best.verdict.status;
    const details = detailsOf(best);
    if (harmonic !== 'ok') return { ...base, ...details, status: harmonic, harmonic };
    const deviationMs = Math.round((best.anchor ?? best.t) - chord.startMs);
    const timing: Timing =
      deviationMs < -this.#windowMs ? 'early' : deviationMs > this.#windowMs ? 'late' : 'onTime';
    return {
      ...base,
      ...details,
      // Un acorde correcto fuera de la ventana vale como parcial (ADR 0026).
      status: timing === 'onTime' ? 'ok' : 'partial',
      harmonic,
      deviationMs,
      timing,
    };
  }
}

/** Alinea una interpretación completa (para pruebas y para volver a puntuar una sesión). */
export function alignFollow(
  chords: readonly ExpectedChord[],
  frames: readonly AlignedFrame[],
  options: AlignerOptions,
): AlignedAttempt[] {
  const aligner = new FollowAligner(options);
  for (const chord of chords) aligner.add(chord);
  for (const frame of frames) aligner.push(frame);
  return aligner.flush();
}

interface Pending {
  chord: ExpectedChord;
  tries: number;
  /** Mejor veredicto visto mientras se buscaba el acorde, por si no se llega a acertar. */
  best: Candidate | null;
  /** Notas sobrantes vistas mientras se buscaba. */
  extra: Set<number>;
  /** Hay un intento en curso (desde que se pulsa algo hasta que se suelta todo). */
  span: { rank: number; previous: boolean } | null;
}

/**
 * Modo estricto: la canción espera en cada acorde (ADR 0026) y el alineador lleva un puntero. Un
 * intento va desde que se pulsa algo hasta que se suelta todo; si en ese tiempo no se forma el
 * acorde, cuenta como fallo, salvo si era el acorde anterior repetido. El acierto llega en cuanto
 * las notas forman el acorde, también si ya sonaban al empezar o se tocaron un poco antes.
 */
export class WaitAligner {
  readonly #windowMs: number;
  readonly #judge: Judge;
  #current: Pending | null = null;
  #previous: ChordTarget | null = null;
  #sounding: AlignedFrame | null = null;
  #recent: AlignedFrame[] = [];

  constructor(options: AlignerOptions) {
    this.#windowMs = Math.max(0, options.windowMs);
    this.#judge = judgeOf(options);
  }

  /** Acorde que se espera ahora, o null si ya se acertó o no hay ninguno. */
  get waiting(): ExpectedChord | null {
    return this.#current?.chord ?? null;
  }

  /**
   * Empieza un acorde. Devuelve el resultado del anterior si se quedó sin acertar y, si ya se
   * está tocando bien, el acierto del nuevo.
   */
  open(chord: ExpectedChord): AlignedAttempt[] {
    const out: AlignedAttempt[] = [];
    const closed = this.#close();
    if (closed) out.push(closed);
    this.#current = { chord: { ...chord }, tries: 0, best: null, extra: new Set(), span: null };
    // Tocado un poco antes de que empiece, o sostenido desde el acorde anterior.
    const from = chord.startMs - this.#windowMs;
    const early = this.#recent.filter((frame) => frame.t >= from);
    if (this.#sounding && !early.includes(this.#sounding)) early.push(this.#sounding);
    for (const frame of early) {
      if (frame.notes.length === 0) continue;
      const verdict = this.#judge(chord.target, frame.notes);
      if (verdict.status === 'ok') {
        out.push(this.#hit(frame, verdict, Math.max(frame.t, chord.startMs), false));
        break;
      }
    }
    if (this.#current && this.#sounding && this.#sounding.notes.length > 0) {
      this.#current.span = { rank: 0, previous: true };
    }
    return out;
  }

  /** Nuevas notas. Devuelve el resultado si con ellas se acierta el acorde que se espera. */
  push(frame: AlignedFrame): AlignedAttempt | null {
    this.#sounding = frame;
    this.#recent.push(frame);
    const keepFrom = frame.t - this.#windowMs;
    while (this.#recent.length > 0 && (this.#recent[0] as AlignedFrame).t < keepFrom) {
      this.#recent.shift();
    }
    const pending = this.#current;
    if (!pending) return null;
    if (frame.notes.length === 0) {
      this.#endSpan(pending);
      return null;
    }
    if (!pending.span) pending.span = { rank: 0, previous: false };
    const verdict = this.#judge(pending.chord.target, frame.notes);
    if (verdict.status === 'ok') return this.#hit(frame, verdict, frame.t, false);
    if (frame.onset === false) return null;
    for (const note of verdict.extra) pending.extra.add(note.midi);
    pending.span.rank = Math.max(pending.span.rank, RANK[verdict.status]);
    if (this.#previous && this.#judge(this.#previous, frame.notes).status === 'ok') {
      pending.span.previous = true;
    }
    const candidate: Candidate = {
      t: frame.t,
      verdict,
      notes: frame.notes,
      source: frame.source ?? null,
      held: false,
    };
    if (better(pending.best, candidate)) pending.best = candidate;
    return null;
  }

  /** Da por bueno el acorde que se espera (el detector no lo reconoce). */
  force(nowMs: number): AlignedAttempt | null {
    const pending = this.#current;
    if (!pending) return null;
    const verdict = pending.best?.verdict ?? this.#judge(pending.chord.target, []);
    const attempt = this.#hitAttempt(pending, verdict, nowMs, pending.best, true);
    this.#settle(pending);
    return attempt;
  }

  /** Cierra el acorde pendiente (al parar). */
  flush(): AlignedAttempt[] {
    const closed = this.#close();
    return closed ? [closed] : [];
  }

  // ---------- Interno ----------

  #endSpan(pending: Pending): void {
    const span = pending.span;
    pending.span = null;
    // Repetir el acorde anterior no es un fallo: es la tolerancia a los acordes repetidos.
    if (span && span.rank > RANK.empty && !span.previous) pending.tries++;
  }

  #hit(frame: AlignedFrame, verdict: Verdict, at: number, forced: boolean): AlignedAttempt {
    const pending = this.#current as Pending;
    const candidate: Candidate = {
      t: frame.t,
      verdict,
      notes: frame.notes,
      source: frame.source ?? null,
      held: false,
    };
    const attempt = this.#hitAttempt(pending, verdict, at, candidate, forced);
    this.#settle(pending);
    return attempt;
  }

  #hitAttempt(
    pending: Pending,
    verdict: Verdict,
    at: number,
    candidate: Candidate | null,
    forced: boolean,
  ): AlignedAttempt {
    const chord = pending.chord;
    const base = emptyAttempt(chord, Math.max(0, chord.endMs - chord.startMs));
    const details = candidate ? detailsOf(candidate) : {};
    return {
      ...base,
      ...details,
      extra: [...new Set([...pending.extra, ...verdict.extra.map((note) => note.midi)])].sort(
        (a, b) => a - b,
      ),
      // A la primera vale entero; tras fallar o dado por bueno, como parcial (ADR 0027).
      status: forced || pending.tries > 0 ? 'partial' : 'ok',
      harmonic: forced ? (candidate?.verdict.status ?? 'empty') : 'ok',
      reactionMs: Math.max(0, Math.round(at - chord.startMs)),
      tries: pending.tries,
      forced,
    };
  }

  #settle(pending: Pending): void {
    this.#previous = pending.chord.target;
    this.#current = null;
  }

  #close(): AlignedAttempt | null {
    const pending = this.#current;
    if (!pending) return null;
    this.#endSpan(pending);
    this.#current = null;
    this.#previous = pending.chord.target;
    const chord = pending.chord;
    const base = emptyAttempt(chord, Math.max(0, chord.endMs - chord.startMs));
    const best = pending.best;
    if (!best || best.verdict.status === 'empty') return { ...base, tries: pending.tries };
    return {
      ...base,
      ...detailsOf(best),
      extra: [...pending.extra].sort((a, b) => a - b),
      status: best.verdict.status,
      harmonic: best.verdict.status,
      tries: pending.tries,
    };
  }
}
