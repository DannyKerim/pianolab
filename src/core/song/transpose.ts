import { buildKey, buildKeyFromName, keySignature, type Key, type KeyMode } from '../theory/keys';
import { pitchClassOf } from '../theory/notes';
import { resolveKey } from './analysis';
import { parseChordSymbol, parseKeyText, splitChordSymbol, toLatinName } from './chord-symbol';
import { noteSetChord, parseNotesToken, shiftNotes, writeNote } from './figures';
import { DIRECTIVE, chordOnlyLines, parseSong, sectionLabel } from './parse';
import type { ChordEvent, Song } from './types';

const SHARP_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'] as const;
const FLAT_NAMES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'] as const;

const NATURAL_EQUIVALENT: Record<string, string> = { Cb: 'B', Fb: 'E', 'E#': 'F', 'B#': 'C' };

function mod12(value: number): number {
  return ((Math.trunc(value) % 12) + 12) % 12;
}

/**
 * Ortografía de una clase de nota en la tonalidad de destino: la de su escala si pertenece a ella
 * (Mib mayor escribe Sib y Lab) y, si no, sostenidos o bemoles según la armadura.
 */
function spell(pitchClass: number, key: Key | null): string {
  const pc = mod12(pitchClass);
  if (key) {
    const inScale = key.scale.find((note) => pitchClassOf(note) === pc);
    // Cb, Fb, E# y B# existen en la escala pero nadie los escribe en un cifrado.
    if (inScale) return NATURAL_EQUIVALENT[inScale] ?? inScale;
    if (keySignature(key).kind === 'sharps') return SHARP_NAMES[pc] as string;
  }
  return FLAT_NAMES[pc] as string;
}

function rewrite(symbol: string, semitones: number, key: Key | null): string {
  const parts = splitChordSymbol(symbol);
  if (!parts || parseChordSymbol(symbol) === null) return symbol;
  const name = (note: string) => {
    const spelled = spell(pitchClassOf(note) + semitones, key);
    return parts.latin ? toLatinName(spelled) : spelled;
  };
  const trimmed = symbol.trim();
  const wrapped = /^\(.*\)$/.test(trimmed);
  const text = `${name(parts.root)}${parts.suffix}${parts.bass === null ? '' : `/${name(parts.bass)}`}`;
  return wrapped ? `(${text})` : text;
}

/** Tonalidad con la ortografía que se escribe en un cifrado (Mib menor y no Re# menor). */
function keyFor(pitchClass: number, mode: KeyMode): Key {
  const pc = mod12(pitchClass);
  return mode === 'minor' && pc === 3 ? buildKeyFromName('Eb', 'minor') : buildKey(pc, mode);
}

/** La tonalidad como se escribió: en latina o americana, con su palabra o con "m". */
function writeKey(key: Key, original: string): string {
  const latin = /^(Do|Re|Mi|Fa|Sol|La|Si)/.test(original.trim());
  const tonic = latin ? toLatinName(key.tonic) : key.tonic;
  const minor = key.mode === 'minor';
  if (/mayor|menor/i.test(original)) return `${tonic} ${minor ? 'menor' : 'mayor'}`;
  if (/major|minor/i.test(original)) return `${tonic} ${minor ? 'minor' : 'major'}`;
  return `${tonic}${minor ? 'm' : ''}`;
}

/** Lo que cambia al transportar: la tonalidad de destino y cómo se escribe cada nota. */
function targetKey(song: Song, semitones: number): Key | null {
  const resolved = resolveKey(song);
  return resolved ? keyFor(resolved.key.tonicPitchClass + semitones, resolved.key.mode) : null;
}

/** Símbolo de acorde transportado, escrito en la misma notación que el original. */
export function transposeSymbol(symbol: string, semitones: number, key: Key | null = null): string {
  return rewrite(symbol, semitones, key);
}

