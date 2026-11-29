// その日のバックアップがなければ作る: npm run private:backup [-- --force](contracts/operator-commands.md、research.md §8〜§10)
// pg_dump の出力を age の公開鍵で暗号化し、rclone で Cloudflare R2 に置く。暗号化の前のダンプはディスクに書かない。
// 古いバックアップの削除は R2 のライフサイクル(28日)が行う
import { appendFileSync, mkdirSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { backupDate, backupName, tokyoDate } from './backup-name.ts';
import { checkEnvFile, composeArgs, readEnvFile } from './env.ts';
import { defaultEnvFile, output, pipe, run, stat } from './process.ts';

export type BackupStage = 'list' | 'dump' | 'encrypt' | 'upload';

export class BackupError extends Error {
  override name = 'BackupError';
  readonly stage: BackupStage;
  constructor(stage: BackupStage) {
    super(`backup failed: ${stage}`);
    this.stage = stage;
  }
}

export type BackupDeps = {
  listObjects: () => Promise<string[]>;
  /** 名前を付けてアップロードするまでを行う。失敗した段階を BackupError で示す */
  pipeline: (name: string) => Promise<void>;
  removeObject: (name: string) => Promise<void>;
  log: (line: string) => void;
  notify: (message: string) => void;
};

export type BackupResult = { status: 'created' | 'exists'; name: string };

const STAGE_OF: Record<string, BackupStage> = { pg_dump: 'dump', age: 'encrypt', rclone: 'upload' };

/** つないだコマンドの終了コードから、最初に失敗した段階を返す。すべて成功なら undefined */
export function pipelineStage(results: { name: string; code: number | null }[]): BackupStage | undefined {
  const failed = results.find((r) => r.code !== 0);
  if (!failed) return undefined;
  const stage = STAGE_OF[failed.name];
  if (!stage) throw new Error(`未知のコマンドです: ${failed.name}`);
  return stage;
}

function fail(deps: BackupDeps, stage: BackupStage | 'unexpected'): void {
  // エラーの詳細(コマンドの出力など)はログと通知に書かない。各コマンドの標準エラーは launchd のログに残る
  deps.log(`backup failed: ${stage}`);
  deps.notify(`バックアップに失敗しました(${stage})`);
}

export async function runBackup(deps: BackupDeps, options: { force: boolean; now: Date }): Promise<BackupResult> {
  let objects: string[];
  try {
    objects = await deps.listObjects();
  } catch {
    fail(deps, 'list');
    throw new BackupError('list');
  }

  if (!options.force) {
    const today = tokyoDate(options.now);
    for (const object of objects) {
      const date = backupDate(object);
      if (date === undefined) deps.log(`warning: unexpected object ${object}`);
      else if (date === today) {
        deps.log(`backup exists: ${object}`);
        return { status: 'exists', name: object };
      }
    }
  }

  const name = backupName(options.now);
  try {
    await deps.pipeline(name);
  } catch (error) {
    try {
      await deps.removeObject(name);
    } catch {
      deps.log(`warning: could not remove partial object ${name}`);
    }
    fail(deps, error instanceof BackupError ? error.stage : 'unexpected');
    throw error;
  }
  deps.log(`backup created: ${name}`);
  return { status: 'created', name };
}

function required(values: Record<string, string | undefined>, key: string): string {
  const value = values[key];
  if (!value) throw new Error(`本番の設定のファイルに ${key} がありません`);
  return value;
}

/** 本番の設定から、実際のコマンドをつないだ BackupDeps を作る(private:deploy からも使う) */
export function backupDeps(envFile: string): BackupDeps {
  checkEnvFile(envFile, stat);
  const values = readEnvFile(envFile, (path) => readFileSync(path, 'utf8'));
  const remote = required(values, 'BACKUP_REMOTE');
  const recipient = required(values, 'BACKUP_AGE_RECIPIENT');
  const logDir = join(homedir(), 'Library', 'Logs', 'diary-log');
  mkdirSync(logDir, { recursive: true });

  return {
    listObjects: async () => {
      const result = await output('rclone', ['lsf', '--files-only', remote]);
      if (result.code !== 0) throw new Error('rclone lsf failed');
      return result.stdout.split('\n').filter((line) => line !== '');
    },
    pipeline: async (name) => {
      const codes = await pipe([
        {
          command: 'docker',
          args: [...composeArgs('diary-prod', envFile), 'exec', '-T', 'db', 'pg_dump', '-Fc', '-U', 'diary', 'diary'],
          env: { DIARY_ENV_FILE: envFile },
        },
        { command: 'age', args: ['-r', recipient] },
        { command: 'rclone', args: ['rcat', `${remote}/${name}`] },
      ]);
      const stage = pipelineStage(
        ['pg_dump', 'age', 'rclone'].map((n, i) => ({ name: n, code: codes[i] ?? null })),
      );
      if (stage) throw new BackupError(stage);
    },
    removeObject: async (name) => {
      // 不完全なオブジェクトがない場合(アップロードの前の失敗)も、削除の試みとしては成功とする
      const code = await run('rclone', ['deletefile', `${remote}/${name}`]);
      if (code !== 0) {
        const list = await output('rclone', ['lsf', '--files-only', remote]);
        if (list.code !== 0 || list.stdout.split('\n').includes(name)) throw new Error('rclone deletefile failed');
      }
    },
    log: (line) => {
      appendFileSync(join(logDir, 'backup.log'), `${new Date().toISOString()} ${line}\n`);
      // launchd から実行した場合、標準出力は同じログに流れるため、端末から実行したときだけ表示する
      if (process.stdout.isTTY) process.stdout.write(`${line}\n`);
    },
    notify: (message) => {
      void run('osascript', ['-e', `display notification "${message}" with title "diary-log"`]).then((code) => {
        if (code !== 0) process.stderr.write('macOS の通知を出せませんでした\n');
      });
    },
  };
}

if (import.meta.main) {
  const force = process.argv.includes('--force');
  try {
    await runBackup(backupDeps(defaultEnvFile()), { force, now: new Date() });
  } catch (error) {
    if (!(error instanceof BackupError)) {
      // 設定のファイルの不備など、BackupDeps を作る前の失敗も、運営者が気付けるよう通知する
      process.stderr.write(`backup failed: config ${error instanceof Error ? error.message : String(error)}\n`);
      await run('osascript', ['-e', 'display notification "バックアップに失敗しました(config)" with title "diary-log"']);
    }
    process.exitCode = 1;
  }
}
