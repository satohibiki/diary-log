import { describe, expect, it, vi } from 'vitest';
import { BackupError, pipelineStage, runBackup, type BackupDeps } from '../private/backup.ts';

const NOW = new Date('2026-11-29T03:00:00Z'); // 2026-11-29 12:00 Asia/Tokyo
const TODAY = 'diary-2026-11-29T120000+0900.dump.age';
const SECRET = 'SECRET-VALUE';

function fakeDeps(overrides: Partial<BackupDeps> = {}): BackupDeps & { logs: string[]; notices: string[] } {
  const logs: string[] = [];
  const notices: string[] = [];
  return {
    listObjects: vi.fn(() => Promise.resolve<string[]>([])),
    pipeline: vi.fn(() => Promise.resolve()),
    removeObject: vi.fn(() => Promise.resolve()),
    log: (line) => logs.push(line),
    notify: (message) => notices.push(message),
    logs,
    notices,
    ...overrides,
  };
}

describe('runBackup', () => {
  it('creates a backup named after the current time when none exists for today', async () => {
    const deps = fakeDeps({ listObjects: () => Promise.resolve(['diary-2026-11-28T230000+0900.dump.age']) });
    await expect(runBackup(deps, { force: false, now: NOW })).resolves.toEqual({ status: 'created', name: TODAY });
    expect(deps.pipeline).toHaveBeenCalledWith(TODAY);
    expect(deps.logs).toContain(`backup created: ${TODAY}`);
  });

  it('does nothing when a backup for today already exists', async () => {
    const existing = 'diary-2026-11-29T010000+0900.dump.age';
    const deps = fakeDeps({ listObjects: () => Promise.resolve([existing]) });
    await expect(runBackup(deps, { force: false, now: NOW })).resolves.toEqual({ status: 'exists', name: existing });
    expect(deps.pipeline).not.toHaveBeenCalled();
  });

  it('creates another backup for today when forced (before an update)', async () => {
    const deps = fakeDeps({ listObjects: () => Promise.resolve(['diary-2026-11-29T010000+0900.dump.age']) });
    await expect(runBackup(deps, { force: true, now: NOW })).resolves.toEqual({ status: 'created', name: TODAY });
    expect(deps.pipeline).toHaveBeenCalledWith(TODAY);
  });

  it('ignores objects whose names do not follow the rule, with a warning', async () => {
    const deps = fakeDeps({ listObjects: () => Promise.resolve(['notes-2026-11-29.txt']) });
    await expect(runBackup(deps, { force: false, now: NOW })).resolves.toEqual({ status: 'created', name: TODAY });
    expect(deps.logs).toContain('warning: unexpected object notes-2026-11-29.txt');
  });

  it('fails at the list stage when the objects cannot be listed', async () => {
    const deps = fakeDeps({ listObjects: () => Promise.reject(new Error(`rclone: ${SECRET}`)) });
    await expect(runBackup(deps, { force: false, now: NOW })).rejects.toEqual(new BackupError('list'));
    expect(deps.pipeline).not.toHaveBeenCalled();
    expect(deps.logs).toContain('backup failed: list');
    expect(deps.notices).toHaveLength(1);
  });

  it.each(['dump', 'encrypt', 'upload'] as const)(
    'removes the partial object, logs and notifies when the %s stage fails',
    async (stage) => {
      const deps = fakeDeps({ pipeline: () => Promise.reject(new BackupError(stage)) });
      await expect(runBackup(deps, { force: false, now: NOW })).rejects.toEqual(new BackupError(stage));
      expect(deps.removeObject).toHaveBeenCalledTimes(1);
      expect(deps.removeObject).toHaveBeenCalledWith(TODAY);
      expect(deps.logs).toContain(`backup failed: ${stage}`);
      expect(deps.notices).toEqual([`バックアップに失敗しました(${stage})`]);
    },
  );

  it('keeps the original failure when removing the partial object also fails', async () => {
    const deps = fakeDeps({
      pipeline: () => Promise.reject(new BackupError('upload')),
      removeObject: () => Promise.reject(new Error('gone')),
    });
    await expect(runBackup(deps, { force: false, now: NOW })).rejects.toEqual(new BackupError('upload'));
    expect(deps.logs).toContain(`warning: could not remove partial object ${TODAY}`);
    expect(deps.logs).toContain('backup failed: upload');
  });

  it('treats an unexpected error in the pipeline as a failure, not a success', async () => {
    const deps = fakeDeps({ pipeline: () => Promise.reject(new Error(`spawn failed ${SECRET}`)) });
    await expect(runBackup(deps, { force: false, now: NOW })).rejects.toThrow(`spawn failed ${SECRET}`);
    expect(deps.logs).toContain('backup failed: unexpected');
    expect(deps.notices).toHaveLength(1);
  });

  it('never writes the details of an error to the log or the notification', async () => {
    const deps = fakeDeps({ listObjects: () => Promise.reject(new Error(SECRET)) });
    await expect(runBackup(deps, { force: false, now: NOW })).rejects.toBeInstanceOf(BackupError);
    expect([...deps.logs, ...deps.notices].join('\n')).not.toContain(SECRET);
  });
});

describe('pipelineStage', () => {
  it('returns undefined when every process succeeded', () => {
    expect(
      pipelineStage([
        { name: 'pg_dump', code: 0 },
        { name: 'age', code: 0 },
        { name: 'rclone', code: 0 },
      ]),
    ).toBeUndefined();
  });

  it('reports the first failing process, even when the last one succeeded', () => {
    expect(
      pipelineStage([
        { name: 'pg_dump', code: 1 },
        { name: 'age', code: 0 },
        { name: 'rclone', code: 0 },
      ]),
    ).toBe('dump');
    expect(
      pipelineStage([
        { name: 'pg_dump', code: 0 },
        { name: 'age', code: 2 },
        { name: 'rclone', code: 1 },
      ]),
    ).toBe('encrypt');
    expect(
      pipelineStage([
        { name: 'pg_dump', code: 0 },
        { name: 'age', code: 0 },
        { name: 'rclone', code: 1 },
      ]),
    ).toBe('upload');
  });

  it('treats a process killed by a signal (no exit code) as a failure', () => {
    expect(
      pipelineStage([
        { name: 'pg_dump', code: null },
        { name: 'age', code: 0 },
        { name: 'rclone', code: 0 },
      ]),
    ).toBe('dump');
  });
});
