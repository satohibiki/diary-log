// 運用のスクリプトから外部のコマンドを実行する。出力はそのまま端末(または launchd のログ)へ流す
import { spawn } from 'node:child_process';
import { homedir } from 'node:os';
import { statSync } from 'node:fs';
import { envFilePath } from './env.ts';

/** コマンドを実行し、終了コードを返す。シグナルで終了した場合や起動できなかった場合は 1 とする */
export function run(command: string, args: string[], env: Record<string, string> = {}): Promise<number> {
  return new Promise((resolve) => {
    const child = spawn(command, args, { stdio: 'inherit', env: { ...process.env, ...env } });
    child.on('error', (error) => {
      process.stderr.write(`${command} を起動できませんでした: ${error.message}\n`);
      resolve(1);
    });
    child.on('exit', (code) => {
      resolve(code ?? 1);
    });
  });
}

/** コマンドを実行し、標準出力を文字列で返す(一覧の取得など、出力を使う場合) */
export function output(command: string, args: string[]): Promise<{ code: number; stdout: string }> {
  return new Promise((resolve) => {
    const child = spawn(command, args, { stdio: ['ignore', 'pipe', 'inherit'] });
    let stdout = '';
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (chunk: string) => {
      stdout += chunk;
    });
    child.on('error', (error) => {
      process.stderr.write(`${command} を起動できませんでした: ${error.message}\n`);
      resolve({ code: 1, stdout: '' });
    });
    child.on('close', (code) => {
      resolve({ code: code ?? 1, stdout });
    });
  });
}

export type PipeStep = { command: string; args: string[]; env?: Record<string, string> };

/**
 * コマンドを標準入出力でつないで実行し、すべての終了コードを返す(シグナルでの終了や起動の失敗は null)。
 * 最後のコマンドだけでなく、途中のコマンドの失敗も呼び出し元が判定できるようにする(research.md §10)
 */
export function pipe(steps: PipeStep[]): Promise<(number | null)[]> {
  const children = steps.map((step, i) =>
    spawn(step.command, step.args, {
      stdio: [i === 0 ? 'ignore' : 'pipe', i === steps.length - 1 ? 'inherit' : 'pipe', 'inherit'],
      env: { ...process.env, ...step.env },
    }),
  );
  children.forEach((child, i) => {
    const next = children[i + 1];
    if (!next?.stdin || !child.stdout) return;
    // 後ろのコマンドが先に終了した場合の EPIPE は、終了コードで失敗として扱う
    next.stdin.on('error', () => undefined);
    child.stdout.pipe(next.stdin);
  });
  return Promise.all(
    children.map(
      (child, i) =>
        new Promise<number | null>((resolve) => {
          child.on('error', (error) => {
            process.stderr.write(`${String(steps[i]?.command)} を起動できませんでした: ${error.message}\n`);
            resolve(null);
          });
          child.on('close', (code) => {
            resolve(code);
          });
        }),
    ),
  );
}

export const docker = (args: string[], env: Record<string, string>) => run('docker', args, env);

export const defaultEnvFile = () => envFilePath(process.env, homedir());

export const stat = (path: string) => statSync(path);
