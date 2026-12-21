import { tmpdir } from 'node:os';
import { realpathSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { runCapture } from '../private/process.ts';

// 実際の子のプロセス(Node 自身)で確かめる(監査 H3)
const node = process.execPath;

function spyOutput() {
  const out = vi.spyOn(process.stdout, 'write').mockImplementation(() => true);
  const err = vi.spyOn(process.stderr, 'write').mockImplementation(() => true);
  const text = (spy: typeof out) => spy.mock.calls.map((call) => String(call[0])).join('');
  return { stdout: () => text(out), stderr: () => text(err) };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('runCapture', () => {
  it('returns the standard output and also streams it to the parent', async () => {
    const spy = spyOutput();
    const result = await runCapture(node, ['-e', 'console.log("line 1"); console.log("line 2")']);
    expect(result).toEqual({ code: 0, stdout: 'line 1\nline 2\n', timedOut: false });
    expect(spy.stdout()).toContain('line 1\nline 2\n');
  });

  it('does not stream the standard output when echo is false (git queries every 5 minutes)', async () => {
    const spy = spyOutput();
    const result = await runCapture(node, ['-e', 'console.log("quiet")'], { echo: false });
    expect(result.stdout).toBe('quiet\n');
    expect(spy.stdout()).not.toContain('quiet');
  });

  it('streams the standard error to the parent without capturing it', async () => {
    const spy = spyOutput();
    const result = await runCapture(node, ['-e', 'console.error("problem")']);
    expect(result.stdout).toBe('');
    expect(spy.stderr()).toContain('problem');
    expect(spy.stdout()).not.toContain('problem');
  });

  it.each([0, 3])('returns the exit code %i as it is', async (code) => {
    spyOutput();
    const result = await runCapture(node, ['-e', `process.exit(${String(code)})`]);
    expect(result).toEqual({ code, stdout: '', timedOut: false });
  });

  it('stops a child that runs past the time limit and reports code 1', async () => {
    spyOutput();
    const started = Date.now();
    const result = await runCapture(node, ['-e', 'setTimeout(() => {}, 30_000)'], { timeoutMs: 200 });
    expect(result).toEqual({ code: 1, stdout: '', timedOut: true });
    expect(Date.now() - started).toBeLessThan(10_000);
  });

  it('reports code 1 for a child that ended with a signal', async () => {
    spyOutput();
    const result = await runCapture(node, ['-e', 'process.kill(process.pid, "SIGTERM")']);
    expect(result).toEqual({ code: 1, stdout: '', timedOut: false });
  });

  it('reports code 1 instead of throwing when the command cannot be started', async () => {
    const spy = spyOutput();
    const result = await runCapture('diary-log-command-that-does-not-exist', []);
    expect(result).toEqual({ code: 1, stdout: '', timedOut: false });
    expect(spy.stderr()).toContain('diary-log-command-that-does-not-exist を起動できませんでした');
  });

  it('passes the working directory and environment variables to the child', async () => {
    spyOutput();
    const dir = realpathSync(tmpdir());
    const result = await runCapture(
      node,
      ['-e', 'console.log(process.cwd()); console.log(process.env.DIARY_TEST_VALUE)'],
      { cwd: dir, env: { DIARY_TEST_VALUE: 'passed' } },
    );
    expect(result.stdout).toBe(`${dir}\npassed\n`);
  });
  describe('output (the destination of the child output, FR-021)', () => {
    it('sends both the standard output and the standard error to output and nothing to the parent', async () => {
      const spy = spyOutput();
      const chunks: string[] = [];
      const result = await runCapture(node, ['-e', 'console.log("to stdout"); console.error("to stderr")'], {
        output: (chunk) => chunks.push(chunk),
      });
      expect(result).toEqual({ code: 0, stdout: 'to stdout\n', timedOut: false });
      expect(chunks.join('')).toContain('to stdout\n');
      expect(chunks.join('')).toContain('to stderr\n');
      expect(spy.stdout()).toBe('');
      expect(spy.stderr()).toBe('');
    });

    it('does not pass the standard output when echo is false, but still passes the standard error', async () => {
      const spy = spyOutput();
      const chunks: string[] = [];
      const result = await runCapture(node, ['-e', 'console.log("quiet"); console.error("problem")'], {
        echo: false,
        output: (chunk) => chunks.push(chunk),
      });
      expect(result.stdout).toBe('quiet\n');
      expect(chunks.join('')).toBe('problem\n');
      expect(spy.stdout()).toBe('');
      expect(spy.stderr()).toBe('');
    });

    it('passes the description of a failure to start the command to output as well', async () => {
      const spy = spyOutput();
      const chunks: string[] = [];
      const result = await runCapture('diary-log-command-that-does-not-exist', [], {
        output: (chunk) => chunks.push(chunk),
      });
      expect(result).toEqual({ code: 1, stdout: '', timedOut: false });
      expect(chunks.join('')).toContain('diary-log-command-that-does-not-exist を起動できませんでした');
      expect(spy.stderr()).toBe('');
    });
  });
});
