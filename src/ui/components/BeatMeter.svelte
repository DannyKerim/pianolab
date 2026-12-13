<script lang="ts" module>
  /** Una fila de golpes: cada posición es la fracción (0 a 1) de la ventana en que cae un ataque. */
  export interface MeterLane {
    id: 'chord' | 'right' | 'left';
    name: string;
    positions: number[];
  }

  /** Golpes repartidos a partes iguales: tres en un compás caen a 0, 1/3 y 2/3. */
  export function evenHits(count: number): number[] {
    return Array.from({ length: count }, (_, slot) => slot / count);
  }

  const SINGLE_LANE: MeterLane[] = [{ id: 'chord', name: 'Acorde', positions: [0] }];
</script>

<script lang="ts">
  import type { PlayPhase } from '../../state/play.svelte';

  let {
    phase,
    beatIndex,
    countInBeats,
    beatsPerBar,
    passBeats,
    repetition,
    repeats,
    bpm,
    lanes = SINGLE_LANE,
    windowName = 'acorde',
    chordSeconds = 0,
    chordSerial = 0,
    chordBeats = beatsPerBar,
    chordOffset = 0,
  }: {
    phase: PlayPhase;
    /** Pulso de la pasada contando el compás de entrada, o null si no suena. */
    beatIndex: number | null;
    countInBeats: number;
    beatsPerBar: number;
    /** Pulsos de la pasada sin la entrada. */
    passBeats: number;
    repetition: number;
    repeats: number;
    bpm: number;
    /** Filas de golpes: una mano, dos manos o los cambios de acorde del compás. */
    lanes?: MeterLane[];
    /** Qué abarca la pista, para el texto de lectores de pantalla ("acorde" en Tocar, "compás" en el Escenario). */
    windowName?: string;
    /** Duración de la ventana en curso y su número, para reiniciar la animación en cada una. */
    chordSeconds?: number;
    chordSerial?: number;
    /** Pulsos que dura la ventana y pulso del compás en que empieza: los golpes se alinean con ellos. */
    chordBeats?: number;
    chordOffset?: number;
  } = $props();

  const counting = $derived(phase === 'countin');
  const playing = $derived(phase === 'running');
  const sounding = $derived(beatIndex !== null && (counting || playing));
  const beatInBar = $derived(beatIndex === null ? -1 : beatIndex % beatsPerBar);
  const beatOfPass = $derived(beatIndex === null ? 0 : Math.max(0, beatIndex - countInBeats));
  const bar = $derived(Math.floor(beatOfPass / beatsPerBar) + 1);
  const totalBars = $derived(Math.ceil(passBeats / beatsPerBar));
  /** Al terminar el pulso la barra llega a su marca: la transición dura un pulso. */
  const progress = $derived(
    phase === 'done' ? 100 : playing ? ((beatOfPass + 1) / passBeats) * 100 : 0,
  );

  const label = $derived.by(() => {
    if (counting) return 'Cuenta previa';
    if (playing) return `Compás ${bar} de ${totalBars}`;
    if (phase === 'done') return 'Pasada terminada';
    return 'Metrónomo parado';
  });
</script>

