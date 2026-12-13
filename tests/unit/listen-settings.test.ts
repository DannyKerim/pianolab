import 'fake-indexeddb/auto';
import { fireEvent, render, screen } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_PERSONALIZATION } from '../../src/core/listen';
import { DEFAULT_VALIDATION } from '../../src/core/practice';
import { buildChordFromName } from '../../src/core/theory/chords';
import { db } from '../../src/data/db';
import { createProfilesRepo } from '../../src/data/profiles-repo';
import { SilentAudioOut } from '../../src/engines/audio-out';
import { InputHub, MicInput, SimulatedInput } from '../../src/engines/input';
import { MicState } from '../../src/state/mic.svelte';
import { COUNT_IN_BEATS, PlayState } from '../../src/state/play.svelte';
import { ProfilesState } from '../../src/state/profiles.svelte';
import { settings } from '../../src/state/settings.svelte';
import ListeningIndicator from '../../src/ui/components/ListeningIndicator.svelte';
import ListenSettings from '../../src/ui/components/ListenSettings.svelte';
import { FakeMicBackend } from '../helpers/fake-mic';

describe('ListenSettings', () => {
  let activeId: string | null;
  let profiles: ProfilesState;

  beforeEach(async () => {
    await db.calibrationProfiles.clear();
    await db.settings.clear();
    settings.timingWindowMs = 150;
    settings.headphones = false;
    activeId = null;
    profiles = new ProfilesState(
      createProfilesRepo(db),
      { configure: () => {}, setDevice: async () => {} },
      {
        activeId: () => activeId,
        setActiveId: async (id) => {
          activeId = id;
        },
      },
    );
    await profiles.load();
  });

  it('muestra cada control con su valor por defecto', () => {
    render(ListenSettings, { profiles });
    for (const label of [
      'Sensibilidad',
      'Ventana temporal',
      'Nota más grave que se analiza',
      'Nota más aguda que se analiza',
      'Compensación de latencia',
    ]) {
      expect(screen.getByLabelText(label)).toBeInTheDocument();
    }
    expect(screen.getByText('Por defecto: 150 ms')).toBeInTheDocument();
    expect(screen.getByRole('switch', { name: 'Uso auriculares' })).not.toBeChecked();
    expect(screen.getByRole('button', { name: 'Restablecer personalización' })).toBeDisabled();
  });

  it('cambiar un control lo guarda en el perfil y se puede restablecer', async () => {
    render(ListenSettings, { profiles });
    await fireEvent.input(screen.getByLabelText('Sensibilidad'), { target: { value: '0.2' } });
    await vi.waitFor(() => expect(profiles.active.sensitivity).toBe(0.2));
    const reset = await screen.findByRole('button', { name: 'Restablecer Sensibilidad' });
    await fireEvent.click(reset);
    await vi.waitFor(() =>
      expect(profiles.active.sensitivity).toBe(DEFAULT_PERSONALIZATION.sensitivity),
    );
  });

  it('restablecer la personalización vuelve todo a los valores de partida', async () => {
    render(ListenSettings, { profiles });
    await fireEvent.input(screen.getByLabelText('Compensación de latencia'), {
      target: { value: '40' },
    });
    await fireEvent.input(screen.getByLabelText('Ventana temporal'), { target: { value: '250' } });
    await vi.waitFor(() => expect(settings.timingWindowMs).toBe(250));
    const button = screen.getByRole('button', { name: 'Restablecer personalización' });
    await vi.waitFor(() => expect(button).toBeEnabled());
    await fireEvent.click(button);
    await vi.waitFor(() => expect(settings.timingWindowMs).toBe(150));
    expect(profiles.active.latencyOffsetMs).toBe(0);
  });
});

