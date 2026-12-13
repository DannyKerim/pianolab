import { parseChordSymbol, parseKeyText } from './chord-symbol';
import { noteSetChord, parseFigureSuffix, parseNotesToken, type Figure } from './figures';
import {
  DEFAULT_TEMPO,
  DEFAULT_TIME,
  MAX_TEMPO,
  MIN_TEMPO,
  beatsPerBar,
  parseTimeSignature,
  splitBeats,
} from './time';
import type {
  Bar,
  ChordEvent,
  LyricLine,
  ParseError,
  ParseResult,
  Section,
  SectionKind,
  Song,
  SongHands,
  TimeSignature,
} from './types';

/** Límites del texto: el parser nunca lanza, recorta y avisa (ADR 0016). */
export const MAX_SOURCE_CHARS = 200_000;
const MAX_SOURCE_LINES = 5000;
const MAX_BARS = 2000;

const BLOCKS: Record<string, { name: string; kind: SectionKind }> = {
  verse: { name: 'Verso', kind: 'verse' },
  chorus: { name: 'Coro', kind: 'chorus' },
  bridge: { name: 'Puente', kind: 'bridge' },
  grid: { name: 'Rejilla', kind: 'other' },
  part: { name: 'Parte', kind: 'other' },
  intro: { name: 'Intro', kind: 'intro' },
  outro: { name: 'Final', kind: 'outro' },
  solo: { name: 'Solo', kind: 'other' },
  tab: { name: 'Tablatura', kind: 'other' },
};

const SHORT_BLOCKS: Record<string, string> = {
  v: 'verse',
  c: 'chorus',
  b: 'bridge',
  g: 'grid',
  p: 'part',
  t: 'tab',
};

/** Directivas de ChordPro que se reconocen y no afectan a lo que se toca. */
const IGNORED = new Set([
  'subtitle',
  'st',
  'sorttitle',
  'composer',
  'lyricist',
  'arranger',
  'album',
  'year',
  'copyright',
  'capo',
  'define',
  'chord',
  'columns',
  'col',
  'column_break',
  'cb',
  'new_page',
  'np',
  'new_physical_page',
  'npp',
  'textsize',
  'textfont',
  'chordsize',
  'chordfont',
  'diagrams',
  'image',
  'meta',
  'duration',
  'tag',
  'new_song',
  'ns',
]);

const COMMENTS = new Set(['comment', 'c', 'comment_italic', 'ci', 'comment_box']);

/** Tipo de una sección a partir de su nombre en texto libre: "Verso 2", "Estribillo", "Chorus". */
function kindOfName(name: string): SectionKind {
  const word = name
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '');
  if (/^(verso|estrofa|verse)/.test(word)) return 'verse';
  if (/^(coro|estribillo|chorus|refrain)/.test(word)) return 'chorus';
  if (/^(puente|bridge)/.test(word)) return 'bridge';
  if (/^intro/.test(word)) return 'intro';
  if (/^(outro|final|coda|cierre)/.test(word)) return 'outro';
  return 'other';
}

interface ChordItem {
  symbol: string;
  chord: ChordEvent['chord'];
  simplified: boolean;
  line: number;
  /** Figura de la parte de una mano (`C@arp`, `mi5`). */
  figure?: Figure;
  /** El evento en el que se convierte al formar el compás. */
  event?: ChordEvent;
}

type HandName = 'right' | 'left';

const HAND_WORDS: Record<string, HandName> = {
  right: 'right',
  derecha: 'right',
  left: 'left',
  izquierda: 'left',
};

/** Un compás de la parte de una mano, tal como se escribió. */
interface HandCell {
  line: number;
  kind: 'items' | 'repeat' | 'main';
  items: ChordItem[];
  weights?: number[];
}

interface HandTrack {
  line: number;
  cells: HandCell[];
}

interface PendingLine {
  line: number;
  section: number;
  lead: string;
  parts: { item: ChordItem; text: string }[];
}

interface SourceLine {
  n: number;
  text: string;
}

export const DIRECTIVE = /^\s*\{([^}]*)\}\s*$/;

function isChordToken(token: string): boolean {
  if (/^[a-z]/.test(token) && !/^n\.?c\.?$/i.test(token)) return false;
  return parseChordSymbol(token) !== null;
}

