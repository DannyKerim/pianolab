import { voiceLead } from '../theory/voicing';
import type { Chord } from '../theory/types';
import type { BandEvent, BandStyle, BarPattern, BassHit, BassNote } from './band-types';
import { timeText } from './time';
import type { ChordEvent, Song } from './types';

/** El bajo toca entre Do2 y Si2. */
const BASS_BASE = 36;
const EPSILON = 1e-9;

/** Patrón de reserva para una métrica sin patrón propio: bombo, caja a mitad, pulsos en el hi-hat. */
export function genericPattern(beats: number): BarPattern {
  const count = Math.max(1, Math.round(beats));
  const middle = Math.floor(count / 2);
  return {
    bass: [{ at: 0, note: 'root', beats: count * 0.9, velocity: 0.8 }],
    drums: [
      { at: 0, piece: 'kick', velocity: 0.9 },
      ...(count > 1 ? [{ at: middle, piece: 'snare' as const, velocity: 0.55 }] : []),
      ...Array.from({ length: count }, (_, beat) => ({
        at: beat,
        piece: 'hat' as const,
        velocity: 0.3,
      })),
    ],
    pad: [{ at: 0, beats: count, velocity: 0.35 }],
  };
}

/** El patrón del estilo para esa métrica y número de pulsos por compás. */
export function patternFor(style: BandStyle, time: Song['time'], beatsPerBar: number): BarPattern {
  return style.patterns[timeText(time)] ?? genericPattern(beatsPerBar);
}

function bassMidi(chord: Chord, note: BassNote): number {
  const bass = chord.bass?.pitchClass ?? chord.rootPitchClass;
  switch (note) {
    case 'root':
      return BASS_BASE + bass;
    case 'octave':
      return BASS_BASE + 12 + bass;
    case 'fifth':
      return BASS_BASE + ((chord.rootPitchClass + 7) % 12);
    case 'third': {
      const third = chord.notes.find((candidate) => candidate.role === 'third');
      return BASS_BASE + ((chord.rootPitchClass + (third?.semitones ?? 4)) % 12);
    }
  }
}

/**
 * Lo que toca la banda a lo largo de toda la canción, ordenado por pulso. El bajo sigue la raíz
 * (o el bajo escrito en un acorde con barra), el pad usa las voces conducidas de la teoría y la
 * batería sigue el compás sin importar el acorde. Un silencio (`N.C.`) deja mudos bajo y pad.
 */
export function planBand(song: Song, style: BandStyle): BandEvent[] {
  const pattern = patternFor(style, song.time, song.beatsPerBar);
  const playable = song.events.filter((event) => event.chord !== null);
  const voicings = voiceLead(playable.map((event) => event.chord as Chord));
  const voicingOf = new Map(playable.map((event, index) => [event, voicings[index]]));
  const events: BandEvent[] = [];

  for (const bar of song.bars) {
    for (const hit of pattern.drums) {
      if (hit.at >= bar.beats - EPSILON) continue;
      events.push({
        type: 'drum',
        beat: bar.startBeat + hit.at,
        piece: hit.piece,
        velocity: hit.velocity,
      });
    }
    for (const index of bar.events) {
      const event = song.events[index] as ChordEvent;
      if (!event.chord) continue;
      const end = event.startBeat + event.beats;
      const chord = event.chord;

      // Bajo: los golpes del patrón dentro del acorde; si empieza a mitad de compás, la raíz al entrar.
      const bassHits: BassHit[] = pattern.bass
        .map((hit) => ({ ...hit, at: bar.startBeat + hit.at }))
        .filter((hit) => hit.at >= event.startBeat - EPSILON && hit.at < end - EPSILON);
      if (!bassHits.some((hit) => Math.abs(hit.at - event.startBeat) < EPSILON)) {
        bassHits.unshift({ at: event.startBeat, note: 'root', beats: 1, velocity: 0.8 });
      }
      for (const hit of bassHits) {
        events.push({
          type: 'note',
          beat: hit.at,
          track: 'bass',
          midi: bassMidi(chord, hit.note),
          beats: Math.min(hit.beats, end - hit.at),
          velocity: hit.velocity,
        });
      }

      // Pad: los ataques del patrón dentro del acorde; si ninguno cae al entrar, uno al empezar.
      const voicing = voicingOf.get(event);
      if (voicing) {
        const strikes = pattern.pad
          .map((hit) => ({ ...hit, at: bar.startBeat + hit.at }))
          .filter((hit) => hit.at >= event.startBeat - EPSILON && hit.at < end - EPSILON);
        const first = strikes[0];
        const barHead =
          pattern.pad.length > 0 && Math.abs(event.startBeat - bar.startBeat) < EPSILON;
        if (!first || (!barHead && Math.abs(first.at - event.startBeat) > EPSILON)) {
          strikes.unshift({ at: event.startBeat, beats: end - event.startBeat, velocity: 0.35 });
        }
        for (const strike of strikes) {
          for (const note of voicing.notes) {
            events.push({
              type: 'note',
              beat: strike.at,
              track: 'pad',
              midi: note.midi,
              beats: Math.min(strike.beats, end - strike.at),
              velocity: strike.velocity,
            });
          }
        }
      }
    }
  }
  return events.sort((a, b) => a.beat - b.beat);
}

/** Nivel de base del volumen por pista: 80 % equivale a 0 dB. */
const UNITY_PERCENT = 80;
const MUTE_DB = -80;

/** Pasa un volumen de 0 a 100 a dB sobre el nivel de base; 0 es silencio. */
export function percentToDb(percent: number): number {
  if (!(percent > 0)) return MUTE_DB;
  return Math.max(MUTE_DB, 20 * Math.log10(percent / UNITY_PERCENT));
}
