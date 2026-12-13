import {
  CALIBRATION_STEPS,
  measureLatency,
  measureLevel,
  measureNoise,
  measureTimbre,
  measureTuning,
  pitchClassesOf,
  tuningFromProfile,
  type AnalysisFrame,
  type CalibrationProfile,
  type CalibrationStep,
  type LabelledChroma,
  type ListenDecision,
} from '../core/listen';
import { buildChordFromName } from '../core/theory/chords';
import type { Chord } from '../core/theory/types';
import type { AudioOut } from '../engines/audio-out';
import type { ChordFrame, MicInput } from '../engines/input';
import type { MicDevice } from '../engines/listen';

export type StepPhase = 'ready' | 'measuring' | 'done' | 'failed';

function uniquePitchClasses(notes: readonly number[]): number[] {
  return notes.map((note) => note % 12).filter((pc, index, all) => all.indexOf(pc) === index);
}

/** Acordes del paso de timbre, en zonas distintas del teclado (apartado 5.4). */
export const GUIDED_CHORDS: readonly { chord: Chord; zone: string }[] = [
  { chord: buildChordFromName('C', 'major'), zone: 'en el centro del teclado' },
  { chord: buildChordFromName('A', 'minor'), zone: 'una octava más abajo' },
  { chord: buildChordFromName('F', 'major'), zone: 'una octava más arriba' },
  { chord: buildChordFromName('G', 'major'), zone: 'en el centro del teclado' },
];

const SILENCE_MS = 3000;
const STEP_TIMEOUT_MS = 8000;
/** Tras un ataque, el tramo estable del que se toman ventanas (ms). */
const STEADY_FROM = 100;
const STEADY_TO = 500;
export const LATENCY_CLICKS = 8;
export const LATENCY_BPM = 90;
/** Con MIDI, el paso de timbre escucha este tiempo lo que se toque. */
export const MIDI_TIMBRE_MS = 12_000;

export interface WizardDeps {
  mic: Pick<
    MicInput,
    'start' | 'active' | 'setDevice' | 'subscribeDecisions' | 'configure' | 'deviceId'
  > & {
    backend: {
      report: { respected: boolean; label: string } | null;
      devices(): Promise<MicDevice[]>;
    } | null;
  };
  audio: Pick<AudioOut, 'click' | 'load'>;
  profile: () => CalibrationProfile;
  save: (patch: Partial<CalibrationProfile>) => Promise<void>;
  /** Con un piano digital conectado, el paso de timbre es automático (apartado 5.4). */
  midi?: { active: () => boolean; subscribe(listener: (frame: ChordFrame) => void): () => void };
  now?: () => number;
  setTimer?: (callback: () => void, ms: number) => unknown;
  clearTimer?: (handle: unknown) => void;
}

/**
 * Asistente de calibración de seis pasos (apartado 5.4): dispositivo, silencio, nivel, afinación,
 * timbre y latencia. Cada paso aplica su resultado al micrófono en cuanto lo mide, para que los
 * siguientes ya lo usen, y al terminar todo se guarda en el perfil activo.
 */
export class CalibrationWizard {
  open = $state(false);
  index = $state(0);
  phase = $state<StepPhase>('ready');
  /** Resultado o aviso del paso, para la UI. */
  message = $state('');
  progress = $state(0);
  /** Acorde guiado en curso en el paso de timbre. */
  guided = $state(0);
  /** El paso de timbre usa el MIDI. */
  midiTimbre = $state(false);
  devices = $state<MicDevice[]>([]);
  deviceId = $state<string | null>(null);
  /** Lo medido hasta ahora, sin guardar. */
  draft = $state<Partial<CalibrationProfile>>({});
  completed = $state<CalibrationStep[]>([]);
  /** Segundos que llevó la calibración (al terminar). */
  elapsedSeconds = $state<number | null>(null);

  readonly #deps: WizardDeps;
  readonly #now: () => number;
  readonly #setTimer: (callback: () => void, ms: number) => unknown;
  readonly #clearTimer: (handle: unknown) => void;
  #timers: unknown[] = [];
  #off: (() => void)[] = [];
  #startedAt = 0;

