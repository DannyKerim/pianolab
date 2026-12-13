import { ALL_DEVICES, MidiInput, type MidiDevice, type MidiStatus } from '../engines/input';
import { settings } from './settings.svelte';

/** Estado del permiso de MIDI según el navegador, o `unknown` si no se puede consultar. */
async function midiPermission(): Promise<PermissionState | 'unknown'> {
  try {
    const status = await navigator.permissions?.query({ name: 'midi' as PermissionName });
    return status?.state ?? 'unknown';
  } catch {
    return 'unknown';
  }
}

/** Estado reactivo de la entrada MIDI para la UI. */
export class MidiState {
  readonly source: MidiInput;
  status = $state<MidiStatus>('idle');
  devices = $state<MidiDevice[]>([]);
  selectedId = $state(ALL_DEVICES);
  /** Hay un dispositivo escuchándose ahora. */
  active = $state(false);
  listening = $state<string[]>([]);
  /** El navegador ofrece Web MIDI. Sin él (Safari) no se muestra el selector. */
  readonly supported: boolean;

  constructor(source: MidiInput = new MidiInput()) {
    this.source = source;
    this.supported = source.status !== 'unsupported';
    this.#copy();
    source.subscribeState(() => this.#copy());
  }

  #copy() {
    this.status = this.source.status;
    this.devices = [...this.source.devices];
    this.selectedId = this.source.selectedId;
    this.active = this.source.active;
    this.listening = this.source.listening;
  }

  /** Pide acceso a Web MIDI (puede mostrar el permiso) y engancha el dispositivo guardado. */
  async connect(): Promise<void> {
    await this.source.start();
    this.resync();
  }

  /**
   * Conecta al abrir un modo, sin pedir permiso sin que el usuario lo haya pedido: solo si el
   * navegador ya lo concedió o si dijo que tiene un teclado MIDI. En otro caso espera a que pulse
   * «Conectar» en el panel MIDI. Así el permiso nunca salta solo en la primera visita.
   */
  async autoConnect(): Promise<void> {
    if (!this.supported || this.source.status !== 'idle') return;
    if (settings.hasMidi || (await midiPermission()) === 'granted') await this.connect();
  }

  /**
   * Aplica el dispositivo guardado si está conectado; si no, escucha todos para no dejar la
   * entrada muda por un dispositivo que ya no está.
   */
  resync(): void {
    const preferred = settings.midiDeviceId;
    const present = this.devices.some((device) => device.id === preferred && device.connected);
    const wanted = preferred !== ALL_DEVICES && present ? preferred : ALL_DEVICES;
    if (this.source.selectedId !== wanted) this.source.select(wanted);
  }

  /** Elección del usuario: se aplica y se guarda. */
  select(id: string): void {
    void settings.setMidiDeviceId(id);
    this.source.select(id);
  }
}

export const midi = new MidiState();
