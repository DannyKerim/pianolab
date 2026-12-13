import type { InputClock } from './clock';
import { NoteInputSource } from './note-source';

export type MidiStatus =
  /** El navegador no ofrece Web MIDI (Safari). */
  | 'unsupported'
  | 'idle'
  | 'requesting'
  | 'ready'
  /** El usuario rechazó el permiso. */
  | 'denied'
  | 'error';

export interface MidiDevice {
  id: string;
  name: string;
  manufacturer: string;
  connected: boolean;
}

/** Selección que escucha todos los dispositivos conectados. */
export const ALL_DEVICES = 'all';

const NOTE_OFF = 0x80;
const NOTE_ON = 0x90;
const CONTROL_CHANGE = 0xb0;
const SUSTAIN_PEDAL = 64;
const ALL_SOUND_OFF = 120;
const ALL_NOTES_OFF = 123;
/** Una marca de tiempo que se aleja más de esto del reloj no es de la misma línea de tiempo. */
const MAX_SKEW_MS = 5000;

export interface MidiInputOptions {
  clock?: InputClock;
  /** Pide el acceso a Web MIDI. Se inyecta en pruebas; por defecto `navigator.requestMIDIAccess`. */
  requestAccess?: () => Promise<MIDIAccess>;
}

type StateListener = () => void;

/**
 * Entrada Web MIDI. Escucha todos los teclados conectados o solo el elegido, vuelve a engancharse
 * sola cuando el dispositivo se desconecta y se reconecta, y traduce notas, velocidad y pedal de
 * sustain a `ChordFrame`.
 */
export class MidiInput extends NoteInputSource {
  #requestAccess: () => Promise<MIDIAccess>;
  #access: MIDIAccess | null = null;
  #status: MidiStatus;
  #devices: MidiDevice[] = [];
  #selectedId: string = ALL_DEVICES;
  /** Nombre del dispositivo elegido, para reconocerlo si el navegador le cambia el id. */
  #selectedName: string | null = null;
  #bound = new Map<string, MIDIInput>();
  #stateListeners = new Set<StateListener>();

  constructor(options: MidiInputOptions = {}) {
    super('midi', options.clock);
    this.#requestAccess =
      options.requestAccess ?? (() => (navigator as Navigator).requestMIDIAccess({ sysex: false }));
    this.#status = options.requestAccess || MidiInput.isSupported() ? 'idle' : 'unsupported';
  }

  /** Web MIDI existe en este navegador. */
  static isSupported(): boolean {
    return typeof navigator !== 'undefined' && typeof navigator.requestMIDIAccess === 'function';
  }

  get status(): MidiStatus {
    return this.#status;
  }

  get devices(): readonly MidiDevice[] {
    return this.#devices;
  }

  get selectedId(): string {
    return this.#selectedId;
  }

  /** Hay al menos un dispositivo escuchándose ahora. */
  override get active(): boolean {
    return this.#bound.size > 0;
  }

  /** Nombres de los dispositivos que se escuchan ahora. */
  get listening(): string[] {
    return [...this.#bound.values()].map((port) => port.name ?? 'Dispositivo MIDI');
  }

  /** Avisa de cambios en el estado, la lista de dispositivos o la selección. */
  subscribeState(listener: StateListener): () => void {
    this.#stateListeners.add(listener);
    return () => this.#stateListeners.delete(listener);
  }

  #notify() {
    for (const listener of this.#stateListeners) listener();
  }

  override async start(): Promise<void> {
    if (this.#access || this.#status === 'requesting') return;
    if (this.#status === 'unsupported') return;
    this.#status = 'requesting';
    this.#notify();
    try {
      this.#access = await this.#requestAccess();
    } catch (error) {
      const name = (error as { name?: string } | null)?.name;
      this.#status = name === 'SecurityError' || name === 'NotAllowedError' ? 'denied' : 'error';
      this.#notify();
      return;
    }
    this.#access.onstatechange = () => this.#refresh();
    this.#status = 'ready';
    this.#refresh();
  }

  override stop(): void {
    for (const port of this.#bound.values()) port.onmidimessage = null;
    this.#bound.clear();
    if (this.#access) this.#access.onstatechange = null;
    this.#access = null;
    if (this.#status !== 'unsupported') this.#status = 'idle';
    this.#devices = [];
    this.releaseAll();
    this.#notify();
  }

  /** Elige un dispositivo (su id) o `ALL_DEVICES`. */
  select(id: string): void {
    this.#selectedId = id;
    this.#selectedName = this.#devices.find((device) => device.id === id)?.name ?? null;
    this.releaseAll();
    this.#refresh();
  }

  #refresh() {
    if (!this.#access) return;
    const inputs = [...this.#access.inputs.values()];
    this.#devices = inputs.map((port) => ({
      id: port.id,
      name: port.name ?? 'Dispositivo MIDI',
      manufacturer: port.manufacturer ?? '',
      connected: port.state === 'connected',
    }));

    // Algunos navegadores cambian el id al reconectar: se reconoce por el nombre.
    if (this.#selectedId !== ALL_DEVICES && !inputs.some((port) => port.id === this.#selectedId)) {
      const sameName = inputs.find(
        (port) => this.#selectedName !== null && port.name === this.#selectedName,
      );
      if (sameName) this.#selectedId = sameName.id;
    }

    const wanted = new Map<string, MIDIInput>();
    for (const port of inputs) {
      if (port.state !== 'connected') continue;
      if (this.#selectedId === ALL_DEVICES || port.id === this.#selectedId)
        wanted.set(port.id, port);
    }

    let dropped = false;
    for (const [id, port] of this.#bound) {
      if (wanted.get(id) === port) continue;
      port.onmidimessage = null;
      this.#bound.delete(id);
      dropped = true;
    }
    for (const [id, port] of wanted) {
      if (this.#bound.get(id) === port) continue;
      port.onmidimessage = (event) => this.#onMessage(event);
      this.#bound.set(id, port);
    }
    // Si se pierde un dispositivo no llegarán los "soltar": se sueltan aquí para no dejar notas colgadas.
    if (dropped) this.releaseAll();
    this.#notify();
  }

  #stamp(event: MIDIMessageEvent): number {
    const now = this.clock.now();
    const stamp = event.timeStamp;
    return Number.isFinite(stamp) && stamp > 0 && Math.abs(stamp - now) < MAX_SKEW_MS ? stamp : now;
  }

  #onMessage(event: MIDIMessageEvent) {
    const data = event.data;
    if (!data || data.length < 2) return;
    const status = (data[0] as number) & 0xf0;
    const first = data[1] as number;
    const second = data[2] ?? 0;
    const t = this.#stamp(event);
    if (status === NOTE_ON && second > 0) this.noteOn(first, second / 127, t);
    else if (status === NOTE_OFF || status === NOTE_ON) this.noteOff(first, t);
    else if (status === CONTROL_CHANGE) {
      if (first === SUSTAIN_PEDAL) this.setSustain(second >= 64, t);
      else if (first === ALL_SOUND_OFF || first === ALL_NOTES_OFF) this.releaseAll(t);
    }
  }
}
