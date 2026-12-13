/** Repetición espaciada con el sistema Leitner (apartado 2.2 del plan). Núcleo puro. */

export const MAX_LEVEL = 5;
export const DAY_MS = 86_400_000;

/** Tipos de elemento que se pueden dominar. */
export type MasteryKind = 'quality' | 'degree' | 'chord';

export interface MasteryRecord {
  /** Identificador del elemento: "quality:minor:all", "degree:major:5". */
  id: string;
  kind: MasteryKind;
  /** Caja de Leitner, de 0 (por aprender) a 5 (dominado). */
  level: number;
  /** Instante (ms desde 1970) a partir del cual toca repasarlo. */
  dueAt: number;
  hits: number;
  misses: number;
  updatedAt: number;
}

/** Espera hasta el siguiente repaso según la caja a la que se llega. */
const REVIEW_INTERVALS_MS = [0, 1 * DAY_MS, 3 * DAY_MS, 7 * DAY_MS, 14 * DAY_MS, 30 * DAY_MS];

export function reviewInterval(level: number): number {
  return REVIEW_INTERVALS_MS[Math.min(MAX_LEVEL, Math.max(0, level))] ?? 0;
}

function emptyRecord(id: string, kind: MasteryKind, now: number): MasteryRecord {
  return { id, kind, level: 0, dueAt: now, hits: 0, misses: 0, updatedAt: now };
}

/**
 * Registra una respuesta. Un acierto sube una caja y aplaza el repaso; un fallo vuelve a la
 * caja 0 y deja el elemento pendiente de inmediato, para que reaparezca pronto.
 */
export function recordAnswer(
  previous: MasteryRecord | undefined,
  id: string,
  kind: MasteryKind,
  correct: boolean,
  now: number,
): MasteryRecord {
  const base = previous ?? emptyRecord(id, kind, now);
  if (!correct) {
    return { ...base, level: 0, dueAt: now, misses: base.misses + 1, updatedAt: now };
  }
  const level = Math.min(MAX_LEVEL, base.level + 1);
  return {
    ...base,
    level,
    dueAt: now + reviewInterval(level),
    hits: base.hits + 1,
    updatedAt: now,
  };
}

/**
 * Caja efectiva: baja una por cada intervalo completo de retraso en el repaso, porque lo que
 * no se repasa se olvida. Sin registro, 0.
 */
export function effectiveLevel(record: MasteryRecord | undefined, now: number): number {
  if (!record) return 0;
  const overdue = now - record.dueAt;
  if (overdue <= 0) return record.level;
  const period = Math.max(reviewInterval(record.level), DAY_MS);
  return Math.max(0, record.level - Math.floor(overdue / period));
}

/**
 * Elige qué practicar. Lo pendiente de repaso (lo fallado, en caja 0, antes que lo demás)
 * tiene prioridad y las cajas bajas pesan más; si no hay nada pendiente, se prefiere lo que
 * aún no se ha visto y, si ya está todo visto, decide el azar entre todo. Así la secuencia
 * no cae en un patrón fijo (mayor, menor, mayor, menor). `avoid` evita repetir el elemento
 * recién preguntado.
 */
export function pickNext(
  ids: readonly string[],
  records: ReadonlyMap<string, MasteryRecord>,
  now: number,
  rng: () => number = Math.random,
  avoid?: string,
): string {
  if (ids.length === 0) throw new Error('No hay elementos que elegir');
  const candidates = ids.length > 1 ? ids.filter((id) => id !== avoid) : [...ids];

  const due = candidates.filter((id) => {
    const record = records.get(id);
    return record !== undefined && record.dueAt <= now;
  });
  if (due.length > 0) {
    return pickWeighted(due, (id) => MAX_LEVEL + 1 - effectiveLevel(records.get(id), now), rng);
  }

  const unseen = candidates.filter((id) => !records.has(id));
  const pool = unseen.length > 0 ? unseen : candidates;
  return pool[Math.floor(rng() * pool.length)] as string;
}

/** Elige al azar con más probabilidad para los de mayor peso. */
function pickWeighted(ids: string[], weight: (id: string) => number, rng: () => number): string {
  const total = ids.reduce((sum, id) => sum + weight(id), 0);
  let remaining = rng() * total;
  for (const id of ids) {
    remaining -= weight(id);
    if (remaining < 0) return id;
  }
  return ids.at(-1) as string;
}

/** Nombre de cada caja de Leitner, de 0 a 5, para mostrarlo junto al número. */
export const LEVEL_NAMES = [
  'Por aprender',
  'Empezando',
  'Practicando',
  'Afianzando',
  'Casi dominado',
  'Dominado',
] as const;

/** Caja efectiva desde la que se considera que un elemento está dominado. */
export const DOMINATED_LEVEL = 4;

/** Lo que se enseña del dominio de un elemento. */
export interface MasteryView {
  /** Tiene al menos un registro (se ha respondido alguna vez). */
  seen: boolean;
  /** Caja efectiva: baja con los repasos vencidos. */
  level: number;
  name: string;
  /** Toca repasarlo. */
  due: boolean;
  hits: number;
  misses: number;
}

export function masteryView(record: MasteryRecord | undefined, now: number): MasteryView {
  const level = effectiveLevel(record, now);
  return {
    seen: record !== undefined,
    level,
    name: LEVEL_NAMES[level] ?? LEVEL_NAMES[0],
    due: record !== undefined && record.dueAt <= now,
    hits: record?.hits ?? 0,
    misses: record?.misses ?? 0,
  };
}

/** Dominio agregado de un nivel de la ruta (un conjunto de elementos). */
export interface PoolMastery {
  total: number;
  /** Elementos con algún registro. */
  seen: number;
  /** Elementos en la caja `DOMINATED_LEVEL` o más. */
  dominated: number;
  /** Elementos que toca repasar. */
  due: number;
  /** Caja efectiva media de todos los elementos (los no vistos cuentan 0). */
  average: number;
}

export function poolMastery(
  ids: readonly string[],
  records: ReadonlyMap<string, MasteryRecord>,
  now: number,
): PoolMastery {
  const views = ids.map((id) => masteryView(records.get(id), now));
  const sum = views.reduce((total, view) => total + view.level, 0);
  return {
    total: ids.length,
    seen: views.filter((view) => view.seen).length,
    dominated: views.filter((view) => view.level >= DOMINATED_LEVEL).length,
    due: views.filter((view) => view.due).length,
    average: ids.length === 0 ? 0 : Math.round((sum / ids.length) * 10) / 10,
  };
}
