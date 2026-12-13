import type { AnalysisFrame, ListenConfig, ReferenceNote } from '../../core/listen';

/** Trozo de audio que el worklet manda al Worker (ADR 0010). */
export interface CaptureChunk {
  samples: Float32Array;
  /** Segundos del contexto de captura de la primera muestra. */
  time: number;
}

/** Mensajes del hilo principal al Worker. */
export type ToWorker =
  | {
      type: 'init';
      /** Extremo del canal que recibe los trozos del worklet. */
      port: MessagePort;
      inputRate: number;
      config: Partial<ListenConfig>;
      harmonics: readonly number[];
    }
  | { type: 'config'; config: Partial<ListenConfig>; harmonics?: readonly number[] }
  /** Empieza o termina la grabación de la señal analizada (conjunto etiquetado, ADR 0011). */
  | { type: 'record'; on: boolean }
  /** Notas que la app hace sonar por el altavoz, para restarlas (mitigación de la banda). */
  | { type: 'reference'; notes: ReferenceNote[] }
  | { type: 'reference-clear' };

/** Mensajes del Worker al hilo principal. */
export type FromWorker =
  | { type: 'ready'; analysisRate: number }
  | { type: 'frame'; frame: AnalysisFrame }
  | {
      type: 'recording';
      /** PCM de 16 bits a `sampleRate`. */
      samples: Int16Array;
      sampleRate: number;
      /** Segundos del contexto de captura de la primera muestra. */
      startTime: number;
    };
