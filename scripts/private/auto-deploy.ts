// main にマージされ CI に成功した変更を、本番に自動で反映する: npm run private:auto-deploy -- job
// (contracts/operator-commands.md、data-model.md の「関係」の図、research.md)。
// 本番の Mac の runner のジョブから実行する(ADR-0012)。デプロイ専用のチェックアウトで実行し、開発用の作業ディレクトリには触れない
import { appendFileSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import { homedir, uptime } from 'node:os';
import { dirname, join } from 'node:path';
import { parseDeployOutput } from './deploy.ts';
import { fetchCiResult, parseRepoUrl, SHA_PATTERN, type CiResult, type Repo } from './github-ci.ts';
import {
  acquireLock,
  isAlive,
  isLockActive,
  readLock,
  readState,
  releaseLock,
  StateError,
  updateState,
  type AutoDeployState,
  type FailureStage,
  type LastFailure,
  type Lock,
  type LockResult,
  type RollbackAfterStage,
  type StateChange,
} from './auto-deploy-state.ts';
import { notify, run, runCapture } from './process.ts';

export type CheckOutcome =
  | 'paused'
  | 'busy'
  | 'superseded'
  | 'up-to-date'
  | 'known-failure'
  | 'ci-pending'
  | 'ci-failed'
  | 'deployed'
  | 'failed';

/** 結果と、失敗の場合の段階と対象のコミット(公開される要約に使う) */
export type CheckResult = { outcome: CheckOutcome; stage?: FailureStage; sha?: string };

export type CheckOptions = {
  /** ジョブが対象にするコミット。なければ(retry、resume)fetch した main の先頭 */
  target?: string;
  /** GITHUB_RUN_ATTEMPT。2 以上は GitHub の画面での再実行(FR-008) */
  attempt?: number;
  /** ロックが取れなければ、15秒ごとに最大60分待つ(job)。false なら待たずに busy(retry、resume) */
  waitForLock?: boolean;
};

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
const LOCK_WAIT_MS = 15_000;
const LOCK_WAIT_TRIES = 240; // 15秒ごとに、合計60分まで(data-model.md の「ロック」)

/** 状態のファイルが壊れている、または origin の URL が受け付けられない(記録できないため、直すまで毎回通知する) */
async function failConfig(deps: CheckDeps, sha?: string): Promise<CheckResult> {
  deps.log('auto-deploy failed: config');
  await deps.notify(CONFIG_NOTICE);
  return { outcome: 'failed', stage: 'config', sha };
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
async function recordFailure(deps: CheckDeps, failure: LastFailure): Promise<CheckResult> {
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
  return { outcome: 'failed', stage: failure.stage, sha: failure.commit };
}

/** 確認を1回行う(data-model.md の「関係」の図)。結果の名前だけを返す */
export async function check(deps: CheckDeps, options: CheckOptions = {}): Promise<CheckOutcome> {
  return (await checkWithStage(deps, options)).outcome;
}

/** 確認を1回行い、失敗の段階と対象のコミットも返す */
export async function checkWithStage(deps: CheckDeps, options: CheckOptions = {}): Promise<CheckResult> {
  const { target } = options;
  const state = tryReadState(deps);
  if (!state) return failConfig(deps, target);
  if (state.paused) return paused(deps, target);

  let stale: boolean;
  for (let tries = 0; ; tries++) {
    const lock = deps.acquireLock();
    if (lock.acquired) {
      stale = lock.stale;
      break;
    }
    if (!options.waitForLock) {
      deps.log('skipped: another run in progress');
      return { outcome: 'busy' };
    }
    if (tries >= LOCK_WAIT_TRIES) {
      // コミットに結び付く失敗として記録する(ジョブは必ず対象のコミットを持つ)
      const at = deps.now().toISOString();
      if (target === undefined) return failConfig(deps);
      return recordFailure(deps, { commit: target, stage: 'lock', at });
    }
    await deps.sleep(LOCK_WAIT_MS);
  }
  try {
    if (stale) deps.log('warning: removed stale lock');
    // 読んでからロックを取るまでの間の pause を見落とさないよう、ロックを取った後に読み直す(監査 L5)
    const current = tryReadState(deps);
    if (!current) return await failConfig(deps, target);
    if (current.paused) return paused(deps, target);
    return await checkLocked(deps, current, options);
  } finally {
    deps.releaseLock();
  }
}

function paused(deps: CheckDeps, target: string | undefined): CheckResult {
  deps.log(target === undefined ? 'paused' : `skipped (paused): ${target}`);
  return { outcome: 'paused', sha: target };
}

async function checkLocked(deps: CheckDeps, state: AutoDeployState, options: CheckOptions): Promise<CheckResult> {
  const { target } = options;
  const rerun = (options.attempt ?? 1) >= 2;
  let lastFailure = state.lastFailure;
  const sameCommit = (commit: string | undefined) => target !== undefined && commit === target;

  // 戻すのに失敗した記録がある間は、本番の版が不確かなため、運営者が直して retry するまで何もしない(監査 M3)。
  // GitHub の画面での再実行は、本番の版が戻すはずだった版に直っている場合だけ記録を消して続ける
  if (lastFailure?.stage === 'rollback') {
    if (!(rerun && sameCommit(lastFailure.commit))) {
      deps.log(`skipped (known failure): ${lastFailure.commit}`);
      return { outcome: 'known-failure', sha: target };
    }
    if ((await deps.head()) !== lastFailure.previous) {
      deps.log(`auto-deploy failed: rollback ${lastFailure.commit}`);
      return { outcome: 'failed', stage: 'rollback', sha: target };
    }
    deps.updateState({ lastFailure: null });
    lastFailure = null;
  }

  const repo = parseRepoUrl((await deps.originUrl()) ?? '');
  if (!repo) return failConfig(deps, target);
  const at = deps.now().toISOString();
  if ((await deps.fetchMain()) === 'transient') {
    // 対象がなければ(retry、resume)コミットに結び付けられないため、記録せずに通知とログだけ
    if (target === undefined) {
      deps.log('auto-deploy failed: network');
      await deps.notify('自動デプロイに失敗しました(network)');
      return { outcome: 'failed', stage: 'network' };
    }
    return recordFailure(deps, { commit: target, stage: 'network', at });
  }
  const mainHead = await deps.mainHead();
  if (!isSha(mainHead)) {
    // コミットに結び付けられないため記録できない
    deps.log('auto-deploy failed: checkout');
    await deps.notify('自動デプロイに失敗しました(checkout)');
    return { outcome: 'failed', stage: 'checkout', sha: target };
  }
  if (target !== undefined && target !== mainHead) {
    deps.log(`skipped (superseded): ${target}`);
    return { outcome: 'superseded', sha: target };
  }
  type SimpleStage = Exclude<LastFailure['stage'], 'rollback'>;
  const failed = (stage: SimpleStage) => recordFailure(deps, { commit: mainHead, stage, at });

  const head = await deps.head();
  if (!isSha(head)) return failed('checkout');
  if (mainHead === head) {
    deps.log(`up-to-date: ${mainHead}`);
    return { outcome: 'up-to-date', sha: mainHead };
  }
  if (mainHead === lastFailure?.commit) {
    if (!rerun || !sameCommit(mainHead)) {
      deps.log(`skipped (known failure): ${mainHead}`);
      return { outcome: 'known-failure', sha: mainHead };
    }
    // GitHub の画面での再実行(FR-008): 記録を消してから、もう一度試す
    deps.updateState({ lastFailure: null });
  }
  if (!(await deps.isAncestor(head, mainHead))) return failed('not-fast-forward');

  switch (await deps.ciResult(repo, mainHead)) {
    case 'pending':
      deps.log(`waiting for CI: ${mainHead}`);
      return { outcome: 'ci-pending', sha: mainHead };
    case 'failure':
      deps.log(`CI failed: ${mainHead}`);
      return { outcome: 'ci-failed', sha: mainHead };
    case 'transient':
      return failed('network');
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
      return { outcome: 'deployed', sha: mainHead };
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

export type Command = 'job' | 'status' | 'pause' | 'resume' | 'retry';
const COMMANDS: readonly string[] = ['job', 'status', 'pause', 'resume', 'retry'] satisfies Command[];

/** 引数を解釈する。受け付けるのは、job、status、pause、resume、retry の1つだけ(引数なしは廃止。外部から入る値の検証。憲章 I) */
export function parseCommand(argv: string[]): Command | undefined {
  const [command] = argv;
  if (argv.length !== 1 || command === undefined || !COMMANDS.includes(command)) return undefined;
  return command as Command;
}

export const USAGE = 'usage: npm run private:auto-deploy -- job | status | pause | resume | retry';

// ---- job: 本番の Mac の runner のジョブとして実行する(ADR-0012) ----

const MAX_EVENT_BYTES = 1024 * 1024;

export type JobInput = { sha: string; attempt: number; runId: string };

/** ジョブの入力(data-model.md の「ジョブの入力」)を検証して読む。読めなければ undefined(config の失敗) */
export function jobInput(
  env: Record<string, string | undefined>,
  readFile: (path: string) => string,
): JobInput | undefined {
  const path = env['GITHUB_EVENT_PATH'];
  const attemptText = env['GITHUB_RUN_ATTEMPT'];
  if (!path || attemptText === undefined || !/^[1-9][0-9]{0,3}$/.test(attemptText)) return undefined;
  let sha: unknown;
  try {
    const text = readFile(path);
    if (Buffer.byteLength(text) > MAX_EVENT_BYTES) return undefined;
    const event = JSON.parse(text) as unknown;
    const run = typeof event === 'object' && event !== null ? (event as Record<string, unknown>)['workflow_run'] : undefined;
    sha = typeof run === 'object' && run !== null ? (run as Record<string, unknown>)['head_sha'] : undefined;
  } catch {
    return undefined;
  }
  if (typeof sha !== 'string' || !SHA_PATTERN.test(sha)) return undefined;
  const runId = env['GITHUB_RUN_ID'];
  return { sha, attempt: Number(attemptText), runId: runId !== undefined && /^[0-9]{1,20}$/.test(runId) ? runId : 'unknown' };
}

/** 子のプロセス(git、private:deploy)に渡さない環境変数。GitHub のトークンなどを持ち込まない(FR-011) */
export function jobEnvKeysToRemove(env: Record<string, string | undefined>): string[] {
  return Object.keys(env).filter((key) => /^(GITHUB_|ACTIONS_|RUNNER_)/.test(key));
}

/** 公開されるログに出す1行(contracts/deploy-workflow.md)。段階の名前と検証した SHA だけ */
export function publicSummary(outcome: Exclude<CheckOutcome, 'busy'>, sha: string | undefined, stage?: FailureStage): string {
  const suffix = sha === undefined ? '' : ` ${sha}`;
  switch (outcome) {
    case 'deployed':
      return `auto-deploy: deployed${suffix}`;
    case 'failed':
      return `auto-deploy: failed (${stage ?? 'deploy'})${suffix}`;
    default:
      return `auto-deploy: skipped (${outcome})${suffix}`;
  }
}

export type JobDeps = CheckDeps & {
  env: Record<string, string | undefined>;
  readFile: (path: string) => string;
  removeEnv: (keys: string[]) => void;
  /** 公開されるログ(ジョブの標準出力)。要約の1行だけを書く */
  stdout: (text: string) => void;
};

/** job の全体。終了コードを返す(失敗は 1)。標準出力には要約の1行だけを書く(FR-021) */
export async function runJob(deps: JobDeps): Promise<number> {
  const input = jobInput(deps.env, deps.readFile);
  if (!input) {
    deps.log('auto-deploy failed: config');
    await deps.notify(CONFIG_NOTICE);
    deps.stdout(`${publicSummary('failed', undefined, 'config')}\n`);
    return 1;
  }
  deps.removeEnv(jobEnvKeysToRemove(deps.env));
  const tag = `run=${input.runId} attempt=${String(input.attempt)}`;
  const jobDeps: CheckDeps = { ...deps, log: (message) => {
      deps.log(`${message} ${tag}`);
    },
  };
  let result: CheckResult;
  try {
    result = await checkWithStage(jobDeps, { target: input.sha, attempt: input.attempt, waitForLock: true });
  } catch (error) {
    // 例外の内容は書かず、名前だけを書く
    jobDeps.log(`error: ${error instanceof Error ? error.name : 'unknown'}`);
    result = { outcome: 'failed', stage: 'deploy' };
  }
  const outcome = result.outcome === 'busy' ? 'failed' : result.outcome;
  const stage = result.outcome === 'busy' ? 'lock' : result.stage;
  deps.stdout(`${publicSummary(outcome, input.sha, stage)}\n`);
  return outcome === 'failed' ? 1 : 0;
}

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
  if (!state) return (await failConfig(deps)).outcome;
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
    if (error instanceof StateError) return (await failConfig(deps)).outcome;
    throw error;
  }
  // 一時停止中は記録を消すだけにする(resume が再開の後に確認する)
  if (state.paused) {
    deps.log('paused');
    return 'paused';
  }
  return check(deps);
}

export type CommandDeps = Pick<CheckDeps, 'updateState'> & { warn: (message: string) => void; statePath: string };

/** paused だけを読み直してから書く。終了コードを返す(壊れた状態のファイルは書かずに 1) */
function setPaused(deps: CommandDeps, paused: boolean): number {
  try {
    deps.updateState({ paused });
    return 0;
  } catch (error) {
    if (!(error instanceof StateError)) throw error;
    deps.warn(`state file is invalid: ${deps.statePath}\n${STATE_FIX_HINT}`);
    return 1;
  }
}

const STATE_FIX_HINT =
  '直し方: docs/operations/private-hosting.md の「7.3 失敗に気付く、やり直す」の config の行を参照(ファイルを直すか消す)';

/** 一時停止する。実行中の更新は止めないため、この後に status で running: no を待つ(FR-009) */
export const pause = (deps: CommandDeps) => setPaused(deps, true);
/**
 * 再開する。定期の確認がないため、再開の後に確認を1回行い、必要なら CI に成功した main の先頭に1回で更新する(US4-2)。
 * ロックが取れなければ待たずに busy。終了コードを返す
 */
export async function resume(deps: CommandDeps & CheckDeps): Promise<number> {
  const code = setPaused(deps, false);
  if (code !== 0) return code;
  return (await check(deps)) === 'failed' ? 1 : 0;
}

export type StatusDeps = {
  readState: () => AutoDeployState;
  readLock: () => Lock | undefined;
  /** ロックが古くないか(Mac の起動の後に作られ、PID のプロセスが生きている) */
  lockActive: (lock: Lock) => boolean;
  head: () => Promise<string | undefined>;
  headSubject: () => Promise<string | undefined>;
  /** 最後に fetch した main の先頭(fetch はしない) */
  mainHead: () => Promise<string | undefined>;
  statePath: string;
  logPath: string;
  /** ガードのログ(runner-guard.ts が書く)。場所だけを表示する */
  guardLogPath: string;
};

const short = (sha: string) => sha.slice(0, 12);

/** 状態を表示する行を返す(contracts の「status の出力」)。ネットワークにつながず、ロックも取らない */
export async function status(deps: StatusDeps): Promise<string[]> {
  const state = deps.readState();
  const lock = deps.readLock();
  const failure = state.lastFailure;
  let production: string;
  if (failure?.stage === 'rollback') {
    production = `uncertain (rollback failed; expected ${short(failure.previous)})`;
  } else {
    const head = await deps.head();
    production = head ? `${short(head)} ${(await deps.headSubject()) ?? ''}`.trimEnd() : 'unknown';
  }
  const mainHead = await deps.mainHead();
  let lastFailure = 'none';
  if (failure) {
    const stage = failure.stage === 'rollback' ? `rollback after ${failure.failedStage}` : failure.stage;
    lastFailure = `${short(failure.commit)} ${stage} at ${failure.at}`;
  }
  return [
    `auto-deploy: ${state.paused ? 'paused' : 'enabled'}`,
    `running: ${lock && deps.lockActive(lock) ? `yes (since ${lock.startedAt}, pid ${String(lock.pid)})` : 'no'}`,
    `production: ${production}`,
    `main (last fetched): ${mainHead ? short(mainHead) : 'unknown'}`,
    `last failure: ${lastFailure}`,
    `state file: ${deps.statePath}`,
    `log: ${deps.logPath}`,
    `guard log: ${deps.guardLogPath}`,
  ];
}

/** 自動デプロイが実行する git の形(FR-011、監査 M4)。認証情報の補助、askpass、グローバル・システムの設定を使わない */
export function gitInvocation(args: string[]): { command: 'git'; args: string[]; env: Record<string, string> } {
  return {
    command: 'git',
    // credential.helper と core.askPass を空にし、リポジトリの設定からも認証情報の補助を使わない
    args: ['-c', 'credential.helper=', '-c', 'core.askPass=', ...args],
    env: {
      GIT_CONFIG_GLOBAL: '/dev/null',
      GIT_CONFIG_NOSYSTEM: '1',
      // 親(VS Code のターミナルなど)から継承した askpass を使わず、入力も求めずに失敗させる。
      // 継承すると、書き込みの権限を持つ開発用の認証情報が GitHub に送られうる(FR-011、レビューの指摘)
      GIT_ASKPASS: '',
      SSH_ASKPASS: '',
      GIT_TERMINAL_PROMPT: '0',
    },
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
    guardLog: join(home, 'Library', 'Logs', 'diary-log', 'runner-guard.log'),
  };
}

/**
 * 子のプロセスの出力の行き先。job では、公開されるログに出さないよう、Mac のログへの追記を設定する(FR-021)。
 * 設定しなければ端末に流す(retry、resume)
 */
let childOutput: ((chunk: string) => void) | undefined;

/** カレントディレクトリ(デプロイ専用のチェックアウト)で git を実行する */
async function git(args: string[], options: { timeoutMs?: number; echo?: boolean } = {}) {
  const invocation = gitInvocation(args);
  return runCapture(invocation.command, invocation.args, {
    cwd: process.cwd(),
    env: invocation.env,
    output: childOutput,
    ...options,
  });
}

/** 値を取り出すだけの git(出力をログへ流さない) */
const gitQuery = (args: string[]) => git(args, { echo: false });

/** ロックが生きているかの判定に使う、Mac の起動の時刻と PID の確認 */
const lockLiveness = () => ({
  bootTime: new Date(Date.now() - uptime() * 1000),
  isAlive: (pid: number) => isAlive(pid, (target, signal) => process.kill(target, signal)),
});

/** 実際の依存を組み立てる(テストしない薄い部分。判定は上の関数に切り出してある) */
function realDeps(paths: ReturnType<typeof autoDeployPaths>, quiet: boolean): CheckDeps {
  mkdirSync(dirname(paths.log), { recursive: true });
  if (quiet) {
    childOutput = (chunk) => {
      appendFileSync(paths.log, chunk);
    };
  }
  const now = () => new Date();
  return {
    readState: () => readState(paths.state),
    updateState: (change) => {
      updateState(paths.state, change);
    },
    acquireLock: () =>
      acquireLock(paths.lock, { pid: process.pid, now: now(), ...lockLiveness() }),
    releaseLock: () => {
      releaseLock(paths.lock, process.pid);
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
    runDeploy: () =>
      runCapture(process.execPath, ['scripts/private/deploy.ts'], { cwd: process.cwd(), output: childOutput }),
    log: createLogger({
      append: (text) => {
        appendFileSync(paths.log, text);
      },
      write: (text) => process.stdout.write(text),
      // job では標準出力に書かない(公開されるログには要約の1行だけを出す)
      isTTY: !quiet && process.stdout.isTTY,
      now,
    }),
    notify,
    now,
  };
}

/** イベントの内容を 1 MiB までに限って読む(ジョブの入力) */
function readLimited(path: string): string {
  if (statSync(path).size > MAX_EVENT_BYTES) throw new Error('too large');
  return readFileSync(path, 'utf8');
}

if (import.meta.main) {
  const command = parseCommand(process.argv.slice(2));
  if (!command) {
    process.stderr.write(`${USAGE}\n`);
    process.exitCode = 2;
  } else if (command === 'job') {
    // 想定外の例外も標準エラーに出さない(ワークフローでも捨てているが、ここでも受け止める。FR-021)
    try {
      const paths = autoDeployPaths(homedir());
      const deps = realDeps(paths, true);
      process.exitCode = await runJob({
        ...deps,
        env: process.env,
        readFile: readLimited,
        removeEnv: (keys) => {
          for (const key of keys) Reflect.deleteProperty(process.env, key);
        },
        stdout: (text) => process.stdout.write(text),
      });
    } catch {
      process.exitCode = 1;
    }
  } else {
    const paths = autoDeployPaths(homedir());
    const deps = realDeps(paths, false);
    const warn = (message: string) => process.stderr.write(`${message}\n`);
    const display = (path: string) => path.replace(homedir(), '~');
    switch (command) {
      case 'retry': {
        const outcome = await retry({ ...deps, warn });
        process.exitCode = outcome === 'failed' ? 1 : 0;
        break;
      }
      case 'pause':
        process.exitCode = pause({ ...deps, warn, statePath: paths.state });
        break;
      case 'resume':
        process.exitCode = await resume({ ...deps, warn, statePath: paths.state });
        break;
      case 'status':
        try {
          const lines = await status({
            readState: deps.readState,
            readLock: () => readLock(paths.lock),
            lockActive: (lock) => isLockActive(lock, lockLiveness()),
            head: deps.head,
            headSubject: async () => {
              const result = await gitQuery(['log', '-1', '--format=%s', 'HEAD']);
              return result.code === 0 ? result.stdout.trim() : undefined;
            },
            mainHead: deps.mainHead,
            statePath: display(paths.state),
            logPath: display(paths.log),
            guardLogPath: display(paths.guardLog),
          });
          process.stdout.write(`${lines.join('\n')}\n`);
        } catch (error) {
          if (!(error instanceof StateError)) throw error;
          warn(`state file is invalid: ${paths.state}\n${STATE_FIX_HINT}`);
          process.exitCode = 1;
        }
        break;
    }
  }
}
