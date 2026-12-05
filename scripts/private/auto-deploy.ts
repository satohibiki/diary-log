// main にマージされ CI に成功した変更を、本番に自動で反映する: npm run private:auto-deploy
// (contracts/operator-commands.md、data-model.md の「関係」の図、research.md)。
// デプロイ専用のチェックアウトで実行する。開発用の作業ディレクトリには触れない
import { appendFileSync, mkdirSync } from 'node:fs';
import { homedir, uptime } from 'node:os';
import { dirname, join } from 'node:path';
import { parseDeployOutput } from './deploy.ts';
import { fetchCiResult, parseRepoUrl, SHA_PATTERN, type CiResult, type Repo } from './github-ci.ts';
import {
  acquireLock,
  isAlive,
  readState,
  releaseLock,
  StateError,
  updateState,
  type AutoDeployState,
  type LastFailure,
  type LockResult,
  type RollbackAfterStage,
  type StateChange,
} from './auto-deploy-state.ts';
import { notify, run, runCapture } from './process.ts';

export type CheckOutcome =
  | 'paused'
  | 'busy'
  | 'up-to-date'
  | 'known-failure'
  | 'ci-pending'
  | 'ci-failed'
  | 'transient'
  | 'deployed'
  | 'failed';

export type CheckDeps = {
  /** 状態を読む。壊れていれば StateError */
  readState: () => AutoDeployState;
  /** 状態の1項目だけを、読み直してから書く */
  updateState: (change: StateChange) => void;
  acquireLock: () => LockResult;
  releaseLock: () => void;
  originUrl: () => Promise<string | undefined>;
  fetchMain: () => Promise<'ok' | 'transient'>;
  /** デプロイ専用のチェックアウトの HEAD(本番の版) */
  head: () => Promise<string | undefined>;
  /** fetch した後の refs/remotes/origin/main */
  mainHead: () => Promise<string | undefined>;
  isAncestor: (ancestor: string, descendant: string) => Promise<boolean>;
  ciResult: (repo: Repo, sha: string) => Promise<CiResult>;
  dockerReady: () => Promise<boolean>;
  sleep: (ms: number) => Promise<void>;
  isClean: () => Promise<boolean>;
  fastForward: (sha: string) => Promise<boolean>;
  resetTo: (sha: string) => Promise<boolean>;
  /** 新しい版の scripts/private/deploy.ts を子のプロセスで実行する */
  runDeploy: () => Promise<{ code: number; stdout: string }>;
  log: (message: string) => void;
  notify: (message: string) => Promise<void> | void;
  now: () => Date;
};

const isSha = (value: string | undefined): value is string => value !== undefined && SHA_PATTERN.test(value);

const CONFIG_NOTICE = '自動デプロイの設定を確かめてください(config)';
const DOCKER_WAIT_MS = 15_000;
const DOCKER_CHECKS = 13; // 15秒ごとに、合計3分まで(research.md §10)

/** 状態のファイルが壊れている、または origin の URL が受け付けられない(記録できないため、直すまで毎回通知する) */
async function failConfig(deps: CheckDeps): Promise<'failed'> {
  deps.log('auto-deploy failed: config');
  await deps.notify(CONFIG_NOTICE);
  return 'failed';
}

/** 状態を読む。壊れていれば undefined(呼び出し元が config の失敗にする) */
function tryReadState(deps: Pick<CheckDeps, 'readState'>): AutoDeployState | undefined {
  try {
    return deps.readState();
  } catch (error) {
    if (error instanceof StateError) return undefined;
    throw error;
  }
}

