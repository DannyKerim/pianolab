import { fireEvent, render, screen } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import { layoutScore, songScore } from '../../src/core/notation';
import { parseSong } from '../../src/core/song';
import { buildKey, formatNote } from '../../src/core/theory';
import Staff from '../../src/ui/components/Staff.svelte';

function layoutOf(source: string, twoHands: boolean, labels = true) {
  const song = parseSong(source).song;
  const voice = (base: number) => (events: typeof song.events) =>
    events.map((event) => event.chord?.notes.map((note) => base + note.pitchClass) ?? null);
  return layoutScore(
    songScore({
      song,
      key: buildKey(0, 'major'),
      notation: 'latina',
      labels,
      labelOf: (name) => formatNote(name, 'latina').toLowerCase(),
      hands: twoHands
        ? {
            right: {
              events: song.hands?.right ?? song.events,
              midis: voice(60)(song.hands?.right ?? song.events),
            },
            left: {
              events: song.hands?.left ?? song.events,
              midis: voice(48)(song.hands?.left ?? song.events),
            },
          }
        : null,
      midis: voice(60)(song.events),
    }),
  );
}

describe('Staff', () => {
  it('dibuja el cifrado, la letra y las notas con su nombre', () => {
    const layout = layoutOf('{key: C}\n[C]Hola [G]mundo', false);
    render(Staff, { layout });
    expect(screen.getByRole('region', { name: 'Partitura' })).toBeInTheDocument();
    expect(screen.getAllByTestId('staff-chord')).toHaveLength(2);
    expect(screen.getByText('Hola')).toBeInTheDocument();
    expect(screen.getAllByText('sol').length).toBeGreaterThan(0);
  });

  it('sin la pista de nota las cabezas no llevan nombre', () => {
    const layout = layoutOf('{key: C}\n[C]Hola [G]mundo', false, false);
    render(Staff, { layout });
    expect(screen.queryAllByText('sol')).toHaveLength(0);
    expect(document.querySelectorAll('ellipse').length).toBeGreaterThan(0);
  });

  it('cada acorde es un botón para verlo y oírlo, con su marca de resultado', async () => {
    const onselectchord = vi.fn();
    const layout = layoutOf('{key: C}\n| C | G |', true);
    render(Staff, { layout, onselectchord, marks: { 0: 'ok', 1: 'error' }, selectedRef: 1 });
    const button = screen.getByRole('button', { name: 'Ver y oír Sol' });
    expect(button).toHaveAttribute('aria-pressed', 'true');
    await fireEvent.click(screen.getByRole('button', { name: 'Ver y oír Do' }));
    expect(onselectchord).toHaveBeenCalledWith(0);
    await fireEvent.keyDown(button, { key: 'Enter' });
    expect(onselectchord).toHaveBeenCalledWith(1);
    expect(
      screen.getAllByTestId('staff-mark').map((mark) => mark.getAttribute('aria-label')),
    ).toEqual(['correcto', 'fallado']);
  });

  it('parado no hay barra de reproducción', () => {
    const layout = layoutOf('{key: C}\n| C | G |', true);
    render(Staff, { layout, position: () => 1, running: false });
    expect(screen.queryByTestId('staff-playhead')).toBeNull();
  });
});