<div class="flex flex-col gap-2" data-testid="beat-meter" data-beat={sounding ? beatInBar + 1 : 0}>
  <div class="flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
    <span class="font-semibold" data-testid="beat-label">{label}</span>
    <span class="text-xs text-muted">
      {playing && repeats > 1 ? `Vuelta ${repetition + 1} de ${repeats} · ` : ''}{bpm} BPM
    </span>
  </div>

  <!-- Círculos, marcas de pulso y golpes comparten un mismo eje: la posición de cada uno es su pulso dentro de la ventana. -->
  <div class="grid grid-cols-[6rem_1fr] gap-x-2 gap-y-1" data-testid="hit-lanes">
    <span aria-hidden="true"></span>
    <div class="px-5" aria-hidden="true">
      <ol class="relative h-9" data-testid="beat-circles">
        {#each { length: chordBeats }, index (index)}
          {@const inBar = (chordOffset + index) % beatsPerBar}
          <li
            class="absolute top-0 -translate-x-1/2"
            style:left="{(index / chordBeats) * 100}%"
            data-beat-slot={index}
          >
            <span
              class="beat flex size-9 items-center justify-center rounded-full border-2 text-sm font-bold"
              class:accent={inBar === 0}
              class:on={sounding && beatInBar === inBar}
              data-on={sounding && beatInBar === inBar}
            >
              {inBar + 1}
            </span>
          </li>
        {/each}
      </ol>
    </div>

    {#each lanes as lane (lane.id)}
      <span
        class="self-center text-xs font-semibold {lane.id === 'right'
          ? 'text-hand-right'
          : lane.id === 'left'
            ? 'text-hand-left'
            : 'text-accent'}"><span aria-hidden="true">● </span>{lane.name}</span
      >
      <div class="px-5">
        <span class="sr-only"
          >{lane.positions.length}
          {lane.positions.length === 1 ? 'golpe' : 'golpes'} por {windowName}</span
        >
        <div class="lane relative h-7" aria-hidden="true" data-lane={lane.id}>
          {#each { length: chordBeats }, index (index)}
            <span class="tick" style:left="{(index / chordBeats) * 100}%" data-tick={index}></span>
          {/each}
          {#key chordSerial}
            {#each lane.positions as position, slot (slot)}
              <span
                class="hit"
                data-slot={slot}
                style:left="{position * 100}%"
                style:animation-delay="{playing ? position * chordSeconds : 0}s"
                class:armed={playing}
              ></span>
            {/each}
            {#if playing}
              <span class="head" style:animation-duration="{chordSeconds}s"></span>
            {/if}
          {/key}
        </div>
      </div>
    {/each}
  </div>

  <div
    class="h-2 overflow-hidden rounded-full bg-surface-2"
    role="progressbar"
    aria-label="Avance de la pasada"
    aria-valuemin="0"
    aria-valuemax="100"
    aria-valuenow={Math.round(progress)}
  >
    <div
      class="bar h-full rounded-full bg-accent"
      style:width="{progress}%"
      style:transition-duration={playing ? `${60 / bpm}s` : '0s'}
    ></div>
  </div>
</div>

<style>
  .beat {
    border-color: var(--pl-line);
    color: var(--pl-muted);
    background: var(--pl-surface);
    transition:
      background-color 80ms linear,
      transform 80ms linear;
  }

  .beat.accent {
    border-color: var(--pl-muted);
  }

  .beat.on {
    background: var(--pl-accent);
    border-color: var(--pl-accent);
    color: var(--pl-on-accent);
    transform: scale(1.18);
  }

  /* El primer tiempo del compás, cuando suena, lleva otro color y es más grande. */
  .beat.accent.on {
    background: var(--pl-int-root);
    border-color: var(--pl-int-root);
    color: var(--pl-key-black);
    transform: scale(1.32);
  }

  .lane {
    border-bottom: 2px solid var(--pl-line);
  }

  /* Marca de cada pulso del acorde: la posición exacta de los círculos de arriba. */
  .tick {
    position: absolute;
    top: 0;
    bottom: 0;
    width: 0;
    border-left: 1px dashed var(--pl-muted);
    opacity: 0.55;
  }

  .hit {
    position: absolute;
    top: 50%;
    width: 1.1rem;
    height: 1.1rem;
    margin-left: -0.55rem;
    margin-top: -0.55rem;
    border: 2px solid var(--hand);
    border-radius: 999px;
    background: var(--pl-surface);
  }

  /* Cada golpe se enciende cuando le toca y se queda marcado hasta el siguiente acorde. */
  .lane[data-lane='right'] {
    --hand: var(--pl-hand-right);
  }

  .lane[data-lane='left'] {
    --hand: var(--pl-hand-left);
  }

  .lane[data-lane='chord'] {
    --hand: var(--pl-accent);
  }

  .hit.armed {
    animation: hit-on 120ms ease-out forwards;
  }

  .head {
    position: absolute;
    top: 0;
    bottom: 0;
    left: 0;
    width: 2px;
    background: var(--pl-accent);
    animation: sweep linear forwards;
  }

  @keyframes hit-on {
    to {
      background: var(--hand);
      transform: scale(1.3);
    }
  }

  @keyframes sweep {
    to {
      left: 100%;
    }
  }

  .bar {
    transition-property: width;
    transition-timing-function: linear;
  }

  @media (prefers-reduced-motion: reduce) {
    .beat {
      transition: none;
    }

    .beat.on,
    .beat.accent.on {
      transform: none;
      outline: 3px solid var(--pl-fg);
      outline-offset: 2px;
    }

    .bar {
      transition: none;
    }

    .head {
      display: none;
    }

    .hit.armed {
      animation-duration: 1ms;
      transform: none;
    }
  }
</style>
