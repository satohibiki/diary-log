// main の先頭のコミットについて、CI(ci.yml の push の実行)の結果を GitHub に認証なしで問い合わせる
// (contracts/github-ci-status.md、research.md §4)。認証の情報(Authorization、トークン)は送らない

/** git のコミットの SHA の形(40桁の小文字の16進数)。ほかのモジュールもこれを使う(憲章 VII) */
export const SHA_PATTERN = /^[0-9a-f]{40}$/;

export type Repo = { owner: string; repo: string };
export type CiResult = 'success' | 'pending' | 'failure' | 'invalid' | 'transient';
export type WorkflowRun = { head_sha: string; status: string; conclusion: string | null };
export type FetchFn = (url: string, init: RequestInit) => Promise<Response>;

const REPO_URL = /^https:\/\/github\.com\/([A-Za-z0-9-]+)\/([A-Za-z0-9._-]+?)(?:\.git)?$/;

/** デプロイ専用のチェックアウトの origin の URL を解釈する。認証なしの HTTPS の GitHub の URL だけを受け付ける */
export function parseRepoUrl(url: string): Repo | undefined {
  const match = REPO_URL.exec(url);
  if (!match?.[1] || !match[2]) return undefined;
  return { owner: match[1], repo: match[2] };
}

/** 実行の一覧から CI の結果を判定する(contracts の「判定」の規則 1〜5) */
export function ciResult(runs: WorkflowRun[], sha: string): Exclude<CiResult, 'transient'> {
  if (runs.some((run) => run.head_sha !== sha)) return 'invalid';
  if (runs.length === 0) return 'pending';
  if (runs.some((run) => run.status !== 'completed')) return 'pending';
  if (runs.every((run) => run.conclusion === 'success')) return 'success';
  return 'failure';
}

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;

/** 応答の本文から使う項目だけを取り出す。形が違えば undefined(ほかの項目は読まない) */
function parseRuns(body: unknown): WorkflowRun[] | undefined {
  if (!isObject(body) || !Array.isArray(body.workflow_runs)) return undefined;
  const runs: WorkflowRun[] = [];
  for (const run of body.workflow_runs as unknown[]) {
    if (!isObject(run)) return undefined;
    const { head_sha, status, conclusion } = run;
    if (typeof head_sha !== 'string' || typeof status !== 'string') return undefined;
    if (typeof conclusion !== 'string' && conclusion !== null) return undefined;
    runs.push({ head_sha, status, conclusion });
  }
  return runs;
}

export async function fetchCiResult(repo: Repo, sha: string, fetchFn: FetchFn): Promise<CiResult> {
  if (!SHA_PATTERN.test(sha)) throw new Error('CI の結果を問い合わせる SHA の形が正しくありません');
  const url =
    `https://api.github.com/repos/${encodeURIComponent(repo.owner)}/${encodeURIComponent(repo.repo)}` +
    `/actions/workflows/ci.yml/runs?head_sha=${sha}&event=push&branch=main&per_page=100`;
  let response: Response;
  let body: unknown;
  try {
    response = await fetchFn(url, {
      headers: {
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
        'User-Agent': 'diary-log-auto-deploy',
      },
      signal: AbortSignal.timeout(30_000),
    });
    // 403 と 429 は認証なしの上限の超過、5xx は GitHub の障害
    if (response.status === 403 || response.status === 429 || response.status >= 500) return 'transient';
    if (response.status !== 200) return 'invalid';
    const text = await response.text();
    try {
      body = JSON.parse(text);
    } catch {
      return 'invalid';
    }
  } catch {
    // ネットワークのエラーと時間切れ(本文の受信中を含む)
    return 'transient';
  }
  const runs = parseRuns(body);
  return runs ? ciResult(runs, sha) : 'invalid';
}
