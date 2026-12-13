import type { AudioOut } from '../engines/audio-out';
import type { NoteEvent } from '../engines/input';

/** Origen de eventos de teclas, por ejemplo `MidiInput`. */
export interface NoteEventSource {
  subscribeEvents(listener: (event: NoteEvent) => void): () => void;
}

/**
 * Hace sonar con el piano de la app las notas que llegan por un teclado MIDI, mientras `enabled`
 * devuelva true. Solo suelta las notas que ella misma atacó, de modo que apagar el interruptor a
 * mitad de una nota no deja nada colgado. Devuelve la función que lo desengancha.
 */
export function bindMidiSound(
  source: NoteEventSource,
  audio: AudioOut,
  enabled: () => boolean,
): () => void {
  const held = new Set<number>();
  const off = source.subscribeEvents((event) => {
    if (event.kind === 'on') {
      if (!enabled()) return;
      held.add(event.midi);
      audio.noteOn(event.midi, event.velocity);
    } else if (event.kind === 'off' && held.delete(event.midi)) {
      audio.noteOff(event.midi);
    }
  });
  return () => {
    off();
    for (const midi of held) audio.noteOff(midi);
    held.clear();
  };
}
