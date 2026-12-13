<script lang="ts">
  import { groupHistory, type HistoryGroup } from '../../core/practice';
  import type { PracticeRepo, PracticeSessionRecord } from '../../data/practice-repo';
  import { practiceSessions } from '../../state/practice';

  let {
    songId,
    title,
    repo = practiceSessions,
    onclear,
  }: {
    songId: string;
    title: string;
    repo?: PracticeRepo;
    onclear?: () => void;
  } = $props();

  const id = $props.id();
  /** Cuántas sesiones recientes se listan en la tabla. */
  const LISTED = 8;

  let sessions = $state.raw<PracticeSessionRecord[] | null>(null);

  // Solo se leen las sesiones (sus métricas ya vienen calculadas), nunca los intentos.
  $effect(() => {
    const target = songId;
    sessions = null;
    void repo.bySong(target).then((list) => {
      if (target === songId) sessions = list;
    });
  });

  const groups = $derived(sessions ? groupHistory(sessions) : []);

  const W = 240;
  const H = 72;
  const PAD = 8;

  function pointsOf(group: HistoryGroup) {
    const n = group.points.length;
    return group.points.map((p, i) => ({
      x: n === 1 ? W / 2 : PAD + (i * (W - 2 * PAD)) / (n - 1),
      y: PAD + ((100 - p.score) * (H - 2 * PAD)) / 100,
      score: p.score,
    }));
  }

  function path(group: HistoryGroup): string {
    return pointsOf(group)
      .map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
      .join(' ');
  }

  function trend(group: HistoryGroup): string {
    if (group.delta === null) return 'primera sesión';
    if (group.delta === 0) return '= igual que la anterior';
    return group.delta > 0
      ? `▲ ${group.delta} más que la anterior`
      : `▼ ${-group.delta} menos que la anterior`;
  }

  function dateText(time: number): string {
    return new Date(time).toLocaleDateString('es', { day: 'numeric', month: 'short' });
  }

  function minutes(ms: number): string {
    const total = Math.round(ms / 1000);
    return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
  }

  /** Puntualidad: la media de la desviación en el fluido y el tiempo hasta acertar en el estricto. */
  function timing(session: PracticeSessionRecord): string {
    const m = session.metrics;
    if (!m) return '–';
    if (session.mode.advance === 'wait') {
      return m.meanReactionMs === null ? '–' : `${(m.meanReactionMs / 1000).toFixed(1)} s`;
    }
    if (m.meanDeviationMs === null) return '–';
    const ms = Math.round(m.meanDeviationMs);
    return `${ms > 0 ? '+' : ms < 0 ? '−' : ''}${Math.abs(ms)} ms`;
  }

  const recent = $derived(
    sessions ? sessions.filter((s) => s.score !== null && s.metrics !== null).slice(0, LISTED) : [],
  );

  async function clear() {
    if (
      !confirm(`¿Borrar el historial de «${title}»? Se pierden sus sesiones. No se puede deshacer.`)
    )
      return;
    await repo.clearSong(songId);
    sessions = [];
    onclear?.();
  }
</script>

<div
  class="flex flex-col gap-3 rounded-xl border border-line bg-surface-2 p-3"
  data-testid="song-history"
>
  {#if sessions === null}
    <p class="text-sm text-muted" role="status">Cargando el historial…</p>
  {:else if groups.length === 0}
    <p class="text-sm text-muted" data-testid="song-history-empty">
      Todavía no hay sesiones terminadas con esta canción. Toca una vez en el Escenario y aquí verás
      cómo evoluciona la puntuación.
    </p>
  {:else}
    {#each groups as group (group.advance)}
      <section
        aria-labelledby="{id}-{group.advance}"
        class="flex flex-col gap-2"
        data-testid="history-{group.advance}"
      >
        <h4 id="{id}-{group.advance}" class="text-sm font-semibold">
          {group.label}
          <span class="font-normal text-muted">
            · {group.points.length}
            {group.points.length === 1 ? 'sesión' : 'sesiones'} · mejor {group.best} · media {group.average}
          </span>
        </h4>
        <p class="text-xs">
          Última: <strong>{group.last}</strong> puntos ({trend(group)}).
        </p>
        <svg
          viewBox="0 0 {W} {H}"
          class="h-20 w-full max-w-md text-accent"
          role="img"
          aria-label="Puntuaciones del modo {group.label.toLowerCase()}, de la más antigua a la más reciente: {group.points
            .map((p) => p.score)
            .join(', ')}"
        >
          <line x1={PAD} x2={W - PAD} y1={H - PAD} y2={H - PAD} stroke="var(--pl-line)" />
          <line
            x1={PAD}
            x2={W - PAD}
            y1={PAD + (H - 2 * PAD) / 2}
            y2={PAD + (H - 2 * PAD) / 2}
            stroke="var(--pl-line)"
            stroke-dasharray="3 3"
          />
          {#if group.points.length > 1}
            <path d={path(group)} fill="none" stroke="currentColor" stroke-width="2" />
          {/if}
          {#each pointsOf(group) as point, i (i)}
            {#if group.advance === 'wait'}
              <rect x={point.x - 3.5} y={point.y - 3.5} width="7" height="7" fill="currentColor" />
            {:else}
              <circle cx={point.x} cy={point.y} r="4" fill="currentColor" />
            {/if}
          {/each}
        </svg>
      </section>
    {/each}

    <div class="overflow-x-auto">
      <table class="w-full min-w-[28rem] text-left text-xs" data-testid="history-table">
        <caption class="sr-only">Últimas sesiones de {title}</caption>
        <thead class="text-muted">
          <tr>
            <th scope="col" class="py-1 pr-2 font-semibold">Fecha</th>
            <th scope="col" class="py-1 pr-2 font-semibold">Modo</th>
            <th scope="col" class="py-1 pr-2 font-semibold">Puntos</th>
            <th scope="col" class="py-1 pr-2 font-semibold">Precisión</th>
            <th scope="col" class="py-1 pr-2 font-semibold">Tiempo</th>
            <th scope="col" class="py-1 pr-2 font-semibold">Tempo</th>
            <th scope="col" class="py-1 font-semibold">Duración</th>
          </tr>
        </thead>
        <tbody>
          {#each recent as session (session.id)}
            <tr class="border-t border-line">
              <td class="py-1 pr-2">{dateText(session.startedAt)}</td>
              <td class="py-1 pr-2">{session.mode.advance === 'wait' ? 'Estricto' : 'Fluido'}</td>
              <td class="py-1 pr-2 font-semibold">{session.score}</td>
              <td class="py-1 pr-2">{Math.round((session.metrics?.accuracy ?? 0) * 100)} %</td>
              <td class="py-1 pr-2">{timing(session)}</td>
              <td class="py-1 pr-2">{Math.round(session.tempo)} bpm</td>
              <td class="py-1">{minutes(session.durationMs)}</td>
            </tr>
          {/each}
        </tbody>
      </table>
    </div>

    <button
      type="button"
      class="min-h-11 self-start rounded-full border border-line bg-surface px-4 text-sm font-semibold hover:bg-surface-2"
      data-testid="history-clear"
      onclick={clear}
    >
      Borrar el historial de esta canción
    </button>
  {/if}
</div>
