// 本番の設定のファイル(リポジトリの外)の場所と権限を確かめ、Compose の共通の引数を組み立てる(research.md §5)
import { join } from 'node:path';
import { parseEnv } from 'node:util';

export type Project = 'diary-prod' | 'diary-restore';

export class EnvFileError extends Error {
  override name = 'EnvFileError';
}

export function envFilePath(env: Record<string, string | undefined>, home: string): string {
  return env.DIARY_ENV_FILE ?? join(home, '.config', 'diary-log', 'production.env');
}

/** 値は読まず、存在と権限だけを確かめる。所有者だけが読み書きできる 600 以外は受け付けない */
export function checkEnvFile(path: string, statFn: (path: string) => { mode: number }): void {
  let mode: number;
  try {
    mode = statFn(path).mode;
  } catch (error) {
    if ((error as { code?: unknown }).code === 'ENOENT') throw new EnvFileError(`本番の設定のファイルがありません: ${path}`);
    throw error;
  }
  if ((mode & 0o777) !== 0o600) throw new EnvFileError(`本番の設定のファイルの権限を 600 にしてください: ${path}`);
}

export function readEnvFile(path: string, readFn: (path: string) => string): Record<string, string | undefined> {
  return parseEnv(readFn(path));
}

export function composeArgs(project: Project, envFile: string): string[] {
  return ['compose', '-p', project, '--env-file', envFile, '-f', 'deploy/private/compose.yaml'];
}
