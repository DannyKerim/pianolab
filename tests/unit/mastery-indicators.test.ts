import { render, screen } from '@testing-library/svelte';
import { describe, expect, it } from 'vitest';
import {
  DAY_MS,
  DOMINATED_LEVEL,
  LEVEL_NAMES,
  masteryView,
  poolMastery,
  type MasteryRecord,
} from '../../src/core/practice';
import MasteryBadge from '../../src/ui/components/MasteryBadge.svelte';
import PoolMasterySummary from '../../src/ui/components/PoolMasterySummary.svelte';

const NOW = 1_000_000_000_000;

function record(id: string, level: number, dueAt = NOW + DAY_MS): MasteryRecord {
  return { id, kind: 'chord', level, dueAt, hits: level, misses: 1, updatedAt: NOW };
}

describe('masteryView y poolMastery', () => {
  it('sin registro: sin practicar, nivel 0', () => {
    expect(masteryView(undefined, NOW)).toMatchObject({ seen: false, level: 0, due: false });
  });

  it('el nivel efectivo baja con el repaso vencido', () => {
    const fresh = masteryView(record('chord:C', 3, NOW + DAY_MS), NOW);
    expect(fresh).toMatchObject({ level: 3, due: false, name: LEVEL_NAMES[3] });
    const late = masteryView(record('chord:C', 3, NOW - 8 * DAY_MS), NOW);
    expect(late.level).toBeLessThan(3);
    expect(late.due).toBe(true);
  });

  it('resume un nivel de la ruta', () => {
    const records = new Map([
      ['chord:C', record('chord:C', 5)],
      ['chord:F', record('chord:F', DOMINATED_LEVEL)],
      ['chord:G', record('chord:G', 1, NOW - 1)],
    ]);
    const summary = poolMastery(['chord:C', 'chord:F', 'chord:G', 'chord:Am'], records, NOW);
    expect(summary).toMatchObject({ total: 4, seen: 3, dominated: 2, due: 1 });
    expect(summary.average).toBe(2.5);
  });
});

describe('MasteryBadge', () => {
  it('dice el nivel con texto y con casillas llenas', () => {
    render(MasteryBadge, { view: masteryView(record('chord:C', 3), NOW) });
    const badge = screen.getByTestId('mastery-badge');
    expect(badge).toHaveTextContent('Nivel 3 de 5 · Afianzando');
    expect(badge.querySelectorAll('.bg-accent')).toHaveLength(3);
    expect(badge.querySelectorAll('[aria-hidden="true"] > span')).toHaveLength(5);
  });

  it('sin registro se lee «Sin practicar» y ninguna casilla llena', () => {
    render(MasteryBadge, { view: masteryView(undefined, NOW) });
    const badge = screen.getByTestId('mastery-badge');
    expect(badge).toHaveTextContent('Sin practicar');
    expect(badge.querySelectorAll('.bg-accent')).toHaveLength(0);
  });

  it('el modo compacto deja el texto completo para lectores de pantalla', () => {
    render(MasteryBadge, { view: masteryView(record('chord:C', 2, NOW - 1), NOW), compact: true });
    const badge = screen.getByTestId('mastery-badge');
    expect(badge.querySelector('.sr-only')).toHaveTextContent(/toca repasar/);
  });
});

describe('PoolMasterySummary', () => {
  it('muestra una barra con el valor y el texto', () => {
    render(PoolMasterySummary, {
      summary: { total: 6, seen: 4, dominated: 3, due: 1, average: 2.5 },
      noun: 'acordes',
    });
    expect(screen.getByTestId('pool-mastery')).toHaveTextContent('Dominas 3 de 6 acordes');
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '3');
  });
});
