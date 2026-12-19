// 運用のスクリプトから外部のコマンドを実行する。出力はそのまま端末(または launchd のログ)へ流す
import { spawn } from 'node:child_process';
import { homedir } from 'node:os';
import { statSync } from 'node:fs';
import { envFilePath } from './env.ts';

/**
 * コマンドを実行し、終了コードを返す。シグナルで終了した場合や起動できなかった場合は 1 とする。
 * stdio に 'ignore' を渡すと、出力を捨てる(docker info で Docker が使えるかを確かめるだけの場合など)
 */
export function run(
  command: string,
  args: string[],
  env: Record<string, string> = {},
  stdio: 'inherit' | 'ignore' = 'inherit',
): Promise<number> {
  return new Promise((resolve) => {
    const child = spawn(command, args, { stdio, env: { ...process.env, ...env } });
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

export type CaptureOptions = {
  cwd?: string;
  env?: Record<string, string>;
  timeoutMs?: number;
  /** false なら標準出力を親に流さない(値を取り出すだけの git の問い合わせ。標準エラーは常に流す) */
  echo?: boolean;
  /**
   * 渡すと、子の標準出力(echo が false でなければ)と標準エラー、起動に失敗した説明が、親の標準出力と標準エラーの
   * 代わりにここへ渡る(公開されるログに出さず、Mac のログにだけ書くため。007 の FR-021)
   */
  output?: (chunk: string) => void;
};
export type CaptureResult = { code: number; stdout: string; timedOut: boolean };

/**
 * コマンドを実行し、標準出力を文字列で受け取りながら、標準出力と標準エラーをそのまま親にも流す
 * (自動デプロイの git と private:deploy。出力は launchd のログに残る)。
 * 時間切れ、シグナルでの終了、起動の失敗は code 1 とする
 */
export function runCapture(command: string, args: string[], options: CaptureOptions = {}): Promise<CaptureResult> {
  return new Promise((resolve) => {
    const child = spawn(command, args, {
      cwd: options.cwd,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, ...options.env },
    });
    let stdout = '';
    let timedOut = false;
    let settled = false;
    const timers: NodeJS.Timeout[] = [];
    const finish = (result: CaptureResult) => {
      if (settled) return;
      settled = true;
      for (const timer of timers) clearTimeout(timer);
      resolve(result);
    };
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (chunk: string) => {
      stdout += chunk;
      if (options.echo === false) return;
      if (options.output) options.output(chunk);
      else process.stdout.write(chunk);
    });
    child.stderr.on('data', (chunk: Buffer) => {
      if (options.output) options.output(chunk.toString('utf8'));
      else process.stderr.write(chunk);
    });
    if (options.timeoutMs !== undefined) {
      timers.push(
        setTimeout(() => {
          timedOut = true;
          child.kill('SIGTERM');
          // SIGTERM で終わらない子は、少し待ってから強制的に止める
          timers.push(setTimeout(() => child.kill('SIGKILL'), 5_000));
        }, options.timeoutMs),
      );
    }
    child.on('error', (error) => {
      const description = `${command} を起動できませんでした: ${error.message}\n`;
      if (options.output) options.output(description);
      else process.stderr.write(description);
      finish({ code: 1, stdout: '', timedOut: false });
    });
    child.on('close', (code) => {
      finish({ code: timedOut ? 1 : (code ?? 1), stdout, timedOut });
    });
  });
}

/**
 * macOS の通知を出す(バックアップと自動デプロイで共有する)。文言は固定の文字列と検証した値だけで組み立て、
 * 外部から来た値を入れない(AppleScript の文字列に入るため)
 */
export async function notify(message: string): Promise<void> {
  const code = await run('osascript', ['-e', `display notification "${message}" with title "diary-log"`]);
  if (code !== 0) process.stderr.write('macOS の通知を出せませんでした\n');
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
