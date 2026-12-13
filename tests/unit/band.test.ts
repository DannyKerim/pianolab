import { describe, expect, it } from 'vitest';
import {
  AUTO_BAND_STYLE,
  BAND_STYLES,
  DEFAULT_BAND_STYLE,
  bandStyleById,
  isBandStyle,
  resolveBandStyle,
  styleForTime,
} from '../../src/content/band-styles';
import { genericPattern, parseSong, planBand, patternFor } from '../../src/core/song';
import type { BandEvent, BandStyle } from '../../src/core/song';
import { loadCorpus } from '../helpers/song-corpus';

function notes(events: readonly BandEvent[], track: 'bass' | 'pad') {
  return events.flatMap((event) => (event.type === 'note' && event.track === track ? [event] : []));
}

const pop = bandStyleById('pop');

describe('estilos de la banda', () => {
  it('son siete, con nombre y descripción', () => {
    expect(BAND_STYLES.map((style) => style.id)).toEqual([
      'balada',
      'pop',
      'vals',
      'reggaeton',
      'clasico',
      'folk',
      'blues',
    ]);
    for (const style of BAND_STYLES) {
      expect(style.label.length).toBeGreaterThan(2);
      expect(style.description.length).toBeGreaterThan(20);
      expect(style.tempo).toBeGreaterThanOrEqual(50);
      expect(style.tempo).toBeLessThanOrEqual(180);
    }
    expect(bandStyleById('no existe').id).toBe(DEFAULT_BAND_STYLE);
  });

  it('cada golpe cae dentro de su compás y no se repite en el mismo instante', () => {
    for (const style of BAND_STYLES) {
      for (const [time, pattern] of Object.entries(style.patterns)) {
        const [numerator, denominator] = time.split('/').map(Number) as [number, number];
        const beats =
          denominator === 8 && numerator % 3 === 0 && numerator >= 6 ? numerator / 3 : numerator;
        const where = `${style.id} ${time}`;
        for (const hit of [...pattern.bass, ...pattern.drums, ...pattern.pad]) {
          expect(hit.at, where).toBeGreaterThanOrEqual(0);
          expect(hit.at, where).toBeLessThan(beats);
          expect(hit.velocity, where).toBeGreaterThan(0);
          expect(hit.velocity, where).toBeLessThanOrEqual(1);
        }
        for (const hit of [...pattern.bass, ...pattern.pad]) {
          expect(hit.beats, where).toBeGreaterThan(0);
          expect(hit.at + hit.beats, where).toBeLessThanOrEqual(beats + 1e-9);
        }
        const keys = pattern.drums.map((hit) => `${hit.piece}@${hit.at.toFixed(4)}`);
        expect(new Set(keys).size, where).toBe(keys.length);
        const bassKeys = pattern.bass.map((hit) => hit.at.toFixed(4));
        expect(new Set(bassKeys).size, where).toBe(bassKeys.length);
        // El estilo clásico no lleva batería; el resto marca el pulso con el bombo.
        expect(
          pattern.drums.some((hit) => hit.piece === 'kick'),
          where,
        ).toBe(style.id !== 'clasico');
      }
    }
  });

  it('cada estilo tiene patrón propio para su métrica principal', () => {
    expect(Object.keys(bandStyleById('vals').patterns)).toContain('3/4');
    expect(Object.keys(bandStyleById('reggaeton').patterns)).toContain('4/4');
    expect(Object.keys(bandStyleById('balada').patterns)).toEqual(['4/4', '3/4', '2/4', '6/8']);
  });
});

