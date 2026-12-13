/** Parámetros del análisis del micrófono. Salen del perfil de calibración (ADR 0009). */
export interface ListenConfig {
  /** Frecuencia de muestreo de la señal analizada (ya diezmada), en Hz. */
  sampleRate: number;
  /** Duración de la ventana de análisis, en ms. */
  windowMs: number;
  /** Salto entre ventanas, en ms. */
  hopMs: number;
  /** Asimetría de la ventana (1 es Hann; más, el máximo se acerca a las muestras recientes). */
  windowSkew: number;
  /** Frecuencia del La4 del piano (afinación calibrada). */
  a4Hz: number;
  /** Notas MIDI cuya fundamental se analiza (rango del teclado). */
  lowMidi: number;
  highMidi: number;
  /** Ganancia digital aplicada antes del análisis. */
  gain: number;
  /** Piso de ruido por semitono (128 valores, índice MIDI) medido en silencio, o null. */
  noiseFloor: Float32Array | null;
  /** Nivel RMS del silencio (amplitud lineal), para la puerta de ruido. */
  noiseRms: number;
}

export const DEFAULT_LISTEN_CONFIG: ListenConfig = {
  sampleRate: 16_000,
  windowMs: 64,
  hopMs: 8,
  windowSkew: 1,
  a4Hz: 440,
  lowMidi: 36,
  highMidi: 96,
  gain: 1,
  noiseFloor: null,
  noiseRms: 0.0005,
};

/** Una nota candidata con su saliencia (suma ponderada de sus armónicos). */
export interface NoteCandidate {
  midi: number;
  salience: number;
}

/** Resultado de analizar una ventana. Es lo que el Worker envía al hilo principal. */
export interface AnalysisFrame {
  /** Instante del final de la ventana, en segundos del reloj de la captura. */
  time: number;
  /** Nivel RMS de la ventana en dBFS. */
  levelDb: number;
  /** Pico absoluto de la ventana (0 a 1), para avisar de saturación. */
  peak: number;
  /** La ventana está por encima de la puerta de ruido. */
  sounding: boolean;
  /** Cromagrama de 12 clases (sin normalizar). */
  chroma: Float32Array;
  /** Notas estimadas tras suprimir armónicos, de mayor a menor saliencia. */
  notes: NoteCandidate[];
  /** Semitono con más energía en el rango, o null en silencio. */
  dominant: number | null;
  /** Desviación en cents del pico dominante respecto al semitono, para la afinación. */
  dominantCents: number | null;
  /** Flujo espectral de la ventana. */
  flux: number;
  /** Hay un ataque nuevo en esta ventana. */
  onset: boolean;
  /** Instante estimado del ataque, en segundos del reloj de la captura. */
  onsetTime: number | null;
  /** Energía por semitono (128 valores, índice MIDI), ya sin el piso de ruido. */
  pitches: Float32Array;
  /** La app estaba haciendo sonar algo por el altavoz (ya restado de esta ventana). */
  reference: boolean;
}
