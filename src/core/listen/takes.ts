/**
 * Conjunto etiquetado (ADR 0011): tomas de audio mono con los eventos MIDI que sonaron a la vez.
 * Es puro para poder leer las tomas exportadas en las pruebas de regresión.
 */

/** Evento de tecla con `t` en ms desde la primera muestra del audio (mismo formato que la Fase 3). */
export type TakeEvent =
  | { t: number; kind: 'on'; midi: number; velocity: number }
  | { t: number; kind: 'off'; midi: number }
  | { t: number; kind: 'sustain'; down: boolean };

export interface LabelledTake {
  id: string;
  /** Ms desde 1970. */
  createdAt: number;
  /** Micrófono y teclado MIDI. */
  device: string;
  sampleRate: number;
  /** PCM de 16 bits con signo, mono. */
  audio: ArrayBuffer;
  events: TakeEvent[];
  durationMs: number;
  /** Afinación, ganancia y latencia del perfil con que se grabó. */
  profile: { a4Hz: number; gain: number; latencyMs: number };
}

const TAKES_FORMAT = { version: 1, kind: 'pianolab-takes' } as const;

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

export function toBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i] as number;
    const b = bytes[i + 1];
    const c = bytes[i + 2];
    out += ALPHABET[a >> 2];
    out += ALPHABET[((a & 3) << 4) | ((b ?? 0) >> 4)];
    out += b === undefined ? '=' : ALPHABET[((b & 15) << 2) | ((c ?? 0) >> 6)];
    out += c === undefined ? '=' : ALPHABET[c & 63];
  }
  return out;
}

export function fromBase64(text: string): ArrayBuffer {
  const clean = text.replace(/[^A-Za-z0-9+/]/g, '');
  const bytes = new Uint8Array(Math.floor((clean.length * 3) / 4));
  let written = 0;
  for (let i = 0; i < clean.length; i += 4) {
    const [a, b, c, d] = [0, 1, 2, 3].map((k) => ALPHABET.indexOf(clean[i + k] ?? 'A'));
    bytes[written++] = ((a as number) << 2) | ((b as number) >> 4);
    if (i + 2 < clean.length) bytes[written++] = (((b as number) & 15) << 4) | ((c as number) >> 2);
    if (i + 3 < clean.length) bytes[written++] = (((c as number) & 3) << 6) | (d as number);
  }
  return bytes.buffer.slice(0, written);
}

/** Exporta tomas a JSON con el audio en base64. */
export function takesToJson(takes: readonly LabelledTake[]): string {
  return JSON.stringify(
    { ...TAKES_FORMAT, takes: takes.map((take) => ({ ...take, audio: toBase64(take.audio) })) },
    null,
    1,
  );
}

/** Lee el JSON de `takesToJson`. Ignora las tomas que no tienen la forma esperada. */
export function takesFromJson(text: string): LabelledTake[] {
  const data: unknown = JSON.parse(text);
  const record = data as { kind?: unknown; version?: unknown; takes?: unknown } | null;
  if (record?.kind !== TAKES_FORMAT.kind || record.version !== 1 || !Array.isArray(record.takes))
    return [];
  return record.takes
    .filter(
      (item): item is Omit<LabelledTake, 'audio'> & { audio: string } =>
        typeof item?.id === 'string' &&
        typeof item.sampleRate === 'number' &&
        typeof item.audio === 'string' &&
        Array.isArray(item.events),
    )
    .map((item) => ({ ...item, audio: fromBase64(item.audio) }));
}

/** Audio de la toma en coma flotante (-1 a 1). */
export function takeSamples(take: Pick<LabelledTake, 'audio'>): Float32Array {
  const pcm = new Int16Array(take.audio);
  return Float32Array.from(pcm, (value) => value / 32768);
}

/** Un acorde de la toma: notas que empiezan casi a la vez, con la verdad del MIDI. */
export interface TakeChord {
  /** Ms desde el inicio del audio en que empieza la primera nota. */
  start: number;
  /** Ms de la última nota del grupo. */
  complete: number;
  /** Ms en que deja de sonar alguna nota del grupo (o empieza el siguiente). */
  end: number;
  midis: number[];
}

/**
 * Agrupa las pulsaciones en acordes: notas que empiezan a menos de `spreadMs` de la primera del
 * grupo. El acorde dura hasta que se suelta la primera de sus notas o empieza otro grupo.
 */
export function chordsOfTake(events: readonly TakeEvent[], spreadMs = 60): TakeChord[] {
  const ons = events.filter((event) => event.kind === 'on');
  const chords: TakeChord[] = [];
  for (const on of ons) {
    const last = chords.at(-1);
    if (last && on.t - last.start <= spreadMs) {
      last.midis.push(on.midi);
      last.complete = on.t;
    } else chords.push({ start: on.t, complete: on.t, end: Infinity, midis: [on.midi] });
  }
  chords.forEach((chord, index) => {
    const next = chords[index + 1]?.start ?? Infinity;
    const release = events.find(
      (event) =>
        event.kind === 'off' && event.t > chord.complete && chord.midis.includes(event.midi),
    );
    chord.end = Math.min(next, release?.t ?? Infinity);
    chord.midis.sort((a, b) => a - b);
  });
  return chords;
}