  constructor(deps: WizardDeps) {
    this.#deps = deps;
    this.#now = deps.now ?? (() => performance.now());
    this.#setTimer = deps.setTimer ?? ((callback, ms) => setTimeout(callback, ms));
    this.#clearTimer =
      deps.clearTimer ?? ((handle) => clearTimeout(handle as ReturnType<typeof setTimeout>));
  }

  get step(): CalibrationStep {
    return CALIBRATION_STEPS[this.index] as CalibrationStep;
  }

  get last(): boolean {
    return this.index === CALIBRATION_STEPS.length - 1;
  }

  /** Abre el asistente y empieza a escuchar sin los ajustes viejos de ruido y ganancia. */
  async begin(): Promise<void> {
    this.#stop();
    this.open = true;
    this.index = 0;
    this.phase = 'ready';
    this.message = '';
    this.progress = 0;
    this.draft = {};
    this.completed = [];
    this.elapsedSeconds = null;
    this.#startedAt = this.#now();
    this.deviceId = this.#deps.profile().deviceId;
    this.#applyDraft({ noiseFloor: null, noiseRms: 0, gain: 1 });
    if (!this.#deps.mic.active) await this.#deps.mic.start();
    this.devices = (await this.#deps.mic.backend?.devices()) ?? [];
  }

  cancel(): void {
    this.#stop();
    this.open = false;
    // Vuelve a lo que había guardado.
    this.#applyDraft({}, true);
  }

  async chooseDevice(id: string | null): Promise<void> {
    this.deviceId = id;
    await this.#deps.mic.setDevice(id);
    if (!this.#deps.mic.active) await this.#deps.mic.start();
  }

  /** Lanza la medida del paso actual. */
  async measure(): Promise<void> {
    this.#stop();
    this.phase = 'measuring';
    this.message = '';
    this.progress = 0;
    switch (this.step) {
      case 'device':
        return this.#measureDevice();
      case 'silence':
        return this.#collect(SILENCE_MS, (frames) => this.#finishSilence(frames));
      case 'level':
        return this.#afterOnset((frames) => this.#finishLevel(frames), 1000);
      case 'tuning':
        return this.#collectTuning();
      case 'timbre':
        return this.#measureTimbre();
      case 'latency':
        return this.#measureLatency();
    }
  }

  /** Pasa al siguiente paso (sin medir, el paso conserva lo que había). */
  async next(): Promise<void> {
    this.#stop();
    if (this.last) return this.finish();
    this.index++;
    this.phase = 'ready';
    this.message = '';
    this.progress = 0;
  }

  back(): void {
    this.#stop();
    if (this.index === 0) return;
    this.index--;
    this.phase = 'ready';
    this.message = '';
  }

  async finish(): Promise<void> {
    this.#stop();
    await this.#deps.save({ ...this.draft, calibrated: [...this.completed] });
    this.elapsedSeconds = Math.round((this.#now() - this.#startedAt) / 1000);
    this.open = false;
  }

  // ---------- Pasos ----------

  #measureDevice(): void {
    const report = this.#deps.mic.backend?.report ?? null;
    this.draft = {
      ...this.draft,
      deviceId: this.deviceId,
      deviceLabel: report?.label ?? '',
      constraintsRespected: report ? report.respected : null,
    };
    this.#done(
      'device',
      report && !report.respected
        ? 'El navegador mantiene algún filtro de voz activado: la detección será menos fiable.'
        : 'Micrófono listo, sin filtros de voz.',
    );
  }

  #finishSilence(frames: AnalysisFrame[]): void {
    if (frames.length === 0) return this.#fail('No llegó sonido del micrófono.');
    const { noiseFloor, noiseRms } = measureNoise(frames);
    const db = 20 * Math.log10(noiseRms + 1e-9);
    this.#applyDraft({ noiseFloor: Array.from(noiseFloor), noiseRms });
    this.#done(
      'silence',
      db > -40
        ? `Ruido de fondo alto (${Math.round(db)} dB). Si puedes, busca un sitio más tranquilo.`
        : `Ruido de fondo: ${Math.round(db)} dB.`,
    );
  }

  #finishLevel(frames: AnalysisFrame[]): void {
    const result = measureLevel(frames, this.#current().gain);
    if (result.tooQuiet) return this.#fail('Apenas se oye. Acerca el micrófono al piano y repite.');
    this.#applyDraft({ gain: result.gain });
    this.#done(
      'level',
      result.clipping
        ? 'El micrófono satura: se ha bajado la ganancia. Si puedes, aléjalo un poco.'
        : `Ganancia ajustada a ${result.gain.toFixed(2)}.`,
    );
  }

