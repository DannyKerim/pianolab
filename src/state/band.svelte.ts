import { reference } from './audio.svelte';
import { mic } from './mic.svelte';
import { settings } from './settings.svelte';

/**
 * Mitigación de la banda por altavoz (apartado 5.5): sin auriculares, cada nota que la app manda al
 * altavoz se avisa al micrófono para restarla del análisis. Con auriculares no hace falta.
 */
export function startBandMitigation(): () => void {
  const off = reference.subscribePlayed((notes) => {
    if (mic.listening && !settings.headphones) mic.source.addReference(notes);
  });
  const stopEffect = $effect.root(() => {
    $effect(() => {
      if (settings.headphones) mic.source.clearReference();
    });
  });
  return () => {
    off();
    stopEffect();
  };
}
