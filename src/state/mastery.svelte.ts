import { SvelteMap } from 'svelte/reactivity';
import {
  masteryView,
  poolMastery,
  recordAnswer,
  type MasteryKind,
  type MasteryRecord,
  type MasteryView,
  type PoolMastery,
} from '../core/practice';
import { db } from '../data/db';
import { createMasteryRepo, type MasteryRepo } from '../data/mastery-repo';

/** Dominio de cada elemento, en memoria y sincronizado con IndexedDB. */
export class MasteryState {
  records = new SvelteMap<string, MasteryRecord>();
  loaded = $state(false);
  #repo: MasteryRepo;

  constructor(repo: MasteryRepo) {
    this.#repo = repo;
  }

  async load(): Promise<void> {
    const stored = await this.#repo.all();
    this.records.clear();
    for (const record of stored) this.records.set(record.id, record);
    this.loaded = true;
  }

  /** Dominio de un elemento (con la caja efectiva a esta hora). Lee `records`, así que es reactivo. */
  view(id: string): MasteryView {
    return masteryView(this.records.get(id), Date.now());
  }

  /** Dominio agregado de un nivel de la ruta. */
  pool(ids: readonly string[]): PoolMastery {
    return poolMastery(ids, this.records, Date.now());
  }

  /** Anota la respuesta al momento en memoria y la guarda después, para que la siguiente pregunta ya la tenga en cuenta. */
  async answer(id: string, kind: MasteryKind, correct: boolean): Promise<void> {
    this.records.set(id, recordAnswer(this.records.get(id), id, kind, correct, Date.now()));
    const record = await this.#repo.answer(id, kind, correct);
    this.records.set(record.id, record);
  }
}

export const mastery = new MasteryState(createMasteryRepo(db));