/** La canción en otra tonalidad: acordes, símbolos y tonalidad indicada. Lo demás no cambia. */
export function transposeSong(song: Song, semitones: number): Song {
  const shift = mod12(semitones);
  if (shift === 0) return song;
  const key = targetKey(song, shift);
  const move = (event: ChordEvent): ChordEvent => {
    if (event.figure?.kind === 'notes') {
      const notes = shiftNotes(event.figure.notes, shift, (pc) => spell(pc, key));
      const latin = /^(do|re|mi|fa|sol|la|si)/.test(event.symbol);
      return {
        ...event,
        symbol: notes.map((note) => writeNote(note, latin)).join('+'),
        chord: noteSetChord(notes),
        figure: { kind: 'notes', notes },
      };
    }
    if (!event.chord) return event;
    const symbol = rewrite(event.symbol, shift, key);
    const parsed = parseChordSymbol(symbol);
    return parsed?.chord ? { ...event, symbol, chord: parsed.chord } : event;
  };
  return {
    ...song,
    key: song.key ? keyFor(song.key.tonicPitchClass + shift, song.key.mode) : null,
    events: song.events.map(move),
    hands: song.hands
      ? { right: song.hands.right.map(move), left: song.hands.left.map(move) }
      : null,
  };
}

/** Un golpe de rejilla o de la parte de una mano: acorde, acorde con figura o notas sueltas. */
function rewriteToken(token: string, semitones: number, key: Key | null): string {
  const notes = parseNotesToken(token);
  if (notes) {
    const latin = /^(do|re|mi|fa|sol|la|si)/.test(token);
    return shiftNotes(notes, semitones, (pc) => spell(pc, key))
      .map((note) => writeNote(note, latin))
      .join('+');
  }
  const at = token.indexOf('@');
  if (at > 0) return `${rewrite(token.slice(0, at), semitones, key)}${token.slice(at)}`;
  return rewrite(token, semitones, key);
}

function rewriteTokens(text: string, semitones: number, key: Key | null): string {
  return text.replace(/[^\s|]+/g, (token) => rewriteToken(token, semitones, key));
}

/** Acordes entre corchetes y en rejillas; una línea de solo acordes conserva sus columnas. */
function rewriteLine(
  text: string,
  semitones: number,
  key: Key | null,
  context: { chordOnly: boolean; inGrid: boolean },
): string {
  const trimmed = text.trim();
  if (trimmed === '' || trimmed.startsWith('#')) return text;
  const braces = DIRECTIVE.exec(text);
  if (braces) {
    const match = /^(\s*\{\s*(?:key|k)\s*[:\s]\s*)(.*?)(\s*\}\s*)$/i.exec(text);
    if (!match) return text;
    const written = match[2] as string;
    const parsed = parseKeyText(written);
    if (!parsed) return text;
    const newKey = keyFor(parsed.tonicPitchClass + semitones, parsed.mode);
    return `${match[1]}${writeKey(newKey, written)}${match[3]}`;
  }
  if (trimmed.startsWith('|') || (context.inGrid && trimmed.includes('|'))) {
    return rewriteTokens(text, semitones, key);
  }
  if (sectionLabel(trimmed) !== null && !trimmed.includes('[')) return text;
  if (text.includes('[')) {
    return text.replace(
      /\[([^\]]*)\]/g,
      (_all, symbol: string) => `[${rewrite(symbol, semitones, key)}]`,
    );
  }
  if (context.chordOnly) {
    let out = '';
    for (const match of text.matchAll(/\S+/g)) {
      const column = match.index;
      if (out.length < column) out = out.padEnd(column, ' ');
      else if (out.length > 0) out += ' ';
      out += rewrite(match[0], semitones, key);
    }
    return out;
  }
  return text;
}

/**
 * Reescribe el texto de la canción con los acordes transportados, sin tocar la letra ni el resto
 * del formato. Es lo que se guarda como versión transportada (ADR 0014).
 */
export function transposeSource(source: string, semitones: number, song?: Song): string {
  const shift = mod12(semitones);
  if (shift === 0) return source;
  const parsed = song ?? parseSong(source).song;
  const key = targetKey(parsed, shift);
  const pieces = source.split(/(\r\n|\r|\n)/);
  const lines = pieces.filter((_, index) => index % 2 === 0);
  const chordOnly = chordOnlyLines(lines);
  let inGrid = false;
  const rewritten = lines.map((line, index) => {
    const directive = DIRECTIVE.exec(line);
    if (directive) {
      const name = (directive[1] as string).trim().split(/[:\s]/)[0]?.toLowerCase() ?? '';
      if (name === 'start_of_grid' || name === 'sog') inGrid = true;
      if (/^(end_of_|eo)/.test(name)) inGrid = false;
    }
    return rewriteLine(line, shift, key, { chordOnly: chordOnly.has(index), inGrid });
  });
  return pieces
    .map((piece, index) => (index % 2 === 0 ? (rewritten[index / 2] as string) : piece))
    .join('');
}