describe('estilo automático', () => {
  const time = (numerator: number, denominator: number) => ({ numerator, denominator });

  it('con un estilo elegido suena ese, mande lo que mande la canción', () => {
    const result = resolveBandStyle('vals', { style: 'clasico', time: time(4, 4) });
    expect(result).toMatchObject({ origin: 'manual' });
    expect(result.style.id).toBe('vals');
  });

  it('en automático gana el estilo que indica la canción', () => {
    const result = resolveBandStyle(AUTO_BAND_STYLE, { style: 'clasico', time: time(4, 4) });
    expect(result.style.id).toBe('clasico');
    expect(result.origin).toBe('cancion');
  });

  it('sin estilo en la canción se elige por el compás', () => {
    expect(styleForTime(time(4, 4))).toBe('pop');
    expect(styleForTime(time(3, 4))).toBe('vals');
    expect(styleForTime(time(2, 4))).toBe('folk');
    expect(styleForTime(time(6, 8))).toBe('balada');
    expect(styleForTime(time(12, 8))).toBe('balada');
    expect(styleForTime(time(5, 4))).toBe('pop');
    const result = resolveBandStyle(AUTO_BAND_STYLE, { style: null, time: time(3, 4) });
    expect(result).toMatchObject({ origin: 'compas' });
    expect(result.style.id).toBe('vals');
  });

  it('un estilo desconocido, en la canción o en los ajustes, no rompe nada', () => {
    expect(isBandStyle('inventado')).toBe(false);
    expect(isBandStyle(null)).toBe(false);
    expect(isBandStyle('blues')).toBe(true);
    expect(resolveBandStyle(AUTO_BAND_STYLE, { style: 'inventado', time: time(4, 4) }).origin).toBe(
      'compas',
    );
    expect(resolveBandStyle('inventado', { style: 'folk', time: time(4, 4) }).style.id).toBe(
      'folk',
    );
  });

  it('cada canción del corpus resuelve el estilo que indica y todos tienen patrón propio o el genérico', () => {
    for (const { expected, text } of loadCorpus()) {
      const { song } = parseSong(text);
      const result = resolveBandStyle(AUTO_BAND_STYLE, song);
      expect(result.style.id, expected.file).toBe(expected.style);
      expect(result.origin).toBe('cancion');
    }
  });
});

describe('estilos nuevos', () => {
  it('el clásico no lleva batería y late en cada pulso', () => {
    const { song } = parseSong('| C | G |');
    const events = planBand(song, bandStyleById('clasico'));
    expect(events.some((event) => event.type === 'drum')).toBe(false);
    expect([...new Set(notes(events, 'pad').map((event) => event.beat))]).toEqual([
      0, 1, 2, 3, 4, 5, 6, 7,
    ]);
  });

  it('el folk alterna raíz y quinta y responde a contratiempo', () => {
    const { song } = parseSong('| C |');
    const events = planBand(song, bandStyleById('folk'));
    expect(notes(events, 'bass').map((event) => event.midi % 12)).toEqual([0, 7]);
    expect([...new Set(notes(events, 'pad').map((event) => event.beat))]).toEqual([1, 3]);
  });

  it('el blues camina por la raíz, la tercera y la quinta con corcheas de swing', () => {
    const { song } = parseSong('| C |');
    const events = planBand(song, bandStyleById('blues'));
    expect(notes(events, 'bass').map((event) => event.midi % 12)).toEqual([0, 4, 7, 4]);
    const hats = events.flatMap((event) =>
      event.type === 'drum' && event.piece === 'hat' ? [event.beat] : [],
    );
    expect(hats.map((beat) => Math.round((beat % 1) * 100))).toEqual([0, 67, 0, 67, 0, 67, 0, 67]);
  });
});

