# Data Model: main へのマージ後の自動デプロイ

DB のスキーマは変えない。この機能が扱うのは、本番の Mac のファイルと、GitHub から取得する値だけである。

## デプロイ専用のチェックアウト

| 項目 | 内容 |
|---|---|
| 場所 | 運営者が選ぶ。既定 `~/diary-log-deploy`。開発用の作業ディレクトリの中や下に置かない |
| 作り方 | `git clone https://github.com/<owner>/<repo>.git`(認証なし) |
| ブランチ | ローカルの `main`(`origin/main` を追う) |
| `origin` の URL | `^https://github\.com/[A-Za-z0-9-]+/[A-Za-z0-9._-]+?(\.git)?$` に合うものだけを受け付ける。確認の最初(fetch の前)に検証し、合わなければ段階 `config` の失敗とする |
| 不変条件 | 確認と確認の間、`HEAD` は本番の版を指し、作業ツリーに未コミットの変更がない |

## 本番の版

- デプロイ専用のチェックアウトの `HEAD` のコミット(`git rev-parse HEAD`)。別のファイルに記録しない。
- 成功した更新でだけ進む。自動の更新が失敗したら、`git reset --keep` で更新の前の値に戻す。戻すのに失敗した場合は、段階 `rollback` を記録し、運営者が直すまで本番の版は「不確か」として扱う(下の「失敗の段階」)。

## main の先頭

- `git fetch origin main` の後の `git rev-parse refs/remotes/origin/main`。
- **検証**: `^[0-9a-f]{40}$`。合わなければ一時的な失敗ではなく、段階 `checkout` の失敗として扱う。

## CI の結果(取得して判定に使うだけ。保存しない)

GitHub の「ワークフローの実行の一覧」の応答から、次の項目だけを使う([contracts/github-ci-status.md](./contracts/github-ci-status.md))。

| 項目 | 型 | 検証 |
|---|---|---|
| `workflow_runs` | 配列 | 配列でなければ `invalid` |
| `workflow_runs[].head_sha` | 文字列 | 問い合わせた SHA と一致しなければ `invalid` |
| `workflow_runs[].status` | 文字列 | 文字列でなければ `invalid` |
| `workflow_runs[].conclusion` | 文字列または null | 文字列でも null でもなければ `invalid` |

判定の結果: `success` | `pending` | `failure` | `invalid`。規則は research.md §4。

## 自動デプロイの状態(`~/.config/diary-log/auto-deploy.json`)

権限 600。リポジトリに含めない。ファイルがない場合は、初期の状態(`{ "version": 1, "paused": false, "lastFailure": null }`)として扱う(初めての実行。仕様の動作として定義する)。

```json
{
  "version": 1,
  "paused": false,
  "lastFailure": {
    "commit": "<40桁の16進数>",
    "stage": "build",
    "at": "2026-12-05T09:00:00.000Z"
  }
}
```

| 項目 | 型 | 制約 |
|---|---|---|
| `version` | number | `1` だけを受け付ける |
| `paused` | boolean | 必須 |
| `lastFailure` | object または null | 必須 |
| `lastFailure.commit` | string | `^[0-9a-f]{40}$` |
| `lastFailure.stage` | string | 下の「失敗の段階」の値のいずれか。ただし `config` は記録しない |
| `lastFailure.at` | string | ISO 8601 の UTC(`Date.prototype.toISOString()` の形)。`new Date(at)` が有効な日時 |
| `lastFailure.failedStage` | string | `stage` が `rollback` のときだけ必須。戻す前に失敗した段階(`build`、`db`、`backup`、`migrate`、`restart`、`deploy` のいずれか)。それ以外の `stage` では、あってはならない |
| `lastFailure.previous` | string | `stage` が `rollback` のときだけ必須。戻すはずだった本番の版。`^[0-9a-f]{40}$`。それ以外の `stage` では、あってはならない |

- JSON として読めない、または上の制約に合わない場合は、既定値で置き換えずに段階 `config` の失敗とする(憲章 VIII)。
- 書き込みは `updateState(path, change)` だけで行う。書く直前にファイルを読み直し、`change` が変える1つの項目(`paused` か `lastFailure`)だけを適用し、同じディレクトリの一時のファイル(権限 600)に書いてから `rename` で置き換える。最初に読んだ値を書き戻さない(確認の途中にした `pause` を消さないため。research.md §15)。ディレクトリ `~/.config/diary-log` がなければ作る(権限 700)。
- 状態の遷移:

| 操作 | `paused` | `lastFailure` |
|---|---|---|
| `pause` | `true` | 変えない |
| `resume` | `false` | 変えない |
| 自動の更新が成功 | 変えない | `null` |
| 自動の更新が失敗(段階 `config`、`rollback` 以外) | 変えない | `{ commit, stage, at }` で置き換える |
| 失敗の後に戻すのに失敗 | 変えない | `{ commit, stage: 'rollback', failedStage, previous, at }` で置き換える |
| `retry` | 変えない | `null` にしてから、確認を1回実行する |

## ロック(`~/.config/diary-log/auto-deploy.lock`)

