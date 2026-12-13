import { describe, expect, it } from 'vitest';
import {
  FollowAligner,
  WaitAligner,
  alignFollow,
  type AlignedFrame,
  type ExpectedChord,
} from '../../src/core/practice';
import { buildChord, buildChordFromName } from '../../src/core/theory';

/** Do, La menor, Fa y Sol a 120 BPM: un compás (2 s) por acorde. */
const C = [60, 64, 67];
const AM = [57, 60, 64];
const F = [53, 57, 60];
const G = [55, 59, 62];
const BAR = 2000;
const W = 150;

const TARGETS = {
  C: { chord: buildChord(0, 'major') },
  Am: { chord: buildChord(9, 'minor') },
  F: { chord: buildChord(5, 'major') },
  G: { chord: buildChord(7, 'major') },
};
type Name = keyof typeof TARGETS;

function song(names: Name[], start = 1000): ExpectedChord[] {
  return names.map((name, seq) => ({
    seq,
    index: seq,
    loop: 0,
    target: TARGETS[name],
    startMs: start + seq * BAR,
    endMs: start + (seq + 1) * BAR,
  }));
}

/** Un acorde pulsado en `t` y soltado `hold` ms después, como lo manda un teclado MIDI. */
function strike(t: number, notes: number[], hold = BAR - 100, source = 'midi'): AlignedFrame[] {
  return [
    { t, notes, onset: true, source },
    { t: t + hold, notes: [], onset: false, source },
  ];
}

function align(chords: ExpectedChord[], frames: AlignedFrame[]) {
  return alignFollow(chords, frames, { windowMs: W });
}

