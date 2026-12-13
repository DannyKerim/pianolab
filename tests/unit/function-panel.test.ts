import { fireEvent, render, screen, within } from '@testing-library/svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BORROWED_TEXT, DEGREE_INFO, TONE_INFO, TONE_ROLE } from '../../src/content/functions';
import { buildChord, diatonicKeysOf, keyId } from '../../src/core/theory';
import { SilentAudioOut } from '../../src/engines/audio-out';

const engine = vi.hoisted(() => ({ current: null as unknown as SilentAudioOut }));

vi.mock('../../src/state/audio.svelte', async () => {
  const { SilentAudioOut } = await import('../../src/engines/audio-out');
  engine.current = new SilentAudioOut();
  return { audio: { engine: engine.current, status: 'idle' } };
});

const { settings } = await import('../../src/state/settings.svelte');
const { default: ExploreMode } = await import('../../src/ui/components/ExploreMode.svelte');

beforeEach(() => {
  engine.current.calls = [];
  settings.notation = 'americana';
  settings.showAltNotation = false;
});

async function selectKey(value: string) {
  await fireEvent.change(screen.getByRole('combobox', { name: 'Tonalidad' }), {
    target: { value },
  });
}

describe('contenido de funciones', () => {
  it('cada grado de cada modo tiene texto y al menos una resolución válida', () => {
    for (const mode of ['major', 'minor'] as const) {
      for (let degree = 1; degree <= 7; degree++) {
        const info = DEGREE_INFO[mode][degree as 1];
        expect(info.title.length).toBeGreaterThan(5);
        expect(info.description.length).toBeGreaterThan(40);
        expect(info.moves.length).toBeGreaterThanOrEqual(1);
        for (const move of info.moves) {
          expect(move.degree).toBeGreaterThanOrEqual(1);
          expect(move.degree).toBeLessThanOrEqual(7);
          expect(move.degree).not.toBe(degree);
          expect(move.reason.length).toBeGreaterThan(10);
        }
      }
    }
  });

  it('respeta el estilo de redacción (sin raya ni muletillas)', () => {
    const text = JSON.stringify([DEGREE_INFO, TONE_INFO, TONE_ROLE, BORROWED_TEXT]);
    expect(text).not.toMatch(/[—§]/);
    expect(text).not.toMatch(/es importante destacar|cabe destacar|en resumen/i);
  });

  it('cada familia tiene una forma distinta además del color', () => {
    const glyphs = Object.values(TONE_INFO).map((info) => info.glyph);
    expect(new Set(glyphs).size).toBe(glyphs.length);
  });
});

describe('diatonicKeysOf', () => {
  it('Am es diatónico en Do mayor (vi) y en La menor (i), sencillas primero', () => {
    const matches = diatonicKeysOf(buildChord(9, 'minor'));
    const byKey = new Map(matches.map((m) => [keyId(m.key), m.entry.numeral]));
    expect(byKey.get('major-0')).toBe('vi');
    expect(byKey.get('minor-9')).toBe('i');
    expect(byKey.get('major-7')).toBe('ii');
    expect(
      matches
        .slice(0, 2)
        .map((m) => keyId(m.key))
        .sort(),
    ).toEqual(['major-0', 'minor-9']);
  });

  it('ignora el bajo', () => {
    const slash = buildChord(9, 'minor', { bass: 'C' });
    expect(diatonicKeysOf(slash).length).toBe(diatonicKeysOf(buildChord(9, 'minor')).length);
  });
});

describe('panel Función', () => {
  it('sin tonalidad explica cómo activarla y propone tonalidades', async () => {
    render(ExploreMode);
    const panel = screen.getByTestId('function-panel');
    expect(panel).toHaveTextContent('Elige una en el selector de Tonalidad');
    expect(within(panel).getByRole('button', { name: /Usar C mayor: C es I/ })).toBeInTheDocument();
  });

  it('con una tonalidad muestra grado, papel y función', async () => {
    render(ExploreMode);
    await selectKey('major-0');
    await fireEvent.click(screen.getByRole('button', { name: /^V: G mayor/ }));
    expect(screen.getByTestId('function-numeral')).toHaveTextContent('V');
    expect(screen.getByTestId('function-summary')).toHaveTextContent('G en C mayor');
    expect(screen.getByTestId('function-role')).toHaveTextContent('Tensión');
    expect(screen.getByTestId('function-name')).toHaveTextContent('Dominante');
    expect(screen.getByTestId('function-moves')).toHaveTextContent('I C');
    expect(screen.getByTestId('function-moves')).toHaveTextContent('vi Am');
  });

  it('"Am como vi en Do mayor": explora Am, activa Do mayor y lo ve como vi', async () => {
    render(ExploreMode);
    await fireEvent.click(screen.getByRole('radio', { name: 'A' }));
    await fireEvent.click(screen.getByRole('radio', { name: 'Menor' }));
    await fireEvent.click(screen.getByRole('button', { name: /Usar C mayor: Am es vi/ }));

    expect(screen.getByRole('combobox', { name: 'Tonalidad' })).toHaveValue('major-0');
    expect(screen.getByTestId('chord-symbol')).toHaveTextContent('Am');
    expect(screen.getByTestId('function-numeral')).toHaveTextContent('vi');
    expect(screen.getByTestId('function-name')).toHaveTextContent('Tónica');
    expect(screen.getByTestId('function-role')).toHaveTextContent('Reposo suave');
  });

  it('un movimiento propuesto carga ese acorde', async () => {
    render(ExploreMode);
    await selectKey('major-0');
    await fireEvent.click(screen.getByRole('button', { name: /^V: G mayor/ }));
    await fireEvent.click(within(screen.getByTestId('function-moves')).getByText('vi'));
    expect(screen.getByTestId('chord-symbol')).toHaveTextContent('Am');
  });

  it('un acorde fuera de la escala se explica como prestado', async () => {
    render(ExploreMode);
    await selectKey('major-0');
    await fireEvent.click(screen.getByRole('radio', { name: 'B bemol' }));
    expect(screen.getByTestId('function-numeral')).toHaveTextContent('bVII');
    expect(screen.getByTestId('function-borrowed')).toBeInTheDocument();
    expect(screen.getByTestId('function-name')).toHaveTextContent('Prestado');
  });

  it('en menor, el V mayor se explica como versión armónica y propone resolver en i', async () => {
    render(ExploreMode);
    await selectKey('minor-9');
    await fireEvent.click(screen.getByRole('radio', { name: 'E' }));
    expect(screen.getByTestId('function-numeral')).toHaveTextContent('V');
    expect(screen.getByTestId('function-name')).toHaveTextContent('Dominante');
    expect(screen.getByTestId('function-panel')).toHaveTextContent('escala armónica');
    expect(screen.getByTestId('function-moves')).toHaveTextContent('i Am');
  });

  it('en menor, la resolución hacia el quinto grado se propone mayor', async () => {
    render(ExploreMode);
    await selectKey('minor-9');
    await fireEvent.click(screen.getByRole('button', { name: /^iv: D menor/ }));
    expect(screen.getByTestId('function-moves')).toHaveTextContent('V E');
  });
});
