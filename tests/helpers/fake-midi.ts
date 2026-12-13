/** Web MIDI de mentira para pruebas: puertos de entrada que se conectan, desconectan y envían mensajes. */
export class FakeMidiPort {
  onmidimessage: ((event: MIDIMessageEvent) => void) | null = null;
  state: 'connected' | 'disconnected' = 'connected';
  type = 'input' as const;
  constructor(
    public id: string,
    public name: string,
    public manufacturer = 'Fabricante',
  ) {}

  /** Entrega un mensaje como lo haría el navegador. */
  send(bytes: number[], timeStamp = 0) {
    this.onmidimessage?.({ data: new Uint8Array(bytes), timeStamp } as unknown as MIDIMessageEvent);
  }

  noteOn(midi: number, velocity = 100, timeStamp = 0) {
    this.send([0x90, midi, velocity], timeStamp);
  }

  noteOff(midi: number, timeStamp = 0) {
    this.send([0x80, midi, 0], timeStamp);
  }

  sustain(down: boolean, timeStamp = 0) {
    this.send([0xb0, 64, down ? 127 : 0], timeStamp);
  }
}

export class FakeMidiAccess {
  inputs = new Map<string, FakeMidiPort>();
  onstatechange: (() => void) | null = null;

  add(port: FakeMidiPort): FakeMidiPort {
    this.inputs.set(port.id, port);
    port.state = 'connected';
    this.onstatechange?.();
    return port;
  }

  disconnect(id: string) {
    const port = this.inputs.get(id);
    if (port) port.state = 'disconnected';
    this.onstatechange?.();
  }

  /** Quita el puerto y, si se da, lo vuelve a anunciar con otro id (como hacen algunos navegadores). */
  replace(oldId: string, next: FakeMidiPort) {
    this.inputs.delete(oldId);
    this.inputs.set(next.id, next);
    this.onstatechange?.();
  }

  asAccess(): MIDIAccess {
    return this as unknown as MIDIAccess;
  }
}
