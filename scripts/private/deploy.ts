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

/** private:deploy が失敗を示す段階(出力の行 `deploy failed: <段階>` に出る) */
export const DEPLOY_STAGES = ['clean', 'build', 'db', 'backup', 'migrate', 'restart'] as const;
export type DeployStage = (typeof DEPLOY_STAGES)[number];

// 出力の行の形は、自動デプロイ(auto-deploy.ts)が解釈するため、ここだけで定義する(憲章 VII)
const DEPLOYED_PREFIX = 'deployed. backup before the update: ';
const FAILED_PREFIX = 'deploy failed: ';

export const deployedLine = (backup: string) => `${DEPLOYED_PREFIX}${backup}`;
export const failedLine = (stage: DeployStage) => `${FAILED_PREFIX}${stage}`;

export type DeployOutput = { kind: 'deployed'; backup: string } | { kind: 'failed'; stage: DeployStage } | { kind: 'unknown' };

const isDeployStage = (value: string): value is DeployStage => (DEPLOY_STAGES as readonly string[]).includes(value);

/** private:deploy の標準出力から結果の行を探す。ほかの行(docker の出力など)は無視する */
export function parseDeployOutput(stdout: string): DeployOutput {
  for (const raw of stdout.split('\n')) {
    const line = raw.trim();
    if (line.startsWith(DEPLOYED_PREFIX)) {
      const backup = line.slice(DEPLOYED_PREFIX.length);
      if (backup !== '') return { kind: 'deployed', backup };
    } else if (line.startsWith(FAILED_PREFIX)) {
      const stage = line.slice(FAILED_PREFIX.length);
      if (isDeployStage(stage)) return { kind: 'failed', stage };
    }
  }
  return { kind: 'unknown' };
}

export async function deploy(deps: DeployDeps): Promise<number> {
  const failed = (stage: DeployStage) => {
    deps.log(failedLine(stage));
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
  deps.log(deployedLine(backup));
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