describe('FollowAligner: interpretaciones simuladas', () => {
  const chords = song(['C', 'Am', 'F', 'G']);

  it('perfecta: cuatro aciertos a tiempo', () => {
    const frames = [C, AM, F, G].flatMap((notes, i) => strike(1000 + i * BAR, notes));
    const result = align(chords, frames);
    expect(result.map((a) => a.status)).toEqual(['ok', 'ok', 'ok', 'ok']);
    expect(result.map((a) => a.deviationMs)).toEqual([0, 0, 0, 0]);
    expect(result.map((a) => a.timing)).toEqual(['onTime', 'onTime', 'onTime', 'onTime']);
    expect(result[0]?.source).toBe('midi');
    expect(result[0]?.played).toEqual(C);
  });

  it('con retrasos: dentro de la ventana es acierto, fuera es parcial con su desviación', () => {
    const offsets = [40, 120, 400, 900];
    const frames = [C, AM, F, G].flatMap((notes, i) => strike(1000 + i * BAR + offsets[i]!, notes));
    const result = align(chords, frames);
    expect(result.map((a) => a.deviationMs)).toEqual(offsets);
    expect(result.map((a) => a.status)).toEqual(['ok', 'ok', 'partial', 'partial']);
    expect(result.map((a) => a.timing)).toEqual(['onTime', 'onTime', 'late', 'late']);
    expect(result.every((a) => a.harmonic === 'ok')).toBe(true);
  });

  it('un adelanto dentro de la ventana cuenta para el acorde que viene', () => {
    const frames = [...strike(1000, C, 1850), ...strike(2900, AM)];
    const result = align(chords.slice(0, 2), frames);
    expect(result[0]?.status).toBe('ok');
    expect(result[1]).toMatchObject({ status: 'ok', deviationMs: -100, timing: 'onTime' });
  });

  it('un adelanto grande se reconoce como del acorde siguiente, no como fallo del actual', () => {
    // Am se toca 600 ms antes de su compás, en mitad del de C.
    const frames = [...strike(1000, C, 900), ...strike(2400, AM)];
    const result = align(chords.slice(0, 2), frames);
    expect(result[0]?.status).toBe('ok');
    expect(result[1]).toMatchObject({ harmonic: 'ok', status: 'partial', timing: 'early' });
    expect(result[1]?.deviationMs).toBe(-600);
  });

  it('un retraso grande se le da al acorde anterior si aún no lo tenía', () => {
    // C llega tarde, ya dentro del compás de Am; Am se toca a tiempo justo después.
    const frames = [...strike(3050, C, 40), ...strike(3100, AM)];
    const result = align(chords.slice(0, 2), frames);
    expect(result[0]).toMatchObject({ harmonic: 'ok', status: 'partial', timing: 'late' });
    expect(result[0]?.deviationMs).toBe(2050);
    expect(result[1]).toMatchObject({ status: 'ok', deviationMs: 100 });
  });

  it('con acordes saltados: el saltado queda vacío y los demás no se resienten', () => {
    const frames = [...strike(1000, C), ...strike(5000, F), ...strike(7000, G)];
    const result = align(chords, frames);
    expect(result.map((a) => a.status)).toEqual(['ok', 'empty', 'ok', 'ok']);
  });

  it('con acordes repetidos: el mismo acorde sostenido vale para el compás siguiente', () => {
    const repeated = song(['C', 'C', 'G', 'G']);
    // C se pulsa una vez y se sostiene dos compases; G se vuelve a atacar en su segundo compás.
    const frames = [
      ...strike(1000, C, 2 * BAR - 50),
      ...strike(5000, G, BAR - 100),
      ...strike(7030, G),
    ];
    const result = align(repeated, frames);
    expect(result.map((a) => a.status)).toEqual(['ok', 'ok', 'ok', 'ok']);
    expect(result[1]?.deviationMs).toBe(0);
    expect(result[3]?.deviationMs).toBe(30);
  });

  it('repetir el acorde dentro de su compás no resta', () => {
    const frames = [...strike(1010, C, 500), ...strike(1700, C, 500), ...strike(2050, C, 400)];
    const result = align(chords.slice(0, 1), frames);
    expect(result[0]).toMatchObject({ status: 'ok', deviationMs: 10 });
  });

  it('con pérdida y recuperación: falla mientras está perdido y vuelve a acertar al entrar', () => {
    const long = song(['C', 'Am', 'F', 'G', 'C', 'Am', 'F', 'G']);
    const wrong = [62, 66, 69];
    const frames = [
      ...strike(1000, C),
      ...strike(3000, AM),
      // Perdido: toca un acorde que no está en la canción en los compases 3 a 5.
      ...strike(5000, wrong),
      ...strike(7300, wrong),
      ...strike(9100, wrong),
      // Recupera la entrada en el compás 6 y sigue bien.
      ...strike(11040, AM),
      ...strike(13000, F),
      ...strike(15000, G),
    ];
    const result = align(long, frames);
    expect(result.map((a) => a.status)).toEqual([
      'ok',
      'ok',
      'error',
      'error',
      'error',
      'ok',
      'ok',
      'ok',
    ]);
    expect(result[2]?.extra.length).toBeGreaterThan(0);
  });

  it('un acorde incompleto es parcial y anota lo que falta', () => {
    const result = align(chords.slice(0, 1), strike(1000, [60, 64]));
    expect(result[0]).toMatchObject({ status: 'partial', harmonic: 'partial', missing: [7] });
    expect(result[0]?.deviationMs).toBeNull();
  });

  it('soltar notas del acorde anterior no cuenta como intento, salvo que deje el acorde bien', () => {
    // Se toca C con una nota de más; al soltar la que sobra queda C justo.
    const frames: AlignedFrame[] = [
      { t: 1000, notes: [60, 64, 67, 70], onset: true },
      { t: 1080, notes: C, onset: false },
    ];
    const result = align(chords.slice(0, 1), frames);
    expect(result[0]).toMatchObject({ status: 'ok', deviationMs: 80 });
  });

  it('los acordes con bajo escrito exigen el bajo', () => {
    const slash = [
      {
        seq: 0,
        index: 0,
        loop: 0,
        target: { chord: buildChordFromName('C', 'major', { bass: 'E' }) },
        startMs: 0,
        endMs: BAR,
      },
    ];
    expect(align(slash, strike(0, [52, 60, 67]))[0]?.status).toBe('ok');
    expect(align(slash, strike(0, [48, 64, 67]))[0]?.status).toBe('partial');
  });
});

describe('FollowAligner en tiempo real', () => {
  it('cierra cada acorde cuando ya no le puede llegar nada y deja ver el que suena', () => {
    const aligner = new FollowAligner({ windowMs: W });
    const chords = song(['C', 'Am', 'F']);
    aligner.add(chords[0]!);
    for (const frame of strike(1000, C)) aligner.push(frame);
    expect(aligner.advance(2500)).toEqual([]);
    expect(aligner.peek(0)?.status).toBe('ok');
    aligner.add(chords[1]!);
    // Antes de pasado el alcance del retraso, C sigue abierto.
    expect(aligner.advance(3100)).toEqual([]);
    const closed = aligner.advance(4100);
    expect(closed.map((a) => a.seq)).toEqual([0]);
    expect(aligner.finalized).toBe(1);
    expect(aligner.peek(0)).toBeNull();
    aligner.add(chords[2]!);
    for (const frame of strike(3000, AM)) aligner.push(frame);
    const rest = aligner.flush();
    expect(rest.map((a) => [a.seq, a.status])).toEqual([
      [1, 'ok'],
      [2, 'empty'],
    ]);
  });

  it('da el mismo resultado que la interpretación completa', () => {
    const chords = song(['C', 'Am', 'F', 'G']);
    const frames = [
      ...strike(1050, C),
      ...strike(2400, AM),
      ...strike(5300, [53, 57]),
      ...strike(7600, G),
    ];
    const batch = align(chords, frames);
    const live = new FollowAligner({ windowMs: W });
    const out = [];
    let next = 0;
    for (let now = 0; now <= 10_000; now += 16) {
      while (next < chords.length && chords[next]!.startMs <= now) live.add(chords[next++]!);
      for (const frame of frames.filter((f) => f.t > now - 16 && f.t <= now)) live.push(frame);
      out.push(...live.advance(now));
    }
    out.push(...live.flush());
    expect(out).toEqual(batch);
  });
});