describe('ListeningIndicator', () => {
  const state = () => ({ mic: new MicState(new MicInput(() => new FakeMicBackend())) });

  it('explica por qué duda, con texto además del color', () => {
    const { mic } = state();
    mic.reason = 'rival';
    mic.heard = buildChordFromName('A', 'minor');
    mic.levelDb = -24;
    mic.dominant = 64;
    mic.confidence = 0.42;
    render(ListeningIndicator, { mic, notation: 'americana' });
    expect(screen.getByTestId('listen-reason')).toHaveTextContent('Se parece más a Am');
    expect(screen.getByTestId('listen-dominant')).toHaveTextContent('E4');
    expect(screen.getByTestId('listen-confidence')).toHaveTextContent('42 %');
    expect(screen.getByRole('meter')).toHaveAttribute('aria-valuenow', '-24');
  });

  it('en silencio y con saturación lo dice', () => {
    const { mic } = state();
    mic.reason = 'silence';
    const view = render(ListeningIndicator, { mic, notation: 'latina' });
    expect(screen.getByTestId('listen-reason')).toHaveTextContent('No oigo nada');
    view.unmount();
    mic.reason = 'clipping';
    mic.peak = 1;
    render(ListeningIndicator, { mic, notation: 'latina' });
    expect(screen.getByTestId('listen-reason')).toHaveTextContent('satura');
  });

  it('el indicador sigue las decisiones del micrófono', async () => {
    const backend = new FakeMicBackend();
    const source = new MicInput(() => backend);
    const mic = new MicState(source);
    await mic.enable();
    source.expect([buildChordFromName('C', 'major')]);
    const { renderNotes } = await import('../helpers/piano-render');
    backend.play(
      renderNotes(
        [60, 64, 67].map((midi) => ({ midi, at: 0.2, duration: 0.6, velocity: 0.8 })),
        0.9,
      ),
    );
    expect(mic.reason).toBe('ok');
    expect(mic.levelDb).toBeGreaterThan(-50);
    expect(mic.dominant).not.toBeNull();
  });

  it('mide la latencia de detección tras cinco aciertos', async () => {
    const backend = new FakeMicBackend();
    const source = new MicInput(() => backend);
    const mic = new MicState(source);
    await mic.enable();
    source.expect([buildChordFromName('C', 'major')]);
    const { renderNotes } = await import('../helpers/piano-render');
    // El reloj de la captura va por delante de `performance.now()`: la latencia sale positiva.
    backend.offsetMs = performance.now() - 200;
    for (let i = 0; i < 5; i++) {
      backend.play(
        renderNotes(
          [60, 64, 67].map((midi) => ({ midi, at: 0.2, duration: 0.5, velocity: 0.8 })),
          0.8,
        ),
        i,
      );
    }
    expect(mic.latencyP95).not.toBeNull();
  });
});

describe('PlayState: ventana temporal', () => {
  beforeEach(() => vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] }));
  afterEach(() => vi.useRealTimers());

  function run(early: number) {
    const midi = new SimulatedInput('midi');
    const play = new PlayState({
      hub: new InputHub([midi]),
      audio: new SilentAudioOut(),
      options: () => DEFAULT_VALIDATION,
      early: () => early,
      rng: () => 0,
    });
    play.setKind('progression');
    play.selectProgression('pop');
    play.setTempo(120);
    play.start();
    vi.advanceTimersByTime(500 * COUNT_IN_BEATS);
    // Segundo acorde 250 ms antes de su compás, y soltado antes de que empiece.
    vi.advanceTimersByTime(2000 - 250);
    const second = play.plan.targets[1]?.midi ?? [];
    second.forEach((note) => midi.noteOn(note));
    vi.advanceTimersByTime(200);
    second.forEach((note) => midi.noteOff(note));
    vi.advanceTimersByTime(50 + 2000);
    const result = play.outcomeAt(0, 1);
    play.dispose();
    return result;
  }

  it('un acorde adelantado vale si cae dentro de la ventana elegida', () => {
    expect(run(300)?.status).toBe('ok');
    expect(run(300)?.deviationMs).toBe(-250);
    expect(run(150)?.status).not.toBe('ok');
  });
});
