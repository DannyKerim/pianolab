import { describe, expect, it } from 'vitest';
import { ALL_DEVICES, MidiInput, type ChordFrame } from '../../src/engines/input';
import { FakeMidiAccess, FakeMidiPort } from '../helpers/fake-midi';

function setup() {
  const access = new FakeMidiAccess();
  const piano = access.add(new FakeMidiPort('p1', 'Digital Piano'));
  const clock = { now: () => 5000 };
  const midi = new MidiInput({ clock, requestAccess: async () => access.asAccess() });
  const frames: ChordFrame[] = [];
  midi.subscribe((frame) => frames.push(frame));
  return { access, piano, midi, frames };
}

describe('MidiInput', () => {
  it('un teclado conectado emite ChordFrame con las notas activas y la velocidad', async () => {
    const { piano, midi, frames } = setup();
    await midi.start();
    piano.noteOn(60, 127, 4990);
    piano.noteOn(64, 64, 4995);
    expect(frames.at(-1)).toMatchObject({
      t: 4995,
      source: 'midi',
      notes: [60, 64],
      confidence: 1,
      onset: true,
    });
    expect(frames.at(-1)?.velocities?.[60]).toBe(1);
    expect(frames.at(-1)?.velocities?.[64]).toBeCloseTo(64 / 127);
    piano.noteOff(60, 5000);
    expect(frames.at(-1)?.notes).toEqual([64]);
  });

  it('nota encendida con velocidad 0 es una nota soltada', async () => {
    const { piano, midi, frames } = setup();
    await midi.start();
    piano.noteOn(60);
    piano.send([0x90, 60, 0]);
    expect(frames.at(-1)?.notes).toEqual([]);
  });

  it('el pedal de sustain mantiene las notas hasta levantarlo', async () => {
    const { piano, midi, frames } = setup();
    await midi.start();
    piano.sustain(true);
    piano.noteOn(60);
    piano.noteOff(60);
    expect(frames.at(-1)).toMatchObject({ notes: [60], sustain: true });
    piano.sustain(false);
    expect(frames.at(-1)).toMatchObject({ notes: [], sustain: false });
  });

  it('All Notes Off suelta todo', async () => {
    const { piano, midi, frames } = setup();
    await midi.start();
    piano.noteOn(60);
    piano.noteOn(64);
    piano.send([0xb0, 123, 0]);
    expect(frames.at(-1)?.notes).toEqual([]);
  });

  it('usa el reloj si la marca de tiempo del navegador no sirve', async () => {
    const { piano, midi, frames } = setup();
    await midi.start();
    piano.noteOn(60, 100, 0);
    piano.noteOn(62, 100, 99_999_999);
    expect(frames.map((frame) => frame.t)).toEqual([5000, 5000]);
  });

  it('ignora mensajes que no son de teclas', async () => {
    const { piano, midi, frames } = setup();
    await midi.start();
    piano.send([0xe0, 0, 64]);
    piano.send([0xf8]);
    piano.send([0xb0, 1, 50]);
    expect(frames).toHaveLength(0);
  });

  it('lista los dispositivos y se activa mientras escucha alguno', async () => {
    const { midi } = setup();
    expect(midi.status).toBe('idle');
    expect(midi.active).toBe(false);
    await midi.start();
    expect(midi.status).toBe('ready');
    expect(midi.active).toBe(true);
    expect(midi.devices).toEqual([
      { id: 'p1', name: 'Digital Piano', manufacturer: 'Fabricante', connected: true },
    ]);
    expect(midi.listening).toEqual(['Digital Piano']);
  });

  describe('selección', () => {
    it('con un dispositivo elegido ignora a los demás', async () => {
      const { access, piano, midi, frames } = setup();
      const other = access.add(new FakeMidiPort('p2', 'Otro'));
      await midi.start();
      midi.select('p2');
      piano.noteOn(60);
      expect(frames).toHaveLength(0);
      other.noteOn(62);
      expect(frames.at(-1)?.notes).toEqual([62]);
      midi.select(ALL_DEVICES);
      piano.noteOn(60);
      expect(frames.at(-1)?.notes).toEqual([60]);
    });
  });

  describe('reconexión automática', () => {
    it('al desconectar suelta las notas y al reconectar vuelve a emitir', async () => {
      const { access, piano, midi, frames } = setup();
      await midi.start();
      midi.select('p1');
      piano.noteOn(60);
      access.disconnect('p1');
      expect(frames.at(-1)?.notes).toEqual([]);
      expect(midi.active).toBe(false);
      expect(midi.devices[0]?.connected).toBe(false);
      piano.state = 'connected';
      access.onstatechange?.();
      expect(midi.active).toBe(true);
      piano.noteOn(64);
      expect(frames.at(-1)?.notes).toEqual([64]);
    });

    it('si el navegador cambia el id del dispositivo lo reconoce por el nombre', async () => {
      const { access, midi, frames } = setup();
      await midi.start();
      midi.select('p1');
      access.disconnect('p1');
      const back = new FakeMidiPort('p9', 'Digital Piano');
      access.replace('p1', back);
      expect(midi.selectedId).toBe('p9');
      back.noteOn(67);
      expect(frames.at(-1)?.notes).toEqual([67]);
    });

    it('un dispositivo que aparece después se engancha si se escuchan todos', async () => {
      const { access, midi, frames } = setup();
      await midi.start();
      const late = access.add(new FakeMidiPort('p3', 'Nuevo'));
      late.noteOn(65);
      expect(frames.at(-1)?.notes).toEqual([65]);
    });
  });

  describe('errores y degradación', () => {
    it('sin Web MIDI queda como no disponible y no pide nada', async () => {
      const midi = new MidiInput();
      expect(MidiInput.isSupported()).toBe(false);
      expect(midi.status).toBe('unsupported');
      await midi.start();
      expect(midi.status).toBe('unsupported');
    });

    it('si el usuario rechaza el permiso queda como denegado', async () => {
      const midi = new MidiInput({
        requestAccess: async () => {
          throw new DOMException('no', 'SecurityError');
        },
      });
      await midi.start();
      expect(midi.status).toBe('denied');
      expect(midi.active).toBe(false);
    });

    it('otro fallo queda como error', async () => {
      const midi = new MidiInput({
        requestAccess: async () => {
          throw new Error('roto');
        },
      });
      await midi.start();
      expect(midi.status).toBe('error');
    });

    it('stop deja de escuchar y suelta las notas', async () => {
      const { piano, midi, frames } = setup();
      await midi.start();
      piano.noteOn(60);
      midi.stop();
      expect(frames.at(-1)?.notes).toEqual([]);
      expect(midi.status).toBe('idle');
      piano.noteOn(62);
      expect(frames.at(-1)?.notes).toEqual([]);
    });

    it('avisa de los cambios de estado', async () => {
      const { midi } = setup();
      let calls = 0;
      midi.subscribeState(() => calls++);
      await midi.start();
      expect(calls).toBeGreaterThanOrEqual(2);
    });
  });
});
