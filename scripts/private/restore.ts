// バックアップを別の Compose のプロジェクト diary-restore に復元し、全件を復号できるかを確かめる
// (contracts/operator-commands.md の private:restore、quickstart.md の V-7)。本番の diary-prod には触れない。
//   pbpaste | npm run private:restore -- <バックアップの名前>   age の秘密鍵を標準入力から受け取る
//   npm run private:restore -- --clean                         diary-restore のコンテナとボリュームを削除する
import { readFileSync } from 'node:fs';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { backupDate } from './backup-name.ts';
import { checkEnvFile, composeArgs, readEnvFile } from './env.ts';
import { defaultEnvFile, docker as runDocker, pipe, stat } from './process.ts';

export type RestoreStage = 'start' | 'download' | 'decrypt' | 'restore' | 'verify';

export type RestoreDeps = {
  envFile: string;
  readIdentity: () => Promise<string>;
  writeIdentity: (identity: string) => Promise<{ path: string; remove: () => Promise<void> }>;
  docker: (args: string[], env: Record<string, string>) => Promise<number>;
  /** ダウンロード、復号、pg_restore をつないで実行し、失敗した段階を返す(成功なら undefined) */
  restorePipeline: (name: string, identityPath: string) => Promise<RestoreStage | undefined>;
  error: (message: string) => void;
};

/** age の秘密鍵を、所有者だけが読める一時のファイルに書く。remove で一時のディレクトリごと削除する */
export async function writeIdentityFile(identity: string): Promise<{ path: string; remove: () => Promise<void> }> {
  const dir = await mkdtemp(join(tmpdir(), 'diary-restore-'));
  const path = join(dir, 'identity');
  await writeFile(path, `${identity}\n`, { mode: 0o600 });
  return { path, remove: () => rm(dir, { recursive: true, force: true }) };
}

export async function restore(deps: RestoreDeps, name: string): Promise<number> {
  // 外部から入る値のため、規則に合う名前だけを受け付ける(憲章 I)
  if (backupDate(name) === undefined) {
    deps.error(`バックアップの名前ではありません: ${name}`);
    return 1;
  }
  const compose = composeArgs('diary-restore', deps.envFile);
  const env = { DIARY_ENV_FILE: deps.envFile };
  const failWith = (stage: RestoreStage) => {
    deps.error(`restore failed: ${stage}`);
    return 1;
  };

  const identity = await deps.writeIdentity(await deps.readIdentity());
  try {
    if ((await deps.docker([...compose, 'up', '-d', '--wait', 'db'], env)) !== 0) return failWith('start');
    const stage = await deps.restorePipeline(name, identity.path);
    if (stage) return failWith(stage);
    const verify = ['run', '--rm', '--no-deps', 'app', 'node', 'apps/server/src/platform/db/verify-restore.ts'];
    if ((await deps.docker([...compose, ...verify], env)) !== 0) return failWith('verify');
    return 0;
  } finally {
    await identity.remove();
  }
}

export async function clean(deps: Pick<RestoreDeps, 'envFile' | 'docker'>): Promise<number> {
  const code = await deps.docker([...composeArgs('diary-restore', deps.envFile), 'down', '-v'], {
    DIARY_ENV_FILE: deps.envFile,
  });
  return code === 0 ? 0 : 1;
}

/**
 * 秘密鍵を標準入力から読む。画面やシェルの履歴に残さないよう、端末への直接の入力は受け付けず、
 * パスワードマネージャーからコピーして `pbpaste | npm run private:restore -- <名前>` で渡す
 */
async function readIdentityFromStdin(): Promise<string> {
  if (process.stdin.isTTY) {
    throw new Error('秘密鍵は pbpaste | npm run private:restore -- <バックアップの名前> の形で渡してください');
  }
  let input = '';
  for await (const chunk of process.stdin) input += String(chunk);
  const identity = input.trim();
  if (!/^AGE-SECRET-KEY-1[0-9A-Z]+$/.test(identity)) throw new Error('age の秘密鍵ではありません');
  return identity;
}

if (import.meta.main) {
  const envFile = defaultEnvFile();
  checkEnvFile(envFile, stat);
  const remote = readEnvFile(envFile, (path) => readFileSync(path, 'utf8')).BACKUP_REMOTE;
  if (!remote) throw new Error('本番の設定のファイルに BACKUP_REMOTE がありません');
  const deps: RestoreDeps = {
    envFile,
    readIdentity: readIdentityFromStdin,
    writeIdentity: writeIdentityFile,
    docker: runDocker,
    restorePipeline: async (name, identityPath) => {
      const codes = await pipe([
        { command: 'rclone', args: ['cat', `${remote}/${name}`] },
        { command: 'age', args: ['-d', '-i', identityPath] },
        {
          command: 'docker',
          args: [
            ...composeArgs('diary-restore', envFile),
            'exec', '-T', 'db', 'pg_restore', '-U', 'diary', '-d', 'diary', '--no-owner', '--exit-on-error',
          ],
          env: { DIARY_ENV_FILE: envFile },
        },
      ]);
      const stages: RestoreStage[] = ['download', 'decrypt', 'restore'];
      const index = codes.findIndex((code) => code !== 0);
      return index === -1 ? undefined : stages[index];
    },
    error: (message) => process.stderr.write(`${message}\n`),
  };
  const arg = process.argv[2];
  if (arg === '--clean') process.exitCode = await clean(deps);
  else if (arg) process.exitCode = await restore(deps, arg);
  else {
    process.stderr.write('使い方: npm run private:restore -- <バックアップの名前> | --clean\n');
    process.exitCode = 1;
  }
}
