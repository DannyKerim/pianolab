import { db } from '../data/db';
import { createMidiSessionsRepo, type MidiSessionsRepo } from '../data/midi-sessions-repo';
import { SessionRecorder, type NoteInputSource } from '../engines/input';
import { midi } from './midi.svelte';
import { settings } from './settings.svelte';

/** Estado de la grabación opcional de sesiones MIDI. */
export class RecordingState {
  /** Sesiones guardadas. */
  count = $state(0);
  notes = $state(0);
  recording = $state(false);

  readonly #repo: MidiSessionsRepo;
  readonly #recorder: SessionRecorder;
  readonly #connect: () => Promise<void>;

  constructor(
    source: NoteInputSource & { listening?: string[] },
    repo: MidiSessionsRepo,
    connect: () => Promise<void> = async () => {},
  ) {
    this.#repo = repo;
    this.#connect = connect;
    this.#recorder = new SessionRecorder({
      source,
      device: () => source.listening?.join(', ') || 'MIDI',
      onsession: (session) => void this.#repo.save(session).then(() => this.refresh()),
    });
  }

  /** Pone la grabación en línea con el ajuste: la enciende (y conecta el MIDI) o la apaga. */
  async sync(enabled: boolean): Promise<void> {
    if (enabled) {
      this.#recorder.start();
      this.recording = true;
      await this.#connect();
    } else {
      this.#recorder.stop();
      this.recording = false;
    }
  }

  /** Cierra la sesión en curso, por ejemplo al ocultar la pestaña. */
  flush(): void {
    this.#recorder.flush();
  }

  async refresh(): Promise<void> {
    const list = await this.#repo.list();
    this.count = list.length;
    this.notes = list.reduce((sum, item) => sum + item.notes, 0);
  }

  async exportJson(): Promise<string> {
    return this.#repo.exportJson();
  }

  async clear(): Promise<void> {
    await this.#repo.clear();
    await this.refresh();
  }

  async setEnabled(enabled: boolean): Promise<void> {
    await settings.setRecordMidi(enabled);
    await this.sync(enabled);
  }
}

export const recording = new RecordingState(midi.source, createMidiSessionsRepo(db), () =>
  midi.connect(),
);
