import { fireEvent, render, screen } from '@testing-library/svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SilentAudioOut } from '../../src/engines/audio-out';

const engine = vi.hoisted(() => ({ current: null as unknown as SilentAudioOut }));

vi.mock('../../src/state/audio.svelte', async () => {
  const { SilentAudioOut } = await import('../../src/engines/audio-out');
  engine.current = new SilentAudioOut();
  return { audio: { engine: engine.current, status: 'idle' } };
});

const { db } = await import('../../src/data/db');
const { mastery } = await import('../../src/state/mastery.svelte');
const { router } = await import('../../src/state/router.svelte');
const { default: Laboratorio } = await import('../../src/ui/surfaces/Laboratorio.svelte');

beforeEach(async () => {
  router.mode = 'explorar';
  engine.current.calls = [];
  await db.chordMastery.clear();
  mastery.records.clear();
  mastery.loaded = false;
});

describe('Laboratorio', () => {
  it('no añade pantallas: los modos y el contenido viven en la misma superficie', () => {
    render(Laboratorio);
    expect(screen.getByRole('radio', { name: 'Explorar' })).toBeChecked();
    expect(screen.getByRole('radio', { name: 'Escuchar' })).toBeEnabled();
    expect(screen.getByRole('radio', { name: 'Tocar' })).toBeEnabled();
    expect(screen.getByTestId('explore-mode')).toBeInTheDocument();
  });

  it('ya no incluye la ruta sugerida', () => {
    render(Laboratorio);
    expect(screen.queryByTestId('route-bar')).not.toBeInTheDocument();
    expect(screen.queryByText('Ruta sugerida')).not.toBeInTheDocument();
  });

  it('cambiar de modo abre el reto auditivo', async () => {
    render(Laboratorio);
    await fireEvent.click(screen.getByRole('radio', { name: 'Escuchar' }));
    expect(screen.getByTestId('ear-mode')).toBeInTheDocument();
    expect(router.mode).toBe('escuchar');
  });
});
