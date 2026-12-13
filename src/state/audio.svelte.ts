import { ReferenceTap, ToneAudioOut, type AudioOut, type AudioStatus } from '../engines/audio-out';

/** Estado reactivo del audio de salida para la UI. */
export class AudioState {
  status = $state<AudioStatus>('idle');
  readonly engine: AudioOut;

  constructor(engine: AudioOut) {
    this.engine = engine;
    this.status = engine.status;
    engine.subscribe((status) => (this.status = status));
  }
}

/** El audio pasa por un `ReferenceTap` para que el micrófono sepa qué suena por el altavoz. */
export const reference = new ReferenceTap(new ToneAudioOut());
export const audio = new AudioState(reference);
