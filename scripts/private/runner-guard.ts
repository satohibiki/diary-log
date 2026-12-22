// 本番の Mac の runner の job started のフックで、ジョブの手順の前にジョブを確かめるガード(007、FR-017)。
//
// - 運営者がこのファイルを `/usr/local/libexec/diary-log-runner/runner-guard.ts` にコピーして使う(root の所有)。
//   リポジトリのほかのファイルを参照しないよう、`node:` のモジュールだけを import する。
//   SHA の形などを `github-ci.ts` と重複して持つのは、そのためで意図したもの(plan.md の Constitution Check の VII)。
// - 条件の設定は `/usr/local/etc/diary-log-runner/guard.json`。パスは定数で、環境変数では変えられない。
// - ログの場所は `os.userInfo()` から決める。ジョブ側から変えられる環境変数は使わない。
// - 比較はすべて完全な一致。足りない値、読めない値、想定外の例外は、すべて拒否する。
// - 標準エラーには何も出さない(公開されるログに出るため)。標準出力は `accepted` か `job rejected` の1行だけ。
import { execFile } from 'node:child_process';
import { appendFileSync, closeSync, fstatSync, mkdirSync, openSync, readSync, realpathSync, statSync } from 'node:fs';
import { userInfo } from 'node:os';
import { join } from 'node:path';

export const GUARD_CONFIG_PATH = '/usr/local/etc/diary-log-runner/guard.json';
const MAX_EVENT_BYTES = 1024 * 1024;
const MAX_CONFIG_BYTES = 64 * 1024;
const REJECT_NOTIFICATION = '本番の Mac で、条件に合わないジョブを拒否しました';

export type GuardConfig = {
  version: 1;
  repository: string;
  deployWorkflow: string;
  ciWorkflow: string;
  eventPathRoot: string;
};

export type GuardCondition =
  | 'config'
  | 'input'
  | 'environment'
  | 'repository'
  | 'event'
  | 'branch'
  | 'workflow'
  | 'trigger';

export type GuardDecision = { accepted: true; sha: string } | { accepted: false; failed: GuardCondition[] };

type Env = Record<string, string | undefined>;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

export function parseGuardConfig(text: string): GuardConfig | undefined {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return undefined;
  }
  if (!isRecord(value) || value['version'] !== 1) return undefined;
  const { repository, deployWorkflow, ciWorkflow, eventPathRoot } = value;
  if (typeof repository !== 'string' || !/^[A-Za-z0-9-]+\/[A-Za-z0-9._-]+$/.test(repository)) return undefined;
  if (typeof deployWorkflow !== 'string' || !/^\.github\/workflows\/[A-Za-z0-9._-]+\.ya?ml$/.test(deployWorkflow)) {
    return undefined;
  }
  if (ciWorkflow !== '.github/workflows/ci.yml' && ciWorkflow !== '.github/workflows/ci.yml@refs/heads/main') {
    return undefined;
  }
  if (typeof eventPathRoot !== 'string' || !eventPathRoot.startsWith('/') || eventPathRoot.includes('..')) {
    return undefined;
  }
  return { version: 1, repository, deployWorkflow, ciWorkflow, eventPathRoot };
}

const REQUIRED_ENV = [
  'GITHUB_REPOSITORY',
  'GITHUB_EVENT_NAME',
  'GITHUB_REF',
  'GITHUB_WORKFLOW_REF',
  'GITHUB_EVENT_PATH',
  'GITHUB_RUN_ID',
  'GITHUB_RUN_ATTEMPT',
  'DIARY_LOG_GUARD_TAINTED',
] as const;

const SHA_PATTERN = /^[0-9a-f]{40}$/;

/** ジョブを受け付けるかを決める。config、input、environment は、合わなければその1つだけを返す */
export function evaluateJob(env: Env, event: unknown, config: GuardConfig): GuardDecision {
  const present = REQUIRED_ENV.every((key) => typeof env[key] === 'string' && env[key] !== '');
  const taint = env['DIARY_LOG_GUARD_TAINTED'];
  if (!present || (taint !== '0' && taint !== '1') || !isRecord(event)) return { accepted: false, failed: ['input'] };
  if (taint === '1') return { accepted: false, failed: ['environment'] };

  const failed: GuardCondition[] = [];
  const run = event['workflow_run'];
  const eventRepository = isRecord(event['repository']) ? event['repository']['full_name'] : undefined;
  if (env['GITHUB_REPOSITORY'] !== config.repository || eventRepository !== config.repository) {
    failed.push('repository');
  }
  if (env['GITHUB_EVENT_NAME'] !== 'workflow_run') failed.push('event');
  if (env['GITHUB_REF'] !== 'refs/heads/main') failed.push('branch');
  if (env['GITHUB_WORKFLOW_REF'] !== `${config.repository}/${config.deployWorkflow}@refs/heads/main`) {
    failed.push('workflow');
  }
  // きっかけは、runner が書いたイベントの内容だけで判定する(環境変数は偽られうる)
  const headRepository = isRecord(run) && isRecord(run['head_repository']) ? run['head_repository']['full_name'] : undefined;
  const sha = isRecord(run) ? run['head_sha'] : undefined;
  const triggerOk =
    isRecord(run) &&
    run['event'] === 'push' &&
    run['head_branch'] === 'main' &&
    headRepository === config.repository &&
    run['path'] === config.ciWorkflow &&
    run['conclusion'] === 'success' &&
    typeof sha === 'string' &&
    SHA_PATTERN.test(sha);
  if (!triggerOk) failed.push('trigger');
  if (failed.length === 0 && typeof sha === 'string') return { accepted: true, sha };
  return { accepted: false, failed: failed.length > 0 ? failed : ['trigger'] };
}