| 項目 | 内容 |
|---|---|
| 中身 | JSON `{ "pid": <正の整数>, "startedAt": "<ISO 8601>" }` |
| 作成 | `open(path, 'wx', 0o600)`。既にあれば、PID のプロセスが生きているかを確かめる |
| 古いロック | 中身が上の形でない、`startedAt` が Mac の起動の時刻(`Date.now() - os.uptime() * 1000`)より前、またはプロセスが生きていない(`process.kill(pid, 0)` が `ESRCH`。`EPERM` は生きているとみなす)なら、ログに `warning: removed stale lock` を書いて消し、作り直す |
| 解放 | 確認の終わり(成功、失敗、例外のすべて)に消す。中身の PID が自分のものの場合だけ消す(別の実行が古いロックとして置き換えた後のロックを消さない。レビューの提案2) |

## 失敗の段階

| 段階 | 意味 | 記録と通知 |
|---|---|---|
| `checkout` | `git rev-parse` の失敗や不正な値、`git merge --ff-only` の失敗 | する |
| `not-fast-forward` | 本番の版が main の先頭の祖先でない(履歴の書き換え) | する |
| `ci` | CI の結果の応答が `invalid`、または API の 4xx(403、429 を除く) | する |
| `docker` | 3分待っても `docker info` が成功しない | する |
| `clean` | デプロイ専用のチェックアウトに未コミットの変更がある | する |
| `build`、`db`、`backup`、`migrate`、`restart` | `private:deploy` が示した段階(既存の更新の手順の段階) | する |
| `deploy` | `private:deploy` が 0 以外で終わったが、段階の行がない、または子のプロセスを起動できない | する |
| `rollback` | 上の段階で失敗した後、`git reset --keep <previous>` に失敗した(`HEAD` が失敗したコミットのまま) | する。通知は「自動デプロイの後に版を戻せませんでした(<failedStage>、<SHA の先頭7文字>)」。記録がある間、確認は fetch も更新もしない |
| `config` | 状態のファイルが壊れている、または `origin` の URL が受け付けられない形 | 通知とログだけ(コミットに結び付けられず記録できないため、直すまで確認のたびに、つまり5分ごとに通知する) |

一時的な失敗(記録も通知もしない。ログに `transient: <理由>`): `git fetch` の失敗や時間切れ(60秒)、API に到達できない、API の時間切れ(30秒)、API の 403、429、5xx。

## 確認の結果(1回の確認が返す値)

| 結果 | 意味 | ログ | 終了コード |
|---|---|---|---|
| `paused` | 一時停止中 | `paused` | 0 |
| `busy` | 別の実行が動いている | `skipped: another run in progress` | 0 |
| `up-to-date` | main の先頭が本番の版と同じ | 書かない | 0 |
| `known-failure` | main の先頭が最後に失敗したコミットと同じ、または `rollback` の記録がある | 書かない | 0 |
| `ci-pending` | CI が実行中、または結果が見つからない | `waiting for CI: <SHA>` | 0 |
| `ci-failed` | CI が失敗した | `CI failed: <SHA>` | 0 |
| `transient` | 一時的な失敗 | `transient: <理由>` | 0 |
| `deployed` | 更新に成功した | `deployed <SHA>. backup before the update: <名前>` | 0 |
| `failed` | 上の表の段階で失敗した | `auto-deploy failed: <段階> <SHA>`(`rollback` は `auto-deploy failed: rollback after <failedStage> <SHA>`) | 1 |

ログの各行の先頭に ISO 8601 の時刻を付ける(005 の `backup.log` と同じ形)。ログに本番の設定の値、鍵、利用者のデータを書かない。

## 関係

```mermaid
flowchart TD
  A[launchd 5分ごと / ログイン時] --> A2{状態のファイルを読める?}
  A2 -- no --> X0
  A2 -- yes --> B{paused?}
  B -- yes --> Z0[paused]
  B -- no --> C{ロックを取れる?}
  C -- no --> Z1[busy]
  C -- yes --> R{lastFailure.stage == rollback?}
  R -- yes --> Z4
  R -- no --> C2{origin の URL は正しい形?}
  C2 -- no --> X0[failed: config]
  C2 -- yes --> D[git fetch origin main]
  D -- 失敗 --> Z2[transient]
  D --> E{main の先頭 == HEAD?}
  E -- yes --> Z3[up-to-date]
  E -- no --> F{== lastFailure.commit?}
  F -- yes --> Z4[known-failure]
  F -- no --> G{HEAD は祖先?}
  G -- no --> X1[failed: not-fast-forward]
  G -- yes --> H{CI の結果}
  H -- pending --> Z5[ci-pending]
  H -- failure --> Z6[ci-failed]
  H -- 到達できない --> Z2
  H -- invalid --> X2[failed: ci]
  H -- success --> I{docker info 最大3分}
  I -- no --> X3[failed: docker]
  I -- yes --> J{作業ツリーが clean?}
  J -- no --> X4[failed: clean]
  J -- yes --> K[git merge --ff-only]
  K --> L[node scripts/private/deploy.ts]
  L -- 0 --> Z7[deployed: lastFailure = null]
  L -- 1 --> X5{git reset --keep 前の HEAD}
  X5 -- 成功 --> X6[failed: 段階]
  X5 -- 失敗 --> X7[failed: rollback]
```
