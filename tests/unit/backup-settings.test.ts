import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createBackupRepo } from '../../src/data/backup-repo';
import { PianoLabDB } from '../../src/data/db';
import { BackupState } from '../../src/state/backup.svelte';
import BackupSettings from '../../src/ui/components/BackupSettings.svelte';

let counter = 0;
let db: PianoLabDB;
let state: BackupState;

beforeEach(() => {
  db = new PianoLabDB(`pianolab-backup-ui-${counter++}`);
  state = new BackupState(createBackupRepo(db), '1.0.0');
});

function file(text: string, name = 'copia.json') {
  return new File([text], name, { type: 'application/json' });
}

async function pick(text: string) {
  render(BackupSettings, { backup: state, reload: vi.fn() });
  const input = screen.getByTestId('backup-file') as HTMLInputElement;
  await fireEvent.change(input, { target: { files: [file(text)] } });
}

describe('BackupSettings', () => {
  it('rechaza un archivo dañado con un aviso y sin tocar los datos', async () => {
    await db.songs.put({
      id: 'x',
      title: 'x',
      artist: '',
      key: '',
      source: '',
      derivedFrom: null,
      semitones: 0,
      createdAt: 1,
      updatedAt: 1,
    });
    await pick('{"format":"pianolab-backup","versi');
    expect(await screen.findByTestId('backup-error')).toHaveTextContent(/dañado/);
    expect(screen.queryByTestId('backup-pending')).toBeNull();
    expect(await db.songs.count()).toBe(1);
  });

  it('muestra el contenido de la copia y la importa fusionando', async () => {
    await db.practiceDays.put({ day: '2026-11-08', ms: 60_000, sessions: 1 });
    const text = await createBackupRepo(db).export({
      appVersion: '1.0.0',
      includeRecordings: true,
    });
    await db.practiceDays.clear();

    await pick(text);
    expect(await screen.findByTestId('backup-pending')).toHaveTextContent('1 días de práctica');
    await fireEvent.click(screen.getByTestId('backup-apply'));

    expect(await screen.findByTestId('backup-report')).toHaveTextContent('Copia fusionada');
    await waitFor(async () => expect(await db.practiceDays.count()).toBe(1));
  });

  it('pide confirmación antes de reemplazar', async () => {
    const text = await createBackupRepo(db).export({
      appVersion: '1.0.0',
      includeRecordings: true,
    });
    await db.practiceDays.put({ day: '2026-11-09', ms: 1, sessions: 1 });
    await pick(text);
    await fireEvent.click(await screen.findByRole('radio', { name: /Reemplazar/ }));
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(false);
    await fireEvent.click(screen.getByTestId('backup-apply'));
    expect(confirmSpy).toHaveBeenCalled();
    expect(await db.practiceDays.count()).toBe(1);
    confirmSpy.mockReturnValue(true);
    await fireEvent.click(screen.getByTestId('backup-apply'));
    await waitFor(async () => expect(await db.practiceDays.count()).toBe(0));
  });
});