function isChordOnlyLine(text: string): boolean {
  if (text.trim() === '' || /[|[\]{}]/.test(text) || text.trim().startsWith('#')) return false;
  return text.trim().split(/\s+/).every(isChordToken);
}

/** "Verso 1:" o "[Coro]" (un corchete con algo que no es un acorde). */
export function sectionLabel(trimmed: string): string | null {
  const colon = /^([^:[\]|{}]{1,40}):$/.exec(trimmed);
  if (colon) return (colon[1] as string).trim();
  const bracket = /^\[([^[\]]{1,40})\]$/.exec(trimmed);
  if (bracket && parseChordSymbol(bracket[1] as string) === null)
    return (bracket[1] as string).trim();
  return null;
}

function isPlainText(text: string): boolean {
  const trimmed = text.trim();
  return (
    trimmed !== '' &&
    !DIRECTIVE.test(text) &&
    !trimmed.startsWith('#') &&
    !trimmed.includes('|') &&
    !trimmed.includes('[') &&
    !isChordOnlyLine(text) &&
    sectionLabel(trimmed) === null
  );
}

/** Posiciones de las líneas que son solo acordes, sin corchetes y fuera de una rejilla. */
export function chordOnlyLines(lines: readonly string[]): Set<number> {
  const result = new Set<number>();
  let inGrid = false;
  lines.forEach((text, index) => {
    const directive = DIRECTIVE.exec(text);
    if (directive) {
      const name = (directive[1] as string).trim().split(/[:\s]/)[0]?.toLowerCase() ?? '';
      if (name === 'start_of_grid' || name === 'sog') inGrid = true;
      if (name === 'end_of_grid' || name === 'eog') inGrid = false;
    }
    if (inGrid || !isChordOnlyLine(text)) return;
    const tokens = text.trim().split(/\s+/);
    const next = lines[index + 1];
    const single = tokens.length === 1 && (tokens[0] as string).length === 1;
    if (!single || (next !== undefined && isPlainText(next))) result.add(index);
  });
  return result;
}

/** Acordes escritos sobre la letra ("C   Am" encima de la frase) pasan a ChordPro con corchetes. */
function mergeChordsOverLyrics(lines: readonly SourceLine[]): SourceLine[] {
  const result: SourceLine[] = [];
  let inGrid = false;
  for (let index = 0; index < lines.length; index++) {
    const current = lines[index] as SourceLine;
    const directive = DIRECTIVE.exec(current.text);
    if (directive) {
      const name = (directive[1] as string).trim().split(/[:\s]/)[0]?.toLowerCase() ?? '';
      if (name === 'start_of_grid' || name === 'sog') inGrid = true;
      if (name === 'end_of_grid' || name === 'eog') inGrid = false;
    }
    if (inGrid || !isChordOnlyLine(current.text)) {
      result.push(current);
      continue;
    }
    const tokens = current.text.trim().split(/\s+/);
    const lyric = lines[index + 1];
    if (lyric === undefined || !isPlainText(lyric.text)) {
      // Una letra suelta ("A", "E") es más probable que sea una palabra que un acorde.
      const single = tokens.length === 1 && (tokens[0] as string).length === 1;
      result.push(
        single ? current : { n: current.n, text: tokens.map((token) => `[${token}]`).join(' ') },
      );
      continue;
    }
    const spots = [...current.text.matchAll(/\S+/g)].map((match) => ({
      symbol: match[0],
      column: match.index,
    }));
    const text = lyric.text.replace(/\s+$/, '').padEnd(spots.at(-1)?.column ?? 0, ' ');
    let merged = text.slice(0, spots[0]?.column ?? 0);
    spots.forEach((spot, position) => {
      const end = spots[position + 1]?.column ?? text.length;
      merged += `[${spot.symbol}]${text.slice(spot.column, end)}`;
    });
    result.push({ n: current.n, text: merged.replace(/\s+$/, '') });
    index++;
  }
  return result;
}

