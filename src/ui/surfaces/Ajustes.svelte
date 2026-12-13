<script lang="ts">
  import type { Notation } from '../../data/types';
  import { profiles } from '../../state/profiles.svelte';
  import { recording } from '../../state/recording.svelte';
  import { settings } from '../../state/settings.svelte';
  import { takes } from '../../state/takes.svelte';
  import { wizard } from '../../state/wizard.svelte';
  import BackupSettings from '../components/BackupSettings.svelte';
  import BandControls from '../components/BandControls.svelte';
  import GoalSettings from '../components/GoalSettings.svelte';
  import Icon from '../components/Icon.svelte';
  import SettingsGroup from '../components/SettingsGroup.svelte';
  import ListenSettings from '../components/ListenSettings.svelte';
  import MicSettings from '../components/MicSettings.svelte';
  import SegmentedControl from '../components/SegmentedControl.svelte';
  import ToggleRow from '../components/ToggleRow.svelte';
  import { downloadJson } from '../download';
  import type { ThemePreference } from '../theme/theme';

  let { open = $bindable(false) }: { open?: boolean } = $props();

  let dialog: HTMLDialogElement;

  const GROUPS_KEY = 'pianolab:settings-groups';
  const GROUP_IDS = [
    'apariencia',
    'partitura',
    'validacion',
    'audio',
    'microfono',
    'objetivo',
    'copia',
    'datos',
  ] as const;

  /** Qué grupos están desplegados: se recuerda en el dispositivo. Por defecto, solo el primero. */
  function readGroups(): Record<string, boolean> {
    const base = Object.fromEntries(GROUP_IDS.map((group, index) => [group, index === 0]));
    try {
      const stored = JSON.parse(globalThis.localStorage?.getItem(GROUPS_KEY) ?? 'null');
      if (stored && typeof stored === 'object') {
        for (const group of GROUP_IDS)
          if (typeof stored[group] === 'boolean') base[group] = stored[group];
      }
    } catch {
      // Sin almacenamiento o con datos rotos: se queda el valor por defecto.
    }
    return base;
  }

  let groups = $state(readGroups());

  $effect(() => {
    const snapshot = $state.snapshot(groups);
    try {
      globalThis.localStorage?.setItem(GROUPS_KEY, JSON.stringify(snapshot));
    } catch {
      // Sin almacenamiento: el estado vale mientras la hoja esté abierta.
    }
  });

  const allOpen = $derived(GROUP_IDS.every((group) => groups[group]));

  function setAll(open: boolean) {
    for (const group of GROUP_IDS) groups[group] = open;
  }

  $effect(() => {
    if (open) {
      void recording.refresh();
      void takes.refresh();
    }
  });

  $effect(() => {
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  });

  // Cerrar los ajustes a mitad de la calibración la cancela.
  $effect(() => {
    if (!open && wizard.open) wizard.cancel();
  });

  const themeOptions: { value: ThemePreference; label: string }[] = [
    { value: 'light', label: 'Claro' },
    { value: 'dark', label: 'Oscuro' },
    { value: 'system', label: 'Sistema' },
  ];

  const notationOptions: { value: Notation; label: string; hint: string }[] = [
    { value: 'americana', label: 'Americana', hint: 'C, Dm, G7' },
    { value: 'latina', label: 'Latina', hint: 'Do, Rem, Sol7' },
  ];

  const altHint = $derived(
    settings.notation === 'americana'
      ? 'Añade en pequeño la notación latina junto a cada nombre (Dm y, a su lado, Rem).'
      : 'Añade en pequeño la notación americana junto a cada nombre (Rem y, a su lado, Dm).',
  );

  async function exportSessions() {
    downloadJson(await recording.exportJson(), 'pianolab-sesiones-midi');
  }

  async function setRecordTakes(on: boolean) {
    await settings.setRecordTakes(on);
    takes.sync(on);
  }

  async function clearTakes() {
    if (confirm('¿Borrar todas las tomas de micrófono y MIDI grabadas en este dispositivo?')) {
      await takes.clear();
    }
  }

  async function clearSessions() {
    if (confirm('¿Borrar todas las sesiones MIDI grabadas en este dispositivo?')) {
      await recording.clear();
    }
  }
</script>

<dialog
  bind:this={dialog}
  aria-labelledby="ajustes-titulo"
  onclose={() => (open = false)}
  onclick={(event) => {
    if (event.target === dialog) open = false;
  }}
  class="m-0 mt-auto max-h-[85dvh] w-full max-w-none overflow-y-auto rounded-t-3xl border border-line bg-surface p-0 text-fg shadow-card md:mr-0 md:ml-auto md:h-dvh md:max-h-dvh md:w-96 md:rounded-none md:rounded-l-3xl"
