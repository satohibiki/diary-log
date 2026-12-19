// 自動デプロイの状態(~/.config/diary-log/auto-deploy.json)とロック(auto-deploy.lock)
// (data-model.md の「自動デプロイの状態」「ロック」、research.md §8、§13、§15)
import { closeSync, mkdirSync, openSync, readFileSync, renameSync, rmSync, writeSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { DEPLOY_STAGES, type DeployStage } from './deploy.ts';
import { SHA_PATTERN } from './github-ci.ts';

/** 失敗の段階(data-model.md の「失敗の段階」)。DeployStage は private:deploy が示す段階 */
export type FailureStage =
  | DeployStage
  | 'checkout'
  | 'not-fast-forward'
  | 'ci'
  | 'docker'
  | 'deploy'
  | 'network'
  | 'lock'
  | 'rollback'
  | 'config';

/** 状態に記録する段階(config はコミットに結び付けられないため記録しない) */
const RECORDED_STAGES: readonly string[] = [
  ...DEPLOY_STAGES,
  'checkout',
  'not-fast-forward',
  'ci',
  'docker',
  'deploy',
  'network',
  'lock',
  'rollback',
] satisfies FailureStage[];

/** 戻す前に失敗しうる段階(早送りの後、private:deploy の中か、その起動) */
export type RollbackAfterStage = Exclude<DeployStage, 'clean'> | 'deploy';
const ROLLBACK_AFTER: readonly string[] = [
  'build',
  'db',
  'backup',
  'migrate',
  'restart',
  'deploy',
] satisfies RollbackAfterStage[];

export type LastFailure =
  | { commit: string; stage: Exclude<FailureStage, 'config' | 'rollback'>; at: string }
  | { commit: string; stage: 'rollback'; failedStage: RollbackAfterStage; previous: string; at: string };

export type AutoDeployState = { version: 1; paused: boolean; lastFailure: LastFailure | null };

export type StateChange = { paused: boolean } | { lastFailure: LastFailure | null };

export class StateError extends Error {
  override name = 'StateError';
  constructor(path: string) {
    super(`state file is invalid: ${path}`);
  }
}

const INITIAL: AutoDeployState = { version: 1, paused: false, lastFailure: null };

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isIsoTime = (value: unknown): value is string =>
  typeof value === 'string' && !Number.isNaN(new Date(value).getTime()) && new Date(value).toISOString() === value;

const isSha = (value: unknown): value is string => typeof value === 'string' && SHA_PATTERN.test(value);

function validFailure(value: unknown): boolean {
  if (value === null) return true;
  if (!isObject(value)) return false;
  const { commit, stage, at, failedStage, previous } = value;
  if (!isSha(commit) || !isIsoTime(at) || typeof stage !== 'string' || !RECORDED_STAGES.includes(stage)) return false;
  if (stage === 'rollback') {
    return typeof failedStage === 'string' && ROLLBACK_AFTER.includes(failedStage) && isSha(previous);
  }
  return !('failedStage' in value) && !('previous' in value);
}

function parseState(text: string, path: string): AutoDeployState {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw new StateError(path);
  }
  if (!isObject(value) || value.version !== 1 || typeof value.paused !== 'boolean' || !('lastFailure' in value)) {
    throw new StateError(path);
  }
  if (!validFailure(value.lastFailure)) throw new StateError(path);
  return value as AutoDeployState;
}

const isNotFound = (error: unknown) => isObject(error) && error.code === 'ENOENT';

/** 状態を読む。ファイルがなければ初期の状態。壊れていれば既定値で置き換えずに StateError(憲章 VIII) */
export function readState(path: string): AutoDeployState {
  let text: string;
  try {
    text = readFileSync(path, 'utf8');
  } catch (error) {
    if (isNotFound(error)) return { ...INITIAL };
    throw new StateError(path);
  }
  return parseState(text, path);
}

/**
 * 状態を書く唯一の関数。書く直前にファイルを読み直し、change の1項目(paused か lastFailure)だけを変える
 * (確認の途中にした pause を、確認の結果の書き込みで消さないため。監査 H2、research.md §15)
 */
export function updateState(path: string, change: StateChange): void {
  const keys = Object.keys(change);
  if (keys.length !== 1 || (keys[0] !== 'paused' && keys[0] !== 'lastFailure')) {
    throw new Error('状態の変更は paused か lastFailure のどちらか1つだけです');
  }
  const current = readState(path);
  const next: AutoDeployState = { ...current, ...change };
  if (!validFailure(next.lastFailure)) throw new Error('記録する失敗の形が正しくありません');
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  const temporary = join(dirname(path), `.auto-deploy.${String(process.pid)}.tmp`);
  const fd = openSync(temporary, 'w', 0o600);
  try {
    writeSync(fd, `${JSON.stringify(next, null, 2)}\n`);
  } finally {
    closeSync(fd);
  }
  renameSync(temporary, path);
}

export type Lock = { pid: number; startedAt: string };
export type LockOptions = { pid: number; now: Date; bootTime: Date; isAlive: (pid: number) => boolean };
export type LockResult = { acquired: true; stale: boolean } | { acquired: false };

/** ロックの中身を返す。ないか、形が違えば undefined */
export function readLock(path: string): Lock | undefined {
  let value: unknown;
  try {
    value = JSON.parse(readFileSync(path, 'utf8'));
  } catch {
    return undefined;
  }
  if (!isObject(value)) return undefined;
  const { pid, startedAt } = value;
  if (typeof pid !== 'number' || !Number.isInteger(pid) || pid <= 0 || !isIsoTime(startedAt)) return undefined;
  return { pid, startedAt };
}

/**
 * 生きているロックか。Mac の起動より前に作られたもの(再起動の後の PID の使い回し。監査 L1)と、
 * PID のプロセスが生きていないものは古い
 */
export function isLockActive(lock: Lock, options: Pick<LockOptions, 'bootTime' | 'isAlive'>): boolean {
  return new Date(lock.startedAt).getTime() >= options.bootTime.getTime() && options.isAlive(lock.pid);
}

function createLock(path: string, lock: Lock): boolean {
  let fd: number;
  try {
    fd = openSync(path, 'wx', 0o600);
  } catch (error) {
    if (isObject(error) && error.code === 'EEXIST') return false;
    throw error;
  }
  try {
    writeSync(fd, JSON.stringify(lock));
  } finally {
    closeSync(fd);
  }
  return true;
}

export function acquireLock(path: string, options: LockOptions): LockResult {
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  const lock = { pid: options.pid, startedAt: options.now.toISOString() };
  if (createLock(path, lock)) return { acquired: true, stale: false };
  const existing = readLock(path);
  if (existing && isLockActive(existing, options)) return { acquired: false };
  rmSync(path, { force: true });
  // 消してから作るまでの間に、別の実行が先に作った場合は、そちらを優先する
  return createLock(path, lock) ? { acquired: true, stale: true } : { acquired: false };
}

/** 自分(pid)のロックだけを消す。別の実行が古いロックとして置き換えた後のロックは消さない */
export function releaseLock(path: string, pid: number): void {
  if (readLock(path)?.pid === pid) rmSync(path, { force: true });
}

/** PID のプロセスが生きているか。ESRCH は生きていない、EPERM(別の利用者のプロセス)は生きているとみなす */
export function isAlive(pid: number, killFn: (pid: number, signal: number) => unknown): boolean {
  try {
    killFn(pid, 0);
    return true;
  } catch (error) {
    if (isObject(error) && error.code === 'ESRCH') return false;
    if (isObject(error) && error.code === 'EPERM') return true;
    throw error;
  }
}