/** 失敗を記録し、通知とログを1回だけ出す。文言は固定の文字列、段階の名前、検証した SHA だけで作る(FR-006) */
async function recordFailure(deps: CheckDeps, failure: LastFailure): Promise<'failed'> {
  const short = failure.commit.slice(0, 7);
  if (failure.stage === 'rollback') {
    deps.log(`auto-deploy failed: rollback after ${failure.failedStage} ${failure.commit}`);
  } else {
    deps.log(`auto-deploy failed: ${failure.stage} ${failure.commit}`);
  }
  try {
    deps.updateState({ lastFailure: failure });
  } catch (error) {
    // 記録できなくても通知は出す(次の確認で config の失敗として通知される)
    deps.log(`warning: could not record the failure (${error instanceof Error ? error.name : 'unknown'})`);
  }
  await deps.notify(
    failure.stage === 'rollback'
      ? `自動デプロイの後に版を戻せませんでした(${failure.failedStage}、${short})`
      : `自動デプロイに失敗しました(${failure.stage}、${short})`,
  );
  return 'failed';
}

/** 確認を1回行う(data-model.md の「関係」の図) */
export async function check(deps: CheckDeps): Promise<CheckOutcome> {
  const state = tryReadState(deps);
  if (!state) return failConfig(deps);
  if (state.paused) {
    deps.log('paused');
    return 'paused';
  }
  const lock = deps.acquireLock();
  if (!lock.acquired) {
    deps.log('skipped: another run in progress');
    return 'busy';
  }
  try {
    if (lock.stale) deps.log('warning: removed stale lock');
    return await checkLocked(deps, state);
  } finally {
    deps.releaseLock();
  }
}

async function checkLocked(deps: CheckDeps, state: AutoDeployState): Promise<CheckOutcome> {
  // 戻すのに失敗した記録がある間は、本番の版が不確かなため、運営者が直して retry するまで何もしない(監査 M3)
  if (state.lastFailure?.stage === 'rollback') return 'known-failure';
  const repo = parseRepoUrl((await deps.originUrl()) ?? '');
  if (!repo) return failConfig(deps);
  if ((await deps.fetchMain()) === 'transient') {
    deps.log('transient: fetch');
    return 'transient';
  }
  const mainHead = await deps.mainHead();
  if (!isSha(mainHead)) {
    // コミットに結び付けられないため記録できない
    deps.log('auto-deploy failed: checkout');
    await deps.notify('自動デプロイに失敗しました(checkout)');
    return 'failed';
  }
  const at = deps.now().toISOString();
  type SimpleStage = Exclude<LastFailure['stage'], 'rollback'>;
  const failed = (stage: SimpleStage) => recordFailure(deps, { commit: mainHead, stage, at });

  const head = await deps.head();
  if (!isSha(head)) return failed('checkout');
  if (mainHead === head) return 'up-to-date';
  if (mainHead === state.lastFailure?.commit) return 'known-failure';
  if (!(await deps.isAncestor(head, mainHead))) return failed('not-fast-forward');

  switch (await deps.ciResult(repo, mainHead)) {
    case 'pending':
      deps.log(`waiting for CI: ${mainHead}`);
      return 'ci-pending';
    case 'failure':
      deps.log(`CI failed: ${mainHead}`);
      return 'ci-failed';
    case 'transient':
      deps.log('transient: ci');
      return 'transient';
    case 'invalid':
      return failed('ci');
    case 'success':
      break;
  }

  if (!(await waitForDocker(deps))) return failed('docker');
  if (!(await deps.isClean())) return failed('clean');
  if (!(await deps.fastForward(mainHead))) return failed('checkout');

  let stage: SimpleStage;
  try {
    const result = await deps.runDeploy();
    const output = parseDeployOutput(result.stdout);
    if (result.code === 0 && output.kind === 'deployed') {
      deps.log(`deployed ${mainHead}. backup before the update: ${output.backup}`);
      deps.updateState({ lastFailure: null });
      return 'deployed';
    }
    stage = output.kind === 'failed' ? output.stage : 'deploy';
  } catch (error) {
    // 例外の内容(出力や設定の値を含みうる)は書かず、名前だけを書く
    deps.log(`error: ${error instanceof Error ? error.name : 'unknown'}`);
    stage = 'deploy';
  }
  if (await deps.resetTo(head)) return failed(stage);
  return recordFailure(deps, {
    commit: mainHead,
    stage: 'rollback',
    // clean は早送りの前に確かめているため、deploy の中で起きた場合は不明の段階として扱う
    failedStage: stage === 'clean' || !isRollbackAfter(stage) ? 'deploy' : stage,
    previous: head,
    at,
  });
}