describe('WaitAligner: modo estricto', () => {
  const chords = song(['C', 'Am', 'F', 'G']);

  it('acierta a la primera: acierto con su tiempo de reacción', () => {
    const aligner = new WaitAligner({ windowMs: W });
    expect(aligner.open(chords[0]!)).toEqual([]);
    expect(aligner.waiting?.seq).toBe(0);
    const hit = aligner.push({ t: 1800, notes: C, onset: true, source: 'midi' });
    expect(hit).toMatchObject({ status: 'ok', reactionMs: 800, tries: 0, source: 'midi' });
    expect(aligner.waiting).toBeNull();
  });

  it('cada intento fallido cuenta y el acierto posterior vale como parcial', () => {
    const aligner = new WaitAligner({ windowMs: W });
    aligner.open(chords[0]!);
    for (const frame of strike(1200, [60, 63, 67], 300)) aligner.push(frame);
    for (const frame of strike(1700, [60, 65, 69], 300)) aligner.push(frame);
    const hit = aligner.push({ t: 2600, notes: C, onset: true });
    expect(hit).toMatchObject({ status: 'partial', harmonic: 'ok', tries: 2, reactionMs: 1600 });
    expect(hit?.extra).toEqual([63, 65, 69]);
  });

  it('un arpegio lento que acaba formando el acorde no es un fallo', () => {
    const aligner = new WaitAligner({ windowMs: W });
    aligner.open(chords[0]!);
    aligner.push({ t: 1100, notes: [60], onset: true });
    aligner.push({ t: 1400, notes: [60, 64], onset: true });
    const hit = aligner.push({ t: 1700, notes: C, onset: true });
    expect(hit).toMatchObject({ status: 'ok', tries: 0 });
  });

  it('repetir el acorde anterior no cuenta como fallo', () => {
    const aligner = new WaitAligner({ windowMs: W });
    aligner.open(chords[0]!);
    aligner.push({ t: 1100, notes: C, onset: true });
    aligner.push({ t: 2900, notes: [], onset: false });
    aligner.open(chords[1]!);
    for (const frame of strike(3300, C, 200)) aligner.push(frame);
    const hit = aligner.push({ t: 3900, notes: AM, onset: true });
    expect(hit).toMatchObject({ status: 'ok', tries: 0 });
  });

  it('el acorde sostenido o tocado justo antes de empezar se acierta al abrirlo', () => {
    const aligner = new WaitAligner({ windowMs: W });
    aligner.open(chords[0]!);
    aligner.push({ t: 1000, notes: C, onset: true });
    aligner.push({ t: 2900, notes: [], onset: false });
    aligner.push({ t: 2920, notes: AM, onset: true });
    const [hit] = aligner.open(chords[1]!);
    expect(hit).toMatchObject({ seq: 1, status: 'ok', reactionMs: 0 });
  });

  it('dar por bueno vale como parcial y queda marcado', () => {
    const aligner = new WaitAligner({ windowMs: W });
    aligner.open(chords[0]!);
    aligner.push({ t: 1300, notes: [60, 64], onset: true });
    const forced = aligner.force(2500);
    expect(forced).toMatchObject({ status: 'partial', forced: true, reactionMs: 1500 });
    expect(forced?.played).toEqual([60, 64]);
    expect(aligner.waiting).toBeNull();
  });

  it('al pasar a otro acorde o parar sin acertar, devuelve el mejor intento', () => {
    const aligner = new WaitAligner({ windowMs: W });
    aligner.open(chords[0]!);
    aligner.push({ t: 1300, notes: [60, 64], onset: true });
    const [closed] = aligner.open(chords[1]!);
    expect(closed).toMatchObject({ seq: 0, status: 'partial', missing: [7] });
    const [empty] = aligner.flush();
    expect(empty).toMatchObject({ seq: 1, status: 'empty' });
  });
});