class Builder {
  title = '';
  artist = '';
  key: Song['key'] = null;
  tempo = DEFAULT_TEMPO;
  time: TimeSignature = DEFAULT_TIME;
  chordsPerBar = 1;
  style: string | null = null;
  inGrid = false;
  /** Mano cuya parte se está leyendo (`{start_of_right}`), o null. */
  hand: HandName | null = null;
  /** Se salta el cuerpo de una parte repetida. */
  ignoreHand = false;
  readonly handTracks: Record<HandName, HandTrack | null> = { right: null, left: null };

  readonly errors: ParseError[] = [];
  readonly sections: Section[] = [];
  readonly bars: Bar[] = [];
  readonly events: ChordEvent[] = [];
  readonly lines: PendingLine[] = [];

  #queue: ChordItem[] = [];
  #open = false;
  #explicit = false;
  #beat = 0;

  error(line: number, message: string) {
    this.errors.push({ line, message, severity: 'error' });
  }

  warn(line: number, message: string) {
    this.errors.push({ line, message, severity: 'warning' });
  }

  get explicitBlock() {
    return this.#explicit;
  }

  get beats() {
    return beatsPerBar(this.time);
  }

  open(name: string, kind: SectionKind, explicit: boolean) {
    this.flush();
    this.sections.push({
      name,
      kind,
      startBar: this.bars.length,
      barCount: 0,
      startBeat: this.#beat,
      beats: 0,
    });
    this.#open = true;
    this.#explicit = explicit;
  }

  close() {
    this.flush();
    this.#open = false;
    this.#explicit = false;
    this.inGrid = false;
  }

  /** Índice de la sección en curso; si no hay ninguna abierta, abre una implícita. */
  section(): number {
    if (!this.#open) {
      this.open(
        this.sections.length === 0 ? 'Canción' : `Sección ${this.sections.length + 1}`,
        'other',
        false,
      );
    }
    return this.sections.length - 1;
  }

