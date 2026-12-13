import { InputHub, NoteInputSource } from '../engines/input';
import { mic } from './mic.svelte';
import { midi } from './midi.svelte';

/** Toque en pantalla y teclado del ordenador: las dos fuentes que alimenta el componente Teclado. */
export const touchInput = new NoteInputSource('touch');
export const keyboardInput = new NoteInputSource('pc-keyboard');

/**
 * Todas las entradas en una sola corriente de fotogramas. Las exactas (toque, teclado y MIDI) se
 * suman; el micrófono solo cuenta si ninguna de ellas suena y no hay un MIDI activo.
 */
export const inputHub = new InputHub([touchInput, keyboardInput, midi.source, mic.source]);
