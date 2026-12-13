import { buildChordFromName } from '../theory/chords';
import { buildKey, type Key } from '../theory/keys';
import { pitchClassOf } from '../theory/notes';
import type { Chord, ChordQuality } from '../theory/types';

export interface ParsedSymbol {
  /** Null en un silencio (`N.C.`). */
  chord: Chord | null;
  /** Silencio escrito (`N.C.`, `NC`). */
  rest: boolean;
  /** La calidad escrita no existe en el modelo y se tocó con la más cercana. */
  simplified: boolean;
}

const LATIN: Record<string, string> = {
  Do: 'C',
  Re: 'D',
  Mi: 'E',
  Fa: 'F',
  Sol: 'G',
  La: 'A',
  Si: 'B',
};

/** "Fadd9" y "Faug" son Fa americano con calidad, no Fa latino. */
const LATIN_ROOT = /^(Sol|Do|Re|Mi|Fa(?!dd|ug)|La|Si)/;

/** Raíz con alteración al principio del texto: devuelve el nombre americano y lo que sobra. */
function readNote(text: string): { name: string; rest: string } | null {
  const latin = LATIN_ROOT.exec(text);
  let letter: string;
  let after: string;
  if (latin) {
    letter = LATIN[latin[1] as string] as string;
    after = text.slice(latin[0].length);
  } else if (/^[A-G]/.test(text)) {
    letter = text.charAt(0);
    after = text.slice(1);
  } else {
    return null;
  }
  let accidental = '';
  if (after.startsWith('#') || after.startsWith('♯')) accidental = '#';
  else if (after.startsWith('b') || after.startsWith('♭')) accidental = 'b';
  return { name: `${letter}${accidental}`, rest: after.slice(accidental ? 1 : 0) };
}

const REST = /^(N\.?C\.?|n\.?c\.?|\(N\.?C\.?\))$/;

type Quality = { quality: ChordQuality; simplified: boolean };