  /** Pone un acorde en la cola de ChordPro: cada `chordsPerBar` acordes forman un compás. */
  enqueue(item: ChordItem) {
    this.section();
    this.#queue.push(item);
    if (this.#queue.length >= this.chordsPerBar) this.flush();
  }

  flush() {
    if (this.#queue.length === 0) return;
    const items = this.#queue;
    this.#queue = [];
    this.addBar(items);
  }

  /** Crea un compás. `weights` reparte los pulsos en proporción (rejilla con `/`). */
  addBar(items: readonly ChordItem[], weights?: readonly number[]) {
    const section = this.section();
    if (this.bars.length >= MAX_BARS) return;
    const beats = this.beats;
    const total = weights?.reduce((sum, weight) => sum + weight, 0) ?? 0;
    const durations = weights
      ? weights.map((weight) => (weight * beats) / total)
      : splitBeats(items.length, beats);
    const bar: Bar = { index: this.bars.length, startBeat: this.#beat, beats, section, events: [] };
    let start = this.#beat;
    items.forEach((item, index) => {
      const event: ChordEvent = {
        symbol: item.symbol,
        chord: item.chord,
        simplified: item.simplified,
        startBeat: start,
        beats: durations[index] as number,
        bar: bar.index,
        section,
        line: item.line,
      };
      start += event.beats;
      item.event = event;
      bar.events.push(this.events.length);
      this.events.push(event);
    });
    this.bars.push(bar);
    this.#beat += beats;
    const current = this.sections[section] as Section;
    current.barCount++;
    current.beats += beats;
  }
}

function toItem(b: Builder, symbol: string, line: number): ChordItem {
  const parsed = parseChordSymbol(symbol);
  if (!parsed) {
    b.warn(line, `Acorde no reconocido «${symbol}»: se toma como silencio.`);
    return { symbol, chord: null, simplified: false, line };
  }
  return { symbol, chord: parsed.chord, simplified: parsed.simplified, line };
}

function directive(b: Builder, n: number, body: string) {
  const match = /^\s*([A-Za-z_]+)\s*[:\s]?\s*(.*?)\s*$/.exec(body);
  if (!match) {
    b.error(n, 'Directiva vacía o mal escrita.');
    return;
  }
  const name = (match[1] as string).toLowerCase();
  const value = match[2] as string;

  const handStart = /^start_of_(\w+)$/.exec(name);
  const handWord = handStart ? HAND_WORDS[handStart[1] as string] : undefined;
  if (handWord) {
    b.flush();
    if (b.handTracks[handWord]) {
      b.warn(
        n,
        `La parte de la mano ${handWord === 'right' ? 'derecha' : 'izquierda'} ya está definida: se ignora esta.`,
      );
      b.hand = null;
      b.ignoreHand = true;
    } else {
      b.handTracks[handWord] = { line: n, cells: [] };
      b.hand = handWord;
    }
    return;
  }
  const handEnd = /^end_of_(\w+)$/.exec(name);
  if (handEnd && HAND_WORDS[handEnd[1] as string]) {
    b.hand = null;
    b.ignoreHand = false;
    return;
  }

  const start = /^(?:start_of_(\w+)|so([vcbgpt]))$/.exec(name);
  if (start) {
    const word = start[1] ?? SHORT_BLOCKS[start[2] as string] ?? '';
    const def = BLOCKS[word];
    if (!def) b.warn(n, `Sección desconocida «${word}».`);
    const named = value ? kindOfName(value) : 'other';
    b.open(
      value || def?.name || 'Sección',
      named !== 'other' ? named : (def?.kind ?? 'other'),
      true,
    );
    b.inGrid = word === 'grid';
    return;
  }
  if (/^(?:end_of_\w+|eo[vcbgpt])$/.test(name)) {
    if (!b.explicitBlock) b.warn(n, `Se cierra «${body.trim()}» sin haberla abierto.`);
    b.close();
    return;
  }
  if (COMMENTS.has(name)) {
    if (value && !b.explicitBlock) b.open(value, kindOfName(value), false);
    return;
  }
  switch (name) {
    case 'title':
    case 't':
      b.title = value;
      return;
    case 'artist':
    case 'a':
      b.artist = value;
      return;
    case 'key':
    case 'k': {
      const key = parseKeyText(value);
      if (key) b.key = key;
      else b.error(n, `Tonalidad no reconocida «${value}». Escribe por ejemplo G, Am o Do menor.`);
      return;
    }
    case 'style':
    case 'estilo': {
      const id = value
        .toLowerCase()
        .normalize('NFD')
        .replace(/\p{Diacritic}/gu, '')
        .trim();
      if (id === '') b.warn(n, 'La directiva style está vacía: se ignora.');
      else b.style = id;
      return;
    }
    case 'tempo':
    case 'bpm': {
      const tempo = Number(value.replace(/[^\d.]/g, ''));
      if (!Number.isFinite(tempo) || tempo <= 0) {
        b.error(n, `Tempo no válido «${value}». Escribe un número de pulsos por minuto.`);
      } else if (tempo < MIN_TEMPO || tempo > MAX_TEMPO) {
        b.warn(n, `Tempo ${tempo} fuera de ${MIN_TEMPO} a ${MAX_TEMPO}: se ajusta.`);
        b.tempo = Math.min(MAX_TEMPO, Math.max(MIN_TEMPO, Math.round(tempo)));
      } else {
        b.tempo = Math.round(tempo);
      }
      return;
    }
    case 'time': {
      const time = parseTimeSignature(value);
      if (time) {
        b.flush();
        b.time = time;
      } else {
        b.error(n, `Compás no válido «${value}». Escribe por ejemplo 4/4, 3/4 o 6/8.`);
      }
      return;
    }
    case 'chords_per_bar': {
      const count = Number(value);
      if (Number.isInteger(count) && count >= 1 && count <= 8) {
        b.flush();
        b.chordsPerBar = count;
      } else {
        b.error(n, `chords_per_bar necesita un número entero de 1 a 8, no «${value}».`);
      }
      return;
    }
    default:
      if (!IGNORED.has(name)) b.warn(n, `Directiva desconocida «${name}»: se ignora.`);
  }
}

/** Una línea de rejilla: compases entre barras. Los acordes de un compás se reparten el tiempo. */
function gridCells(text: string): string[] {
  const cells = text
    .replace(/\|[:\]]|[:[]\|/g, '|')
    .replace(/\|{2,}/g, '|')
    .replace(/\s+x\d+\s*$/i, '')
    .split('|')
    .map((cell) => cell.replace(/:/g, ' ').trim());
  if (cells[0] === '') cells.shift();
  if (cells.at(-1) === '') cells.pop();
  return cells;
}

function gridLine(b: Builder, n: number, text: string) {
  b.flush();
  for (const cell of gridCells(text)) {
    if (cell === '') {
      b.warn(n, 'Compás vacío entre dos barras: se omite.');
      continue;
    }
    const tokens = cell.split(/\s+/);
    if (tokens.length === 1 && tokens[0] === '%') {
      const previous = b.bars.at(-1);
      if (!previous) {
        b.error(n, 'El signo % repite el compás anterior y todavía no hay ninguno.');
        continue;
      }
      const events = previous.events.map((index) => b.events[index] as ChordEvent);
      b.addBar(
        events.map((event) => ({
          symbol: event.symbol,
          chord: event.chord,
          simplified: event.simplified,
          line: n,
        })),
        events.map((event) => event.beats),
      );
      continue;
    }
    const items: ChordItem[] = [];
    const weights: number[] = [];
    let slots = false;
    for (const token of tokens) {
      if (token === '/' || token === '.') {
        slots = true;
        if (weights.length === 0) b.warn(n, `«${token}» sin acorde delante: se ignora.`);
        else weights[weights.length - 1] = (weights.at(-1) as number) + 1;
        continue;
      }
      items.push(toItem(b, token, n));
      weights.push(1);
    }
    if (items.length === 0) continue;
    if (slots) {
      const total = weights.reduce((sum, weight) => sum + weight, 0);
      if (total !== b.beats) {
        b.warn(
          n,
          `El compás tiene ${total} pulsos y la canción usa ${b.beats}: se reparte en proporción.`,
        );
      }
      b.addBar(items, weights);
    } else {
      b.addBar(items);
    }
  }
}

/**
 * Un golpe de la parte de una mano: un acorde, un acorde con figura (`Am@arp16`) o notas sueltas
 * en minúscula con su octava (`mi5`, `do4+mi4`), ADR 0029.
 */
function handItem(b: Builder, token: string, line: number): ChordItem {
  const notes = parseNotesToken(token);
  if (notes) {
    return {
      symbol: token,
      chord: noteSetChord(notes),
      simplified: false,
      line,
      figure: { kind: 'notes', notes },
    };
  }
  const at = token.indexOf('@');
  if (at < 0) return toItem(b, token, line);
  const item = toItem(b, token.slice(0, at), line);
  const figure = parseFigureSuffix(token.slice(at + 1));
  if (!figure) {
    b.warn(line, `Figura desconocida «${token.slice(at + 1)}»: el acorde se toca en bloque.`);
    return item;
  }
  return item.chord ? { ...item, figure } : item;
}

/** Una línea de la parte de una mano: compases entre barras con el ritmo propio de esa mano. */
function handLine(b: Builder, n: number, hand: HandName, text: string) {
  const track = b.handTracks[hand] as HandTrack;
  for (const cell of gridCells(text)) {
    if (cell === '') {
      b.warn(n, 'Compás vacío entre dos barras: se omite.');
      continue;
    }
    const tokens = cell.split(/\s+/);
    if (tokens.length === 1 && tokens[0] === '=') {
      track.cells.push({ line: n, kind: 'main', items: [] });
      continue;
    }
    if (tokens.length === 1 && tokens[0] === '%') {
      if (track.cells.length === 0) {
        b.error(n, 'El signo % repite el compás anterior y todavía no hay ninguno.');
        continue;
      }
      track.cells.push({ line: n, kind: 'repeat', items: [] });
      continue;
    }
    const items: ChordItem[] = [];
    const weights: number[] = [];
    let slots = false;
    for (const token of tokens) {
      if (token === '/' || token === '.') {
        slots = true;
        if (weights.length === 0) b.warn(n, `«${token}» sin acorde delante: se ignora.`);
        else weights[weights.length - 1] = (weights.at(-1) as number) + 1;
        continue;
      }
      items.push(handItem(b, token, n));
      weights.push(1);
    }
    if (items.length > 0) {
      track.cells.push({ line: n, kind: 'items', items, ...(slots ? { weights } : {}) });
    }
  }
}

/** Una línea de ChordPro: texto con acordes entre corchetes. */
function chordProLine(b: Builder, n: number, text: string) {
  const pairs: { item: ChordItem; text: string }[] = [];
  let lead = '';
  const add = (chunk: string) => {
    const last = pairs.at(-1);
    if (last) last.text += chunk;
    else lead += chunk;
  };
  let rest = text;
  while (rest.length > 0) {
    const open = rest.indexOf('[');
    if (open < 0) {
      add(rest);
      break;
    }
    add(rest.slice(0, open));
    const close = rest.indexOf(']', open);
    if (close < 0) {
      b.error(n, 'Corchete «[» sin cerrar: el resto de la línea se toma como letra.');
      add(rest.slice(open));
      break;
    }
    const symbol = rest.slice(open + 1, close).trim();
    if (symbol === '') b.warn(n, 'Corchetes vacíos «[]»: se ignoran.');
    else pairs.push({ item: toItem(b, symbol, n), text: '' });
    rest = rest.slice(close + 1);
  }
  const section = b.section();
  if (pairs.length === 0) {
    if (lead.trim() !== '') b.lines.push({ line: n, section, lead: lead.trim(), parts: [] });
    return;
  }
  for (const pair of pairs) b.enqueue(pair.item);
  b.lines.push({ line: n, section, lead: lead.replace(/\s+$/, ' ').trimStart(), parts: pairs });
}

function build(source: string, b: Builder) {
  let text = source.replace(/^\uFEFF/, '');
  if (text.length > MAX_SOURCE_CHARS) {
    b.error(
      1,
      `El texto es demasiado largo: se lee solo hasta los ${MAX_SOURCE_CHARS} primeros caracteres.`,
    );
    text = text.slice(0, MAX_SOURCE_CHARS);
  }
  let raw = text.split(/\r\n|\r|\n/);
  if (raw.length > MAX_SOURCE_LINES) {
    b.error(MAX_SOURCE_LINES, `Hay más de ${MAX_SOURCE_LINES} líneas: se lee solo hasta ahí.`);
    raw = raw.slice(0, MAX_SOURCE_LINES);
  }
  const lines = mergeChordsOverLyrics(raw.map((line, index) => ({ n: index + 1, text: line })));
  for (const { n, text: line } of lines) {
    const trimmed = line.trim();
    if (trimmed === '') {
      b.flush();
      continue;
    }
    if (trimmed.startsWith('#')) continue;
    const braces = DIRECTIVE.exec(line);
    if (braces) {
      directive(b, n, braces[1] as string);
      continue;
    }
    if (b.hand || b.ignoreHand) {
      if (b.hand && trimmed.includes('|')) handLine(b, n, b.hand, trimmed);
      else if (b.hand)
        b.warn(n, 'Dentro de la parte de una mano solo caben compases entre barras.');
      continue;
    }
    if (trimmed.startsWith('{')) {
      b.error(n, 'Directiva sin cerrar: falta «}».');
      continue;
    }
    if (trimmed.startsWith('|') || (b.inGrid && trimmed.includes('|'))) {
      gridLine(b, n, trimmed);
      continue;
    }
    const label = sectionLabel(trimmed);
    if (label !== null) {
      if (!b.explicitBlock) b.open(label, kindOfName(label), false);
      continue;
    }
    chordProLine(b, n, line);
  }
  if (b.hand)
    b.warn(
      lines.at(-1)?.n ?? 1,
      'La parte de una mano se queda sin cerrar: falta {end_of_right} o {end_of_left}.',
    );
  b.hand = null;
  b.close();
}

/**
 * Las partes de cada mano pasan a eventos alineados con los compases de la canción. Un compás sin
 * parte propia, o escrito con `=`, repite lo que toca el acompañamiento principal; `%` repite el
 * compás anterior de esa misma mano.
 */
function resolveHands(b: Builder): SongHands | null {
  const { right, left } = b.handTracks;
  if (!right && !left) return null;
  const cloneMain = (bar: Bar): ChordEvent[] =>
    bar.events.map((index) => ({ ...(b.events[index] as ChordEvent) }));
  const resolve = (name: HandName, track: HandTrack | null): ChordEvent[] => {
    if (!track) return b.events.map((event) => ({ ...event }));
    const label = name === 'right' ? 'derecha' : 'izquierda';
    if (track.cells.length > b.bars.length) {
      b.warn(
        track.line,
        `La mano ${label} tiene ${track.cells.length} compases y la canción ${b.bars.length}: se ignoran los últimos.`,
      );
    } else if (track.cells.length < b.bars.length) {
      b.warn(
        track.line,
        `La mano ${label} tiene ${track.cells.length} compases y la canción ${b.bars.length}: el resto repite el acompañamiento principal.`,
      );
    }
    const events: ChordEvent[] = [];
    let previous: ChordEvent[] = [];
    let previousCell: HandCell | null = null;
    b.bars.forEach((bar, index) => {
      const cell = track.cells[index];
      let barEvents: ChordEvent[];
      if (!cell || cell.kind === 'main') {
        barEvents = cloneMain(bar);
      } else if (cell.kind === 'repeat') {
        // Mismo reparto y mismos acordes que el compás anterior de esta mano, en este compás.
        const shift = bar.startBeat - (previous[0]?.startBeat ?? bar.startBeat);
        const base = previousCell;
        barEvents = previous.map((event) => ({
          ...event,
          startBeat: event.startBeat + shift,
          bar: bar.index,
          section: bar.section,
          line: base?.line ?? event.line,
        }));
      } else {
        const total = cell.weights?.reduce((sum, weight) => sum + weight, 0) ?? 0;
        const durations = cell.weights
          ? cell.weights.map((weight) => (weight * bar.beats) / total)
          : splitBeats(cell.items.length, bar.beats);
        let start = bar.startBeat;
        barEvents = cell.items.map((item, slot) => {
          const event: ChordEvent = {
            symbol: item.symbol,
            chord: item.chord,
            simplified: item.simplified,
            startBeat: start,
            beats: durations[slot] as number,
            bar: bar.index,
            section: bar.section,
            line: item.line,
            ...(item.figure ? { figure: item.figure } : {}),
          };
          start += event.beats;
          return event;
        });
      }
      events.push(...barEvents);
      previous = barEvents;
      previousCell = cell ?? null;
    });
    return events;
  };
  return { right: resolve('right', right), left: resolve('left', left) };
}

function finish(b: Builder): Song {
  // Las secciones sin compases (solo letra, o abiertas y vacías) no se muestran.
  const keep = b.sections.map((section) => section.barCount > 0);
  const remap: number[] = [];
  let next = 0;
  keep.forEach((kept, index) => {
    remap[index] = kept ? next++ : Math.max(0, next - 1);
  });
  const sections = b.sections.filter((_, index) => keep[index]);
  for (const bar of b.bars) bar.section = remap[bar.section] as number;
  for (const event of b.events) event.section = remap[event.section] as number;
  const indexOf = new Map(b.events.map((event, index) => [event, index]));
  const lines: LyricLine[] = b.lines.map((line) => ({
    section: remap[line.section] as number,
    line: line.line,
    lead: line.lead,
    parts: line.parts.flatMap((part) => {
      const event = part.item.event ? indexOf.get(part.item.event) : undefined;
      return event === undefined ? [] : [{ event, text: part.text }];
    }),
  }));
  return {
    title: b.title || 'Sin título',
    artist: b.artist,
    key: b.key,
    style: b.style,
    tempo: b.tempo,
    time: b.time,
    beatsPerBar: b.beats,
    sections,
    bars: b.bars,
    events: b.events,
    lines,
    hands: resolveHands(b),
    totalBeats: b.bars.reduce((sum, bar) => sum + bar.beats, 0),
  };
}

/**
 * Lee una canción en ChordPro, en rejilla de compases o con acordes sobre la letra. Nunca lanza:
 * devuelve la canción con lo que se pudo leer y una lista de errores y avisos con su línea.
 */
export function parseSong(source: string): ParseResult {
  const b = new Builder();
  try {
    build(String(source), b);
  } catch {
    b.error(1, 'Error inesperado al leer la canción.');
  }
  const song = finish(b);
  if (song.events.length === 0 && !b.errors.some((error) => error.severity === 'error')) {
    b.error(
      1,
      String(source).trim() === '' ? 'El texto está vacío.' : 'No se encontró ningún acorde.',
    );
  }
  return { song, errors: b.errors };
}
