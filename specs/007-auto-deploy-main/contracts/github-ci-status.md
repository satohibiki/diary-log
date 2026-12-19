# Contract: GitHub の CI の結果の取得と判定

`scripts/private/github-ci.ts` が実装する。認証の情報(`Authorization` のヘッダー、トークン)を送らない。

## リポジトリの特定

- 入力: デプロイ専用のチェックアウトの `git remote get-url origin` の値。
- 受け付ける形: `^https://github\.com/([A-Za-z0-9-]+)/([A-Za-z0-9._-]+?)(?:\.git)?$`。
- 出力: `{ owner, repo }`。合わない形(SSH の URL、ほかのホスト、認証情報を含む URL など)は段階 `config` の失敗。

## 要求

```http
GET https://api.github.com/repos/{owner}/{repo}/actions/workflows/ci.yml/runs?head_sha={sha}&event=push&branch=main&per_page=100
Accept: application/vnd.github+json
X-GitHub-Api-Version: 2022-11-28
User-Agent: diary-log-auto-deploy
```

- `{sha}` は `^[0-9a-f]{40}$` に合うものだけを入れる。
- 時間切れ: 30秒(`AbortSignal.timeout(30_000)`)。
- 呼ぶのは、確認の対象のコミットが main の先頭で、本番の版とも最後に失敗したコミットとも異なり、早送りできる場合だけ。確認はデプロイのジョブ、`resume`、`retry` のときだけ行い、定期的には呼ばない(SC-008)。
- 2026-12-19(方式 B): 結果 `transient` は、自動デプロイの側で段階 `network` の失敗(記録と通知)として扱う(FR-013、research.md §12)。このファイルの判定の規則は変えない。

## 応答の扱い

| 応答 | 結果 |
|---|---|
| ネットワークのエラー、時間切れ | `transient` |
| 403、429、500〜599 | `transient`(認証なしの上限の超過を含む) |
| 200 以外のその他(404 など) | `invalid`(段階 `ci` の失敗) |
| 200 で JSON として読めない、または下の形に合わない | `invalid` |
| 200 で形が正しい | 下の判定 |

使う項目と形(ほかの項目は読まない):

```ts
type Response = {
  workflow_runs: { head_sha: string; status: string; conclusion: string | null }[];
};
```

## 判定(`ciResult(runs, sha)`)

1. いずれかの実行の `head_sha` が `sha` と異なる → `invalid`
2. 実行が0件 → `pending`
3. いずれかの `status` が `completed` でない → `pending`
4. すべての `conclusion` が `success` → `success`
5. それ以外 → `failure`

## 単体テストで確かめる例

| 入力 | 結果 |
|---|---|
| 実行 0件 | `pending` |
| `[{status: in_progress, conclusion: null}]` | `pending` |
| `[{status: completed, conclusion: success}]` | `success` |
| `[{completed, success}, {completed, failure}]` | `failure` |
| `[{completed, cancelled}]` | `failure` |
| `[{completed, success}, {queued, null}]` | `pending` |
| `head_sha` が別の SHA | `invalid` |
| `workflow_runs` がない、`status` が数値 | `invalid` |
| 403、429、503、`fetch` の reject | `transient` |
| 404 | `invalid` |
| `git@github.com:o/r.git`、`https://token@github.com/o/r.git`、`https://example.com/o/r` | URL の検証で拒否 |
