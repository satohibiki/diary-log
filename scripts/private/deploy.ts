// 新しい版に更新する: npm run private:deploy(contracts/operator-commands.md、research.md §12)。
// 初回のセットアップでも使う(マイグレーションを app の起動の前に適用するため)。
// どの段階で失敗しても以降を実行せず、マイグレーションに失敗した場合は古い版の app を動かし続ける
import { checkEnvFile, composeArgs } from './env.ts';
import { backupDeps, runBackup } from './backup.ts';
import { defaultEnvFile, output, run, stat } from './process.ts';

export type DeployDeps = {
  isClean: () => Promise<boolean>;
  build: () => Promise<boolean>;
  /** バックアップの pg_dump とマイグレーションのため、DB を起動して healthy を待つ */
  startDb: () => Promise<boolean>;
  /** 更新の前のバックアップを作り、その名前を返す */
  backup: (options: { force: true }) => Promise<string>;
  migrate: () => Promise<boolean>;
  restartApp: () => Promise<boolean>;
  log: (line: string) => void;
};

export async function deploy(deps: DeployDeps): Promise<number> {
  const failed = (stage: string) => {
    deps.log(`deploy failed: ${stage}`);
    return 1;
  };
  if (!(await deps.isClean())) return failed('clean');
  if (!(await deps.build())) return failed('build');
  if (!(await deps.startDb())) return failed('db');
  let backup: string;
  try {
    backup = await deps.backup({ force: true });
  } catch {
    // 失敗の段階はバックアップの処理がログと通知に書く
    return failed('backup');
  }
  if (!(await deps.migrate())) return failed('migrate');
  if (!(await deps.restartApp())) return failed('restart');
  deps.log(`deployed. backup before the update: ${backup}`);
  return 0;
}

if (import.meta.main) {
  const envFile = defaultEnvFile();
  checkEnvFile(envFile, stat);
  const compose = composeArgs('diary-prod', envFile);
  const env = { DIARY_ENV_FILE: envFile };
  const docker = async (...args: string[]) => (await run('docker', [...compose, ...args], env)) === 0;
  process.exitCode = await deploy({
    isClean: async () => {
      const status = await output('git', ['status', '--porcelain']);
      return status.code === 0 && status.stdout.trim() === '';
    },
    build: () => docker('build', 'app'),
    startDb: () => docker('up', '-d', '--wait', 'db'),
    backup: async (options) => (await runBackup(backupDeps(envFile), { ...options, now: new Date() })).name,
    migrate: () => docker('--profile', 'tools', 'run', '--rm', 'migrate'),
    restartApp: () => docker('up', '-d', 'db', 'app'),
    log: (line) => process.stdout.write(`${line}\n`),
  });
}