const EXACT: [RegExp, ChordQuality, boolean][] = [
  [/^$/, 'major', false],
  [/^(maj|M|ma)$/, 'major', false],
  [/^(maj7|M7|Δ|Δ7|ma7|maj7#11)$/, 'major7', false],
  [/^(maj9|M9|Δ9|maj11|maj13|M11|M13)$/, 'major7', true],
  [/^(m7b5|min7b5|mi7b5|-7b5|ø|ø7|m7♭5|m7\(b5\)|min7\(b5\))$/, 'halfDiminished7', false],
  [/^(dim7|°7|o7)$/, 'diminished7', false],
  [/^(dim|°|o)$/, 'diminished', false],
  [/^(aug|\+|aug7|\+7|7#5|7\+5)$/, 'augmented', false],
  [/^(m|min|mi|-)$/, 'minor', false],
  [/^(m7|min7|mi7|-7)$/, 'minor7', false],
  [/^(m9|min9|mi9|-9|m11|m13|min11|min13|-11|-13)$/, 'minor7', true],
  [/^(m6|min6|-6|m69|m6\/9|mM7|minMaj7|m\(maj7\)|madd9|m\(add9\))$/, 'minor', true],
  [/^sus2$/, 'sus2', false],
  [/^(sus4|sus)$/, 'sus4', false],
  [/^(7sus4|7sus|9sus4|9sus|sus4\(7\)|11)$/, 'sus4', true],
  [/^(add9|add2|\(add9\)|add)$/, 'add9', false],
  [/^2$/, 'sus2', true],
  [/^4$/, 'sus4', true],
  [/^7$/, 'dominant7', false],
  [
    /^(9|13|7b9|7#9|7b5|7#11|7b13|7alt|dom7|7\(b9\)|7\(#9\)|7\(b5\)|7\(#11\)|7\(b13\))$/,
    'dominant7',
    true,
  ],
  [/^(6|69|6\/9|maj6|M6|5|add13|\(6\))$/, 'major', true],
];

function parseQuality(suffix: string): Quality | null {
  const clean = suffix.replace(/\s+/g, '').replace(/−/g, '-');
  for (const [pattern, quality, simplified] of EXACT) {
    if (pattern.test(clean)) return { quality, simplified };
  }
  const match =
    /^(?<minor>m(?!aj)|min|mi|-)?(?<maj>maj|M|Δ|ma)?(?<ext>\d{1,2})?(?<alt>(?:[#b+-]\d{1,2})*)(?<sus>sus[24]?)?(?<add>add\d{1,2})?$/.exec(
      clean,
    );
  if (!match?.groups) return null;
  const { minor, maj, ext, alt, sus, add } = match.groups;
  const extra = Boolean(alt) || Boolean(add);
  if (sus) return { quality: sus === 'sus2' ? 'sus2' : 'sus4', simplified: Boolean(ext) || extra };
  if (minor) {
    return ext === '7' && !extra && !maj
      ? { quality: 'minor7', simplified: false }
      : { quality: 'minor', simplified: Boolean(ext) || extra || Boolean(maj) };
  }
  if (maj)
    return { quality: ext ? 'major7' : 'major', simplified: Boolean(ext && ext !== '7') || extra };
  if (ext === '7') return { quality: 'dominant7', simplified: extra };
  if (ext && Number(ext) >= 9) return { quality: 'dominant7', simplified: true };
  if (ext) return { quality: 'major', simplified: true };
  if (add) return { quality: 'add9', simplified: add !== 'add9' };
  return { quality: 'major', simplified: true };
}

export interface SymbolParts {
  /** Raíz en notación americana con su alteración ("Bb", "F#"). */
  root: string;
  /** La raíz estaba escrita en notación latina ("Sib"). */
  latin: boolean;
  /** Lo que va entre la raíz y el bajo ("m7", "sus4"). */
  suffix: string;
  /** Bajo en notación americana, o null. */
  bass: string | null;
}

/** Descompone un símbolo ("Sib/Re" en raíz, sufijo y bajo) sin comprobar que la calidad exista. */
export function splitChordSymbol(text: string): SymbolParts | null {
  let source = text
    .trim()
    .replace(/^\((.*)\)$/, '$1')
    .replace(/\s+/g, '');
  if (source === '' || REST.test(source)) return null;
  let bass: string | null = null;
  const slash = source.indexOf('/');
  if (slash > 0) {
    const tail = source.slice(slash + 1);
    const note = readNote(tail);
    if (note && note.rest === '') {
      bass = note.name;
      source = source.slice(0, slash);
    } else if (!/^\d/.test(tail)) {
      return null;
    }
  }
  const root = readNote(source);
  if (!root) return null;
  return { root: root.name, latin: LATIN_ROOT.test(source), suffix: root.rest, bass };
}

/** Nombre de una nota americana ("Bb") en latina ("Sib"). */
export function toLatinName(name: string): string {
  const letter = Object.entries(LATIN).find(([, american]) => american === name.charAt(0))?.[0];
  return `${letter ?? name.charAt(0)}${name.slice(1)}`;
}

/**
 * Lee un símbolo de acorde escrito por una persona: raíces americanas y latinas (`Bb`, `Sib`),
 * calidades habituales (`m`, `-`, `maj7`, `Δ`, `°`, `ø`, `sus4`, `add9`, `7`), extensiones que se
 * simplifican, bajo con barra y silencio `N.C.`. Devuelve null si no es un acorde.
 */
export function parseChordSymbol(text: string): ParsedSymbol | null {
  const source = text
    .trim()
    .replace(/^\((.*)\)$/, '$1')
    .replace(/\s+/g, '');
  if (source === '') return null;
  if (REST.test(source)) return { chord: null, rest: true, simplified: false };
  const parts = splitChordSymbol(source);
  if (!parts) return null;
  const quality = parseQuality(parts.suffix);
  if (!quality) return null;
  const bass =
    parts.bass !== null && pitchClassOf(parts.bass) !== pitchClassOf(parts.root)
      ? parts.bass
      : null;
  return {
    chord: buildChordFromName(parts.root, quality.quality, { bass }),
    rest: false,
    simplified: quality.simplified,
  };
}

/** Tonalidad escrita: `G`, `Am`, `F# minor`, `La menor`, `Do`. Null si no se entiende. */
export function parseKeyText(text: string): Key | null {
  const match = /^\s*(Do|Re|Mi|Fa|Sol|La|Si|[A-Ga-g])\s*([#b♯♭]?)\s*(.*?)\s*$/.exec(text);
  if (!match) return null;
  const letterText = match[1] as string;
  const letter = LATIN[letterText] ?? letterText.toUpperCase();
  const accidental = match[2] === '♯' ? '#' : match[2] === '♭' ? 'b' : (match[2] as string);
  const mode = match[3] as string;
  let minor: boolean;
  if (mode === 'M' || /^(|maj|major|mayor|ma)$/i.test(mode)) minor = false;
  else if (/^(m|min|minor|menor|mi)$/i.test(mode)) minor = true;
  else return null;
  return buildKey(pitchClassOf(`${letter}${accidental}`), minor ? 'minor' : 'major');
}