  #collectTuning(): void {
    const frames: AnalysisFrame[] = [];
    this.#listen((_, frame) => {
      if (frame.sounding && frame.dominant !== null && frame.dominant % 12 === 9)
        frames.push(frame);
      this.progress = Math.min(1, frames.length / 25);
      if (frames.length >= 25) this.#finishTuning(frames);
    });
    this.#timer(() => this.#finishTuning(frames), STEP_TIMEOUT_MS);
  }

  #finishTuning(frames: AnalysisFrame[]): void {
    if (this.phase !== 'measuring') return;
    const result = measureTuning(frames, this.#current().a4Hz);
    if (!result)
      return this.#fail('No se oyó un La claro. Toca el La4 (el La central) y mantenlo.');
    this.#applyDraft({ a4Hz: result.a4Hz });
    const sign = result.cents > 0 ? '+' : '';
    this.#done(
      'tuning',
      Math.abs(result.cents) <= 3
        ? 'Piano afinado a 440 Hz.'
        : `El piano está a ${result.a4Hz} Hz (${sign}${result.cents} cents): se compensa.`,
    );
  }

  #measureTimbre(): void {
    const midi = this.#deps.midi;
    this.midiTimbre = midi?.active() ?? false;
    const samples: LabelledChroma[] = [];
    if (this.midiTimbre && midi) {
      // Con MIDI: la verdad es lo que dice el teclado, toques lo que toques.
      let truth: { pcs: number[]; since: number } = { pcs: [], since: 0 };
      this.#off.push(
        midi.subscribe((frame) => {
          truth = { pcs: uniquePitchClasses(frame.notes), since: frame.t };
        }),
      );
      this.#listen((_, frame) => {
        const age = frame.time - truth.since;
        if (truth.pcs.length >= 2 && frame.sounding && age >= STEADY_FROM && age <= STEADY_TO * 2) {
          samples.push({ chroma: Float32Array.from(frame.chroma), pitchClasses: truth.pcs });
        }
        this.progress = Math.min(1, samples.length / 120);
      });
      this.#timer(() => this.#finishTimbre(samples), MIDI_TIMBRE_MS);
      return;
    }
    this.guided = 0;
    const listenChord = () => {
      const pcs = pitchClassesOf(
        (GUIDED_CHORDS[this.guided] as (typeof GUIDED_CHORDS)[number]).chord,
      );
      this.#afterOnset((frames, onset) => {
        for (const frame of frames) {
          const age = frame.time - onset;
          if (frame.sounding && age >= STEADY_FROM && age <= STEADY_TO)
            samples.push({ chroma: Float32Array.from(frame.chroma), pitchClasses: pcs });
        }
        this.guided++;
        this.progress = this.guided / GUIDED_CHORDS.length;
        if (this.guided < GUIDED_CHORDS.length) {
          this.phase = 'measuring';
          listenChord();
        } else this.#finishTimbre(samples);
      }, STEADY_TO + 50);
    };
    listenChord();
  }

  #finishTimbre(samples: LabelledChroma[]): void {
    if (this.phase === 'done') return;
    this.#stop();
    const harmonics = measureTimbre(samples, this.#current().harmonics);
    if (!harmonics) return this.#fail('No hubo bastantes acordes claros. Repite el paso.');
    this.#applyDraft({ harmonics });
    this.#done('timbre', 'Plantillas ajustadas al timbre de tu piano.');
  }

  async #measureLatency(): Promise<void> {
    await this.#deps.audio.load();
    const clicks: number[] = [];
    const onsets: number[] = [];
    this.#listen((_, frame) => {
      if (frame.onset && frame.onsetTime !== null) onsets.push(frame.onsetTime);
    });
    const beatMs = 60_000 / LATENCY_BPM;
    for (let i = 0; i < LATENCY_CLICKS; i++) {
      this.#timer(() => {
        clicks.push(this.#now());
        this.#deps.audio.click(i % 4 === 0);
        this.progress = (i + 1) / LATENCY_CLICKS;
      }, i * beatMs);
    }
    this.#timer(
      () => {
        const result = measureLatency(clicks, onsets);
        if (!result) return this.#fail('No se oyeron bastantes acordes a tiempo. Repite el paso.');
        this.#applyDraft({ latencyMs: result.latencyMs });
        this.#done('latency', `Latencia medida: ${result.latencyMs} ms. Se descuenta al puntuar.`);
      },
      LATENCY_CLICKS * beatMs + 500,
    );
  }

  // ---------- Utilidades ----------

  #current(): CalibrationProfile {
    return { ...this.#deps.profile(), ...this.draft };
  }

  /** Aplica al micrófono el perfil con lo medido (o solo lo guardado si `saved`). */
  #applyDraft(patch: Partial<CalibrationProfile>, saved = false): void {
    if (!saved) this.draft = { ...this.draft, ...patch };
    const tuning = tuningFromProfile(saved ? this.#deps.profile() : this.#current());
    this.#deps.mic.configure({
      listen: tuning.listen,
      decide: tuning.decide,
      harmonics: tuning.harmonics,
      latencyMs: tuning.latencyMs,
      outputDelayMs: tuning.outputDelayMs,
    });
  }

  #listen(listener: (decision: ListenDecision, frame: AnalysisFrame) => void): void {
    this.#off.push(this.#deps.mic.subscribeDecisions(listener));
  }

  #timer(callback: () => void, ms: number): void {
    this.#timers.push(this.#setTimer(callback, ms));
  }

  /** Junta ventanas durante `ms`. */
  #collect(ms: number, finish: (frames: AnalysisFrame[]) => void): void {
    const frames: AnalysisFrame[] = [];
    const started = this.#now();
    this.#listen((_, frame) => {
      frames.push(frame);
      this.progress = Math.min(1, (this.#now() - started) / ms);
    });
    this.#timer(() => {
      this.#stop();
      finish(frames);
    }, ms);
  }

  /** Espera un ataque y junta las ventanas de los `ms` siguientes. */
  #afterOnset(finish: (frames: AnalysisFrame[], onset: number) => void, ms: number): void {
    const frames: AnalysisFrame[] = [];
    let onset: number | null = null;
    this.#listen((_, frame) => {
      if (onset === null) {
        if (frame.onset && frame.onsetTime !== null) {
          onset = frame.onsetTime;
          this.#timer(() => {
            this.#stop();
            finish(frames, onset as number);
          }, ms);
        } else return;
      }
      frames.push(frame);
    });
    this.#timer(() => {
      if (onset === null)
        this.#fail('No se oyó ningún acorde. Toca más fuerte o acerca el micrófono.');
    }, STEP_TIMEOUT_MS);
  }

  #done(step: CalibrationStep, message: string): void {
    this.#stop();
    this.phase = 'done';
    this.progress = 1;
    this.message = message;
    if (!this.completed.includes(step)) this.completed = [...this.completed, step];
  }

  #fail(message: string): void {
    this.#stop();
    this.phase = 'failed';
    this.message = message;
  }

  #stop(): void {
    for (const handle of this.#timers) this.#clearTimer(handle);
    this.#timers = [];
    for (const off of this.#off) off();
    this.#off = [];
  }
}