describe('planBand', () => {
  it('el bajo sigue la raíz y el pad el acorde, con la batería en cada compás', () => {
    const { song } = parseSong('{time: 4/4}\n| C | F | G7 | C |');
    const events = planBand(song, pop);
    const bass = notes(events, 'bass');
    expect(bass.filter((event) => event.beat % 4 === 0).map((event) => event.midi % 12)).toEqual([
      0, 5, 7, 0,
    ]);
    expect(bass.every((event) => event.midi >= 36 && event.midi < 60)).toBe(true);
    const padAtStart = notes(events, 'pad').filter((event) => event.beat === 0);
    expect(padAtStart.map((event) => event.midi % 12).sort()).toEqual([0, 4, 7]);
    for (const bar of song.bars) {
      const drums = events.filter(
        (event) =>
          event.type === 'drum' && event.beat >= bar.startBeat && event.beat < bar.startBeat + 4,
      );
      expect(drums.some((event) => event.type === 'drum' && event.piece === 'kick')).toBe(true);
    }
  });

  it('un acorde con bajo pone ese bajo en el bajo y no en el pad', () => {
    const { song } = parseSong('| C/E |');
    const events = planBand(song, bandStyleById('balada'));
    const first = notes(events, 'bass')[0];
    expect(first?.midi).toBe(36 + 4);
    const fifth = notes(events, 'bass')[1];
    expect(fifth?.midi).toBe(36 + 7);
  });

  it('un silencio deja mudos el bajo y el pad pero no la batería', () => {
    const { song } = parseSong('| C | N.C. | G |');
    const events = planBand(song, pop);
    const silent = events.filter((event) => event.beat >= 4 && event.beat < 8);
    expect(silent.length).toBeGreaterThan(0);
    expect(silent.every((event) => event.type === 'drum')).toBe(true);
  });

  it('los acordes que empiezan a mitad de compás entran con su raíz y su pad', () => {
    const { song } = parseSong('| C G Am |');
    const events = planBand(song, bandStyleById('balada'));
    const bassStarts = notes(events, 'bass').map((event) => event.beat);
    expect(bassStarts).toContain(0);
    expect(bassStarts).toContain(2);
    expect(bassStarts).toContain(3);
    const padStarts = new Set(notes(events, 'pad').map((event) => event.beat));
    expect([...padStarts].sort()).toEqual([0, 2, 3]);
    // Ninguna nota se sostiene más allá de su acorde.
    for (const event of notes(events, 'pad')) {
      const owner = song.events.find(
        (chord) => event.beat >= chord.startBeat && event.beat < chord.startBeat + chord.beats,
      );
      expect(event.beat + event.beats).toBeLessThanOrEqual(
        (owner?.startBeat ?? 0) + (owner?.beats ?? 0) + 1e-9,
      );
    }
  });

  it('el vals toca el acorde en 2 y 3 y no en el 1', () => {
    const { song } = parseSong('{time: 3/4}\n| C | F |');
    const padBeats = [
      ...new Set(notes(planBand(song, bandStyleById('vals')), 'pad').map((event) => event.beat)),
    ];
    expect(padBeats).toEqual([1, 2, 4, 5]);
  });

  it('con una métrica sin patrón en el estilo usa el genérico', () => {
    const { song } = parseSong('{time: 5/4}\n| C | G |');
    const style = bandStyleById('reggaeton');
    expect(patternFor(style, song.time, song.beatsPerBar)).toEqual(genericPattern(5));
    const events = planBand(song, style);
    expect(events.length).toBeGreaterThan(10);
    expect(Math.max(...events.map((event) => event.beat))).toBeLessThan(10);
  });

  it('el patrón genérico es válido para cualquier número de pulsos', () => {
    for (const beats of [1, 2, 3, 4, 5, 6, 7, 9, 12]) {
      const pattern = genericPattern(beats);
      expect(pattern.drums.some((hit) => hit.piece === 'kick')).toBe(true);
      expect(pattern.drums.every((hit) => hit.at < beats)).toBe(true);
    }
  });

  it('una canción sin compases da una banda vacía', () => {
    expect(planBand(parseSong('').song, pop)).toEqual([]);
  });

  it('ordenada por pulso y sin salirse de la canción, con las 20 canciones y los 4 estilos', () => {
    for (const { expected, text } of loadCorpus()) {
      const { song } = parseSong(text);
      for (const style of BAND_STYLES as readonly BandStyle[]) {
        const events = planBand(song, style);
        const where = `${expected.file} ${style.id}`;
        expect(events.length, where).toBeGreaterThan(song.bars.length * 2);
        for (let index = 1; index < events.length; index++) {
          expect((events[index] as BandEvent).beat, where).toBeGreaterThanOrEqual(
            (events[index - 1] as BandEvent).beat,
          );
        }
        for (const event of events) {
          expect(event.beat, where).toBeGreaterThanOrEqual(0);
          expect(event.beat, where).toBeLessThan(song.totalBeats);
          expect(event.velocity, where).toBeGreaterThan(0);
          expect(event.velocity, where).toBeLessThanOrEqual(1);
          if (event.type === 'note') {
            expect(event.beats, where).toBeGreaterThan(0);
            expect(Number.isInteger(event.midi), where).toBe(true);
          }
        }
        // Tone no admite dos disparos de una misma voz en el mismo instante.
        const drums = events.flatMap((event) =>
          event.type === 'drum' ? [`${event.piece}@${event.beat.toFixed(6)}`] : [],
        );
        expect(new Set(drums).size, where).toBe(drums.length);
        const basses = notes(events, 'bass').map((event) => event.beat.toFixed(6));
        expect(new Set(basses).size, where).toBe(basses.length);
      }
    }
  });
});