const isRollbackAfter = (stage: string): stage is RollbackAfterStage =>
  ['build', 'db', 'backup', 'migrate', 'restart', 'deploy'].includes(stage);

/** Docker Desktop の起動を待つ(ログインの直後の誤った失敗を防ぐ。research.md §10) */
async function waitForDocker(deps: CheckDeps): Promise<boolean> {
  for (let i = 0; i < DOCKER_CHECKS; i++) {
    if (i > 0) await deps.sleep(DOCKER_WAIT_MS);
    if (await deps.dockerReady()) return true;
  }
  return false;
}

export type Command = 'check' | 'status' | 'pause' | 'resume' | 'retry';
const COMMANDS: readonly string[] = ['status', 'pause', 'resume', 'retry'] satisfies Command[];

/** 引数を解釈する。受け付けるのは、なし、status、pause、resume、retry だけ(外部から入る値の検証。憲章 I) */
export function parseCommand(argv: string[]): Command | undefined {
  if (argv.length === 0) return 'check';
  const [command] = argv;
  if (argv.length !== 1 || command === undefined || !COMMANDS.includes(command)) return undefined;
  return command as Command;
}

export const USAGE = 'usage: npm run private:auto-deploy [-- status | pause | resume | retry]';

export type RetryDeps = CheckDeps & {
  /** 運営者への説明を標準エラーに出す */
  warn: (message: string) => void;
};

/**
 * 最後の失敗の記録を消してから、確認を1回行う(US2-4、FR-008)。
 * rollback の記録は、本番の版が戻すはずだった版に直っている場合だけ消す。直さずに消すと、失敗したコミットのまま
 * 次の確認が up-to-date で黙って終わってしまう(監査 M5)
 */
export async function retry(deps: RetryDeps): Promise<CheckOutcome> {
  const state = tryReadState(deps);
  if (!state) return failConfig(deps);
  const failure = state.lastFailure;
  if (failure?.stage === 'rollback') {
    const head = await deps.head();
    if (head !== failure.previous) {
      deps.warn(`production is still ${head ?? 'unknown'}; reset to ${failure.previous} first`);
      return 'failed';
    }
  }
  try {
    deps.updateState({ lastFailure: null });
  } catch (error) {
    if (error instanceof StateError) return failConfig(deps);
    throw error;
  }
  return check(deps);
}

