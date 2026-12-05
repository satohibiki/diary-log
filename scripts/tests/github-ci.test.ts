import { describe, expect, it, vi } from 'vitest';
import { ciResult, fetchCiResult, parseRepoUrl, SHA_PATTERN } from '../private/github-ci.ts';

const SHA = 'a'.repeat(40);
const OTHER = 'b'.repeat(40);
const REPO = { owner: 'o', repo: 'r' };

const run = (status: string, conclusion: string | null, head_sha = SHA) => ({ head_sha, status, conclusion });

describe('parseRepoUrl', () => {
  it.each(['https://github.com/o/r', 'https://github.com/o/r.git'])('accepts %s', (url) => {
    expect(parseRepoUrl(url)).toEqual(REPO);
  });

  it('keeps dots, dashes and underscores in the repository name', () => {
    expect(parseRepoUrl('https://github.com/my-org/diary.log_2.git')).toEqual({ owner: 'my-org', repo: 'diary.log_2' });
  });

  it.each([
    'git@github.com:o/r.git',
    'https://token@github.com/o/r.git',
    'https://example.com/o/r',
    'http://github.com/o/r',
    'https://github.com/o/r/extra',
    'https://github.com/o',
    '',
  ])('rejects %s', (url) => {
    expect(parseRepoUrl(url)).toBeUndefined();
  });
});

describe('SHA_PATTERN', () => {
  it('accepts only 40 lowercase hexadecimal characters', () => {
    expect(SHA_PATTERN.test(SHA)).toBe(true);
    expect(SHA_PATTERN.test('A'.repeat(40))).toBe(false);
    expect(SHA_PATTERN.test('a'.repeat(39))).toBe(false);
    expect(SHA_PATTERN.test(`${SHA}\n`)).toBe(false);
  });
});

describe('ciResult', () => {
  it.each([
    ['no runs', [], 'pending'],
    ['a run in progress', [run('in_progress', null)], 'pending'],
    ['a successful run', [run('completed', 'success')], 'success'],
    ['a success and a failure', [run('completed', 'success'), run('completed', 'failure')], 'failure'],
    ['a cancelled run', [run('completed', 'cancelled')], 'failure'],
    ['a success and a queued run', [run('completed', 'success'), run('queued', null)], 'pending'],
    ['a run for another commit', [run('completed', 'success', OTHER)], 'invalid'],
    ['a run for another commit among pending runs', [run('queued', null), run('completed', 'success', OTHER)], 'invalid'],
  ] as const)('%s → %s', (_label, runs, expected) => {
    expect(ciResult([...runs], SHA)).toBe(expected);
  });
});

function response(status: number, body: unknown) {
  return new Response(typeof body === 'string' ? body : JSON.stringify(body), { status });
}

describe('fetchCiResult', () => {
  it('asks GitHub without credentials for the push runs of ci.yml on main', async () => {
    const fetchFn = vi.fn((_url: string, _init: RequestInit) =>
      Promise.resolve(response(200, { workflow_runs: [run('completed', 'success')], total_count: 1 })),
    );
    await expect(fetchCiResult(REPO, SHA, fetchFn)).resolves.toBe('success');
    expect(fetchFn).toHaveBeenCalledTimes(1);
    const [url, init] = fetchFn.mock.calls[0] ?? [];
    expect(url).toBe(
      `https://api.github.com/repos/o/r/actions/workflows/ci.yml/runs?head_sha=${SHA}&event=push&branch=main&per_page=100`,
    );
    const headers = new Headers(init?.headers);
    expect(headers.has('authorization')).toBe(false);
    expect(headers.get('accept')).toBe('application/vnd.github+json');
    expect(headers.get('x-github-api-version')).toBe('2022-11-28');
    expect(headers.get('user-agent')).toBe('diary-log-auto-deploy');
    expect(init?.signal).toBeInstanceOf(AbortSignal);
  });

  it.each([
    ['pending', { workflow_runs: [] }],
    ['failure', { workflow_runs: [run('completed', 'failure')] }],
  ] as const)('returns %s from the runs', async (expected, body) => {
    await expect(fetchCiResult(REPO, SHA, () => Promise.resolve(response(200, body)))).resolves.toBe(expected);
  });

  it.each([403, 429, 500, 503])('treats status %i as transient', async (status) => {
    await expect(fetchCiResult(REPO, SHA, () => Promise.resolve(response(status, {})))).resolves.toBe('transient');
  });

  it('treats a network error or a time-out as transient', async () => {
    await expect(fetchCiResult(REPO, SHA, () => Promise.reject(new TypeError('fetch failed')))).resolves.toBe('transient');
    await expect(
      fetchCiResult(REPO, SHA, () => Promise.reject(new DOMException('timed out', 'TimeoutError'))),
    ).resolves.toBe('transient');
  });

  it('treats 404 as invalid', async () => {
    await expect(fetchCiResult(REPO, SHA, () => Promise.resolve(response(404, {})))).resolves.toBe('invalid');
  });

  it.each([
    ['not JSON', 'not json'],
    ['without workflow_runs', {}],
    ['with workflow_runs that is not an array', { workflow_runs: {} }],
    ['with a numeric status', { workflow_runs: [{ head_sha: SHA, status: 1, conclusion: null }] }],
    ['with a numeric conclusion', { workflow_runs: [{ head_sha: SHA, status: 'completed', conclusion: 1 }] }],
    ['with a missing head_sha', { workflow_runs: [{ status: 'completed', conclusion: 'success' }] }],
    ['with a run that is not an object', { workflow_runs: [null] }],
  ])('treats a response %s as invalid', async (_label, body) => {
    await expect(fetchCiResult(REPO, SHA, () => Promise.resolve(response(200, body)))).resolves.toBe('invalid');
  });

  it('throws without asking when the SHA is not 40 hexadecimal characters', async () => {
    const fetchFn = vi.fn(() => Promise.resolve(response(200, { workflow_runs: [] })));
    await expect(fetchCiResult(REPO, 'main', fetchFn)).rejects.toThrow();
    await expect(fetchCiResult(REPO, `${SHA}&x=1`, fetchFn)).rejects.toThrow();
    expect(fetchFn).not.toHaveBeenCalled();
  });
});
