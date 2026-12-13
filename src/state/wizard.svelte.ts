import { CalibrationWizard } from './calibration.svelte';
import { audio } from './audio.svelte';
import { mic } from './mic.svelte';
import { midi } from './midi.svelte';
import { profiles } from './profiles.svelte';

/** El asistente de calibración de la app, unido al micrófono, el audio, el MIDI y los perfiles. */
export const wizard = new CalibrationWizard({
  mic: mic.source,
  audio: audio.engine,
  profile: () => profiles.active,
  save: (patch) => profiles.update(patch),
  midi: {
    active: () => midi.source.active,
    subscribe: (listener) => midi.source.subscribe(listener),
  },
});