/** 制御文字を ? にし、200文字で切る(ログを1行に保つ) */
export function sanitizeForLog(value: string): string {
  // eslint-disable-next-line no-control-regex
  return value.replace(/[\u0000-\u001f\u007f]/g, '?').slice(0, 200);
}

export const logPathFor = (home: string) => `${home}/Library/Logs/diary-log/runner-guard.log`;

export type GuardDeps = {
  env: Env;
  realpath: (path: string) => string;
  isFile: (path: string) => boolean;
  /** 大きさが maxBytes を超える場合は例外を投げる */
  readFile: (path: string, maxBytes: number) => string;
  appendLog: (line: string) => void;
  notify: (message: string) => Promise<void>;
  stdout: (text: string) => void;
  now: () => Date;
};

/** GITHUB_EVENT_PATH が eventPathRoot の直下の event.json(通常のファイル)の場合だけ読む。それ以外は undefined */
function readEvent(deps: GuardDeps, config: GuardConfig): unknown {
  try {
    const raw = deps.env['GITHUB_EVENT_PATH'];
    if (typeof raw !== 'string' || raw === '') return undefined;
    const resolved = deps.realpath(raw);
    const root = deps.realpath(config.eventPathRoot);
    if (resolved !== `${root}/event.json` || !deps.isFile(resolved)) return undefined;
    return JSON.parse(deps.readFile(resolved, MAX_EVENT_BYTES)) as unknown;
  } catch {
    return undefined;
  }
}

function describeInput(env: Env): string {
  const value = (key: string) => sanitizeForLog(typeof env[key] === 'string' ? env[key] : '');
  return (
    `run=${value('GITHUB_RUN_ID')} event=${value('GITHUB_EVENT_NAME')} ref=${value('GITHUB_REF')} ` +
    `workflow_ref=${value('GITHUB_WORKFLOW_REF')} repository=${value('GITHUB_REPOSITORY')}`
  );
}

export async function runGuard(deps: GuardDeps): Promise<number> {
  const stamp = () => deps.now().toISOString();
  const log = (message: string) => {
    try {
      deps.appendLog(`${stamp()} ${message}`);
    } catch {
      // ログに書けなくても、判定は変えない
    }
  };
  const reject = async (reason: string, detail: string): Promise<number> => {
    log(`rejected: ${reason}${detail === '' ? '' : ` ${detail}`}`);
    try {
      await deps.notify(REJECT_NOTIFICATION);
    } catch {
      // 通知に失敗しても、拒否は変えない
    }
    deps.stdout('runner-guard: job rejected\n');
    return 1;
  };

  try {
    let config: GuardConfig | undefined;
    try {
      config = parseGuardConfig(deps.readFile(GUARD_CONFIG_PATH, MAX_CONFIG_BYTES));
    } catch {
      config = undefined;
    }
    if (config === undefined) return await reject('config', describeInput(deps.env));

    const decision = evaluateJob(deps.env, readEvent(deps, config), config);
    if (!decision.accepted) return await reject(decision.failed.join(','), describeInput(deps.env));

    const attempt = sanitizeForLog(deps.env['GITHUB_RUN_ATTEMPT'] ?? '');
    log(`accepted run=${sanitizeForLog(deps.env['GITHUB_RUN_ID'] ?? '')} attempt=${attempt} sha=${decision.sha}`);
    deps.stdout('runner-guard: accepted\n');
    return 0;
  } catch (error) {
    const name = error instanceof Error ? sanitizeForLog(error.name) : 'unknown';
    return await reject(`error ${name}`, '');
  }
}

function readLimited(path: string, maxBytes: number): string {
  const fd = openSync(path, 'r');
  try {
    if (fstatSync(fd).size > maxBytes) throw new Error('too large');
    const buffer = Buffer.alloc(maxBytes + 1);
    const length = readSync(fd, buffer, 0, maxBytes + 1, 0);
    if (length > maxBytes) throw new Error('too large');
    return buffer.toString('utf8', 0, length);
  } finally {
    closeSync(fd);
  }
}

if (import.meta.main) {
  const home = userInfo().homedir;
  const logPath = logPathFor(home);
  const deps: GuardDeps = {
    env: process.env,
    realpath: (path) => realpathSync(path),
    isFile: (path) => statSync(path).isFile(),
    readFile: readLimited,
    appendLog: (line) => {
      mkdirSync(join(home, 'Library', 'Logs', 'diary-log'), { recursive: true, mode: 0o700 });
      appendFileSync(logPath, `${line}\n`, { mode: 0o600 });
    },
    notify: (message) =>
      new Promise((resolve) => {
        // 文言は固定の文字列だけ。配列の引数で呼び、シェルを通さない
        execFile('/usr/bin/osascript', ['-e', `display notification "${message}" with title "diary-log"`], () => {
          resolve();
        });
      }),
    stdout: (text) => process.stdout.write(text),
    now: () => new Date(),
  };
  process.exitCode = await runGuard(deps).catch(() => 1);
}
