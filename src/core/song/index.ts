export { analyzeSong, detectKey, rankKeys, resolveKey } from './analysis';
export type { DetectedKey, KeyScore, ResolvedKey } from './analysis';
export { parseChordSymbol, parseKeyText } from './chord-symbol';
export type { ParsedSymbol } from './chord-symbol';
export { MAX_SOURCE_CHARS, parseSong } from './parse';
export {
  DEFAULT_TEMPO,
  DEFAULT_TIME,
  MAX_TEMPO,
  MIN_TEMPO,
  beatsPerBar,
  parseTimeSignature,
  splitBeats,
  timeText,
} from './time';
export type {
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
export { transposeSong, transposeSource, transposeSymbol } from './transpose';
export { splitChordSymbol, toLatinName } from './chord-symbol';
export type { SymbolParts } from './chord-symbol';
export { Timeline } from './timeline';
export type { TempoRamp } from './timeline';
export type { BandEvent, DrumPiece } from './band-types';
export { genericPattern, patternFor, percentToDb, planBand } from './band';
export type {
  BandSound,
  BandStyle,
  BarPattern,
  BassHit,
  BassNote,
  BassSound,
  DrumHit,
  PadHit,
  PadSound,
} from './band-types';
export { barAtBeat, eventAtBeat, eventIndexIn, loopOfBars, loopOfSection } from './loop';
export type { BeatRange } from './loop';
export { normalizeText, searchSongs } from './search';
export type { Searchable } from './search';
export {
  noteSetChord,
  parseFigureSuffix,
  parseNoteName,
  parseNotesToken,
  quarterPerBeat,
  realizeFigure,
} from './figures';
export type { Figure, FigureNote, FigurePattern, FigureStep, Subdivision } from './figures';