>
  <div class="flex flex-col gap-6 p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
    <div class="flex items-center justify-between">
      <h2 id="ajustes-titulo" class="text-xl font-bold">Ajustes</h2>
      <button
        type="button"
        class="rounded-full p-2 text-muted hover:bg-surface-2 hover:text-fg"
        aria-label="Cerrar ajustes"
        onclick={() => (open = false)}
      >
        <Icon name="close" class="size-5" />
      </button>
    </div>

    <div class="flex items-center justify-between gap-2">
      <p class="text-xs text-muted">Los ajustes están agrupados por tema.</p>
      <button
        type="button"
        class="min-h-9 shrink-0 rounded-full border border-line px-3 text-xs font-semibold whitespace-nowrap hover:bg-surface-2"
        data-testid="settings-toggle-all"
        onclick={() => setAll(!allOpen)}
      >
        {allOpen ? 'Plegar todo' : 'Desplegar todo'}
      </button>
    </div>

    <SettingsGroup
      id="apariencia"
      title="Apariencia y notación"
      summary="Tema claro u oscuro y notación de los acordes."
      bind:open={groups.apariencia}
    >
      <SegmentedControl
        legend="Tema"
        name="tema"
        options={themeOptions}
        value={settings.theme}
        onchange={(value) => settings.setTheme(value)}
      />

      <SegmentedControl
        legend="Notación de acordes"
        name="notacion"
        options={notationOptions}
        value={settings.notation}
        onchange={(value) => settings.setNotation(value)}
      />

      <ToggleRow
        label="Mostrar también la otra notación"
        description={altHint}
        checked={settings.showAltNotation}
        onchange={(value) => settings.setShowAltNotation(value)}
      />
    </SettingsGroup>

    <SettingsGroup
      id="partitura"
      title="Partitura y teclado"
      summary="Pentagrama en lugar del carril de acordes y ayudas para leer las notas."
      bind:open={groups.partitura}
    >
      <ToggleRow
        label="Ver los acordes en pentagrama"
        description="Al tocar una progresión o una canción, los acordes se escriben en partitura: un pentagrama a una mano y dos a dos manos, con la letra entre ellos y una barra que marca lo que suena."
        checked={settings.staffView}
        onchange={(value) => settings.setStaffView(value)}
      />
      <ToggleRow
        label="Nombre de la nota en cada figura"
        description="Escribe do, mi, sol... dentro de la cabeza de cada nota del pentagrama."
        checked={settings.staffNoteNames}
        disabled={!settings.staffView}
        onchange={(value) => settings.setStaffNoteNames(value)}
      />
      <ToggleRow
        label="Pegatinas con el nombre de las teclas"
        description="Pone el nombre de la nota al pie de cada tecla blanca del piano, como una chuleta."
        checked={settings.keyStickers}
        onchange={(value) => settings.setKeyStickers(value)}
      />
    </SettingsGroup>

    <SettingsGroup
      id="validacion"
      title="Validación de acordes"
      summary="Qué tolerancia tiene la corrección de lo que tocas."
      bind:open={groups.validacion}
    >
      <section class="flex flex-col gap-4">
        <p class="text-xs text-muted">
          Cómo se corrige lo que tocas en el modo Tocar. Con todo apagado se acepta el acorde en
          cualquier octava, inversión y con notas repetidas.
        </p>
        <ToggleRow
          label="Exigir la octava exacta"
          description="Las notas deben estar en las teclas que se marcan, no en otra octava."
          checked={settings.strictOctave}
          onchange={(value) => settings.setStrictOctave(value)}
        />
        <ToggleRow
          label="Contar las notas repetidas como sobrantes"
          description="Tocar la raíz en dos octavas cuenta como una nota de más."
          checked={settings.strictDuplicates}
          onchange={(value) => settings.setStrictDuplicates(value)}
        />
        <ToggleRow
          label="Exigir la inversión pedida"
          description="La app pide una inversión y la nota más grave debe ser la de su bajo."
          checked={settings.strictInversion}
          onchange={(value) => settings.setStrictInversion(value)}
        />
      </section>
    </SettingsGroup>

    <SettingsGroup
      id="audio"
      title="Audio y Escenario"
      summary="Salida de audio, banda fantasma, metrónomo y volúmenes."
      bind:open={groups.audio}
    >
      <section aria-labelledby="ajustes-midi" class="flex flex-col gap-3">
        <h3 id="ajustes-midi" class="text-sm font-semibold">Teclado MIDI</h3>
        <ToggleRow
          label="Tengo un teclado MIDI"
          description="Conecta el teclado nada más abrir la app, en lugar de esperar a que entres en un modo que lo usa. El navegador puede pedirte permiso la primera vez."
          checked={settings.hasMidi}
          onchange={(value) => settings.setHasMidi(value)}
        />
      </section>

      <section aria-labelledby="ajustes-salida" class="flex flex-col gap-3">
        <h3 id="ajustes-salida" class="text-sm font-semibold">Salida de audio</h3>
        <ToggleRow
          label="Mantener despierta la salida de audio"
          description="Algunos auriculares y altavoces se duermen en el silencio y cortan el principio del primer acorde. La app emite un tono grave casi inaudible mientras la usas y lo apaga tras 5 minutos sin actividad. Si el primer acorde sigue cortándose, prueba el nivel Alto; si notas un zumbido, apágalo."
          checked={settings.keepAudioAwake}
          onchange={(value) => settings.setKeepAudioAwake(value)}
        />
        <SegmentedControl
          legend="Nivel del tono"
          name="nivel-tono"
          options={[
            { value: 'normal', label: 'Normal', hint: 'casi inaudible' },
            { value: 'alto', label: 'Alto', hint: 'si el normal no basta' },
          ]}
          value={settings.keepAudioAwakeLevel}
          onchange={(value) => settings.setKeepAudioAwakeLevel(value)}
        />
      </section>

      <section aria-labelledby="ajustes-escenario" class="flex flex-col gap-3">
        <div>
          <h3 id="ajustes-escenario" class="text-sm font-semibold">Escenario: banda y metrónomo</h3>
          <p class="mt-0.5 text-xs text-muted">
            Cómo suena el acompañamiento de tus canciones. Con el micrófono y sin auriculares, la
            banda se atenúa mientras esperas el acorde.
          </p>
        </div>
        <BandControls />
      </section>
    </SettingsGroup>

    <SettingsGroup
      id="microfono"
      title="Micrófono y calibración"
      summary="Perfiles, calibración y escucha por micrófono."
      bind:open={groups.microfono}
    >
      <MicSettings {profiles} {wizard} />

      <ListenSettings {profiles} />
    </SettingsGroup>

    <SettingsGroup
      id="objetivo"
      title="Objetivo y recordatorio"
      summary="Minutos de práctica al día, racha y aviso."
      bind:open={groups.objetivo}
    >
      <GoalSettings />
    </SettingsGroup>

    <SettingsGroup
      id="copia"
      title="Copia de seguridad"
      summary="Exporta e importa todos tus datos en un archivo."
      bind:open={groups.copia}
    >
      <BackupSettings />
    </SettingsGroup>

    <SettingsGroup
      id="datos"
      title="Sesiones y tomas grabadas"
      summary="Grabaciones MIDI y de micrófono guardadas en este dispositivo."
      bind:open={groups.datos}
    >
      <section aria-labelledby="ajustes-grabacion" class="flex flex-col gap-3">
        <h3 id="ajustes-grabacion" class="text-sm font-semibold">Sesiones MIDI</h3>
        <ToggleRow
          label="Grabar mis sesiones MIDI"
          description="Guarda en este dispositivo las notas que tocas con un teclado MIDI, para usarlas como datos de prueba. No se envía nada a ningún servidor."
          checked={settings.recordMidi}
          onchange={(value) => recording.setEnabled(value)}
        />
        <p class="text-xs text-muted" role="status" data-testid="recording-count">
          {recording.count === 0
            ? 'Todavía no hay sesiones guardadas.'
            : `${recording.count} ${recording.count === 1 ? 'sesión guardada' : 'sesiones guardadas'} (${recording.notes} notas).`}
        </p>
        <div class="flex flex-wrap gap-2">
          <button
            type="button"
            class="min-h-11 rounded-full border border-line bg-surface px-5 text-sm font-semibold hover:bg-surface-2 disabled:opacity-50"
            disabled={recording.count === 0}
            onclick={exportSessions}
          >
            Exportar en JSON
          </button>
          <button
            type="button"
            class="min-h-11 rounded-full border border-line bg-surface px-5 text-sm font-semibold hover:bg-surface-2 disabled:opacity-50"
            disabled={recording.count === 0}
            onclick={clearSessions}
          >
            Borrar sesiones
          </button>
        </div>
      </section>

      <section aria-labelledby="ajustes-tomas" class="flex flex-col gap-3">
        <h3 id="ajustes-tomas" class="text-sm font-semibold">Tomas de micrófono y MIDI</h3>
        <ToggleRow
          label="Grabar tomas para mejorar el detector"
          description="Con el micrófono escuchando y un piano digital conectado, guarda en este dispositivo el sonido y las notas MIDI que tocas. Sirven para comprobar el detector con tu piano. No se envía nada."
          checked={settings.recordTakes}
          onchange={setRecordTakes}
        />
        <p class="text-xs text-muted" role="status" data-testid="takes-count">
          {takes.recording
            ? 'Grabando una toma…'
            : takes.count === 0
              ? 'Todavía no hay tomas guardadas.'
              : `${takes.count} ${takes.count === 1 ? 'toma guardada' : 'tomas guardadas'} (${takes.seconds} s).`}
        </p>
        <div class="flex flex-wrap gap-2">
          <button
            type="button"
            class="min-h-11 rounded-full border border-line bg-surface px-5 text-sm font-semibold hover:bg-surface-2 disabled:opacity-50"
            disabled={takes.count === 0}
            onclick={async () => downloadJson(await takes.exportJson(), 'pianolab-tomas')}
          >
            Exportar tomas
          </button>
          <button
            type="button"
            class="min-h-11 rounded-full border border-line bg-surface px-5 text-sm font-semibold hover:bg-surface-2 disabled:opacity-50"
            disabled={takes.count === 0}
            onclick={clearTakes}
          >
            Borrar tomas
          </button>
        </div>
      </section>
    </SettingsGroup>

    <p class="text-center text-xs text-muted">PianoLab v{__APP_VERSION__}</p>
  </div>
</dialog>