/** 自動デプロイが実行する git の形(FR-011、監査 M4)。認証情報の補助と、グローバル・システムの設定を使わない */
export function gitInvocation(args: string[]): { command: 'git'; args: string[]; env: Record<string, string> } {
  return {
    command: 'git',
    args: ['-c', 'credential.helper=', ...args],
    env: { GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' },
  };
}

/** git fetch の結果を分類する。失敗と時間切れは一時的な失敗(FR-013) */
export function fetchOutcome(result: { code: number; timedOut: boolean }): 'ok' | 'transient' {
  return result.code === 0 && !result.timedOut ? 'ok' : 'transient';
}

/** ログの行を書く関数を作る。launchd からの実行では標準出力も同じログに流れるため、端末のときだけ表示する */
export function createLogger(io: {
  append: (text: string) => void;
  write: (text: string) => void;
  isTTY: boolean;
  now: () => Date;
}): (message: string) => void {
  return (message) => {
    io.append(`${io.now().toISOString()} ${message}\n`);
    if (io.isTTY) io.write(`${message}\n`);
  };
}

/** git の出力から SHA を取り出す。形が違えば undefined */
export function parseSha(text: string): string | undefined {
  const value = text.trim();
  return SHA_PATTERN.test(value) ? value : undefined;
}

/** 状態、ロック、ログの場所 */
export function autoDeployPaths(home: string) {
  return {
    state: join(home, '.config', 'diary-log', 'auto-deploy.json'),
    lock: join(home, '.config', 'diary-log', 'auto-deploy.lock'),
    log: join(home, 'Library', 'Logs', 'diary-log', 'auto-deploy.log'),
  };
}

/** カレントディレクトリ(デプロイ専用のチェックアウト)で git を実行する */
async function git(args: string[], options: { timeoutMs?: number; echo?: boolean } = {}) {
  const invocation = gitInvocation(args);
  return runCapture(invocation.command, invocation.args, { cwd: process.cwd(), env: invocation.env, ...options });
}

/** 値を取り出すだけの git(出力を5分ごとにログへ流さない) */
const gitQuery = (args: string[]) => git(args, { echo: false });

/** 実際の依存を組み立てる(テストしない薄い部分。判定は上の関数に切り出してある) */
function realDeps(paths: ReturnType<typeof autoDeployPaths>): CheckDeps {
  mkdirSync(dirname(paths.log), { recursive: true });
  const now = () => new Date();
  return {
    readState: () => readState(paths.state),
    updateState: (change) => {
      updateState(paths.state, change);
    },
    acquireLock: () =>
      acquireLock(paths.lock, {
        pid: process.pid,
        now: now(),
        bootTime: new Date(Date.now() - uptime() * 1000),
        isAlive: (pid) => isAlive(pid, (target, signal) => process.kill(target, signal)),
      }),
    releaseLock: () => {
      releaseLock(paths.lock);
    },
    originUrl: async () => {
      const result = await gitQuery(['remote', 'get-url', 'origin']);
      return result.code === 0 ? result.stdout.trim() : undefined;
    },
    fetchMain: async () => fetchOutcome(await git(['fetch', '--quiet', 'origin', 'main'], { timeoutMs: 60_000 })),
    head: async () => {
      const result = await gitQuery(['rev-parse', 'HEAD']);
      return result.code === 0 ? parseSha(result.stdout) : undefined;
    },
    mainHead: async () => {
      const result = await gitQuery(['rev-parse', 'refs/remotes/origin/main']);
      return result.code === 0 ? parseSha(result.stdout) : undefined;
    },
    isAncestor: async (ancestor, descendant) =>
      (await gitQuery(['merge-base', '--is-ancestor', ancestor, descendant])).code === 0,
    ciResult: (repo, sha) => fetchCiResult(repo, sha, (url, init) => globalThis.fetch(url, init)),
    dockerReady: async () => (await run('docker', ['info'], {}, 'ignore')) === 0,
    sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    isClean: async () => {
      const result = await gitQuery(['status', '--porcelain']);
      return result.code === 0 && result.stdout.trim() === '';
    },
    fastForward: async (sha) => (await git(['merge', '--ff-only', sha])).code === 0,
    resetTo: async (sha) => (await git(['reset', '--keep', sha])).code === 0,
    // 新しい版の deploy.ts を新しいプロセスで実行する(research.md §7)。git の環境変数を渡さず、時間切れを設けない(§8)
    runDeploy: () => runCapture(process.execPath, ['scripts/private/deploy.ts'], { cwd: process.cwd() }),
    log: createLogger({
      append: (text) => {
        appendFileSync(paths.log, text);
      },
      write: (text) => process.stdout.write(text),
      isTTY: process.stdout.isTTY,
      now,
    }),
    notify,
    now,
  };
}

if (import.meta.main) {
  const command = parseCommand(process.argv.slice(2));
  if (!command) {
    process.stderr.write(`${USAGE}\n`);
    process.exitCode = 2;
  } else {
    const paths = autoDeployPaths(homedir());
    const deps = realDeps(paths);
    const warn = (message: string) => process.stderr.write(`${message}\n`);
    if (command === 'check' || command === 'retry') {
      const outcome = command === 'check' ? await check(deps) : await retry({ ...deps, warn });
      process.exitCode = outcome === 'failed' ? 1 : 0;
    }
  }
}
