# Contract: 自動デプロイのコマンド `private:auto-deploy`

デプロイ専用のチェックアウトのディレクトリで実行する。`package.json` の `"private:auto-deploy": "node scripts/private/auto-deploy.ts"`。

2026-12-19 に方式 B に合わせて改めた。引数なしの定期の確認と launchd のジョブ `com.diary-log.auto-deploy` は廃止し、サブコマンド `job` を加え、`resume` が確認を行うようにした。

| 呼び方 | 動作 | 終了コード |
|---|---|---|
| `node scripts/private/auto-deploy.ts job` | **デプロイのワークフローのジョブだけが実行する**。ジョブの入力から対象のコミットを読み、確認を1回行う(data-model.md の「関係」の図)。標準出力には要約の1行だけを出す([deploy-workflow.md](./deploy-workflow.md)) | 下の「確認の終了コード」 |
| `npm run private:auto-deploy -- status` | 状態を表示する。ネットワークにつながず、ロックも取らない | 0。状態のファイルが壊れていれば 1 |
| `npm run private:auto-deploy -- pause` | 一時停止する(`paused` だけを読み直して書く)。実行中の更新は止めないが、その結果の書き込みで一時停止は消えない | 0。状態のファイルが壊れていれば 1 |
| `npm run private:auto-deploy -- resume` | 再開する(`paused: false`)。続けて、CI に成功した main の先頭を対象に確認を1回行い、本番の版と異なれば更新する(FR-009、US4-2) | 確認と同じ。状態のファイルが壊れていれば 1 |
| `npm run private:auto-deploy -- retry` | 最後の失敗の記録を消し(`rollback` は `HEAD` が `previous` と同じ場合だけ)、main の先頭を対象に確認を1回行う。一時停止中なら記録だけ消して `paused` | 確認と同じ |
| 上以外の引数(引数なしを含む) | 使い方を標準エラーに出す | 2 |

引数は上の5つの形だけを受け付ける(外部から入る値の検証。憲章 I)。`job` を端末から実行すると、ジョブの入力がないため `config` の失敗になる。

## `job` のジョブの入力と環境

- 読む環境変数: `GITHUB_EVENT_PATH`(`workflow_run.head_sha`)、`GITHUB_RUN_ATTEMPT`、`GITHUB_RUN_ID`。形は data-model.md の「ジョブの入力」。
- 読み終えたら、`GITHUB_`、`ACTIONS_`、`RUNNER_` で始まる環境変数を自分のプロセスの環境から消す。以降に起動する `git`、`docker`、`deploy.ts` に渡らない(research.md §13)。
- ロックが取れなければ、15秒ごとに最大60分待つ。
- 試行2回目以上で、対象のコミットが最後に失敗したコミットと同じなら、`retry` と同じ規則で記録を消してから判定する(research.md §11)。

## 確認の終了コード

- 0: `paused`、`busy`、`superseded`、`up-to-date`、`known-failure`、`ci-pending`、`ci-failed`、`deployed`
- 1: `failed`(段階は data-model.md の「失敗の段階」)

## `status` の出力

```text
auto-deploy: enabled                 # または paused
running: no                          # 古くないロックがあれば yes (since <ISO 8601>, pid <PID>)
production: <SHA の先頭12文字> <コミットの件名>   # rollback の記録があれば uncertain (rollback failed; expected <previous の先頭12文字>)
main (last fetched): <SHA の先頭12文字>         # refs/remotes/origin/main。fetch はしない
last failure: none                   # または <SHA の先頭12文字> <段階> at <ISO 8601>
state file: ~/.config/diary-log/auto-deploy.json
log: ~/Library/Logs/diary-log/auto-deploy.log
guard log: ~/Library/Logs/diary-log/runner-guard.log
```

## ログ

- 場所: `~/Library/Logs/diary-log/auto-deploy.log`(ディレクトリがなければ作る)。
- 各行: `<ISO 8601> <メッセージ>`。メッセージは data-model.md の「確認の結果」の表の形。`job` は `run=<GITHUB_RUN_ID> attempt=<n>` を加える。
- `job` では、git と `private:deploy` の子プロセスの標準出力と標準エラーを、このログにだけ流す(`runCapture` の `output`)。標準出力(公開される)には流さない。
- `status`、`pause`、`resume`、`retry` を端末から実行した場合(標準出力が TTY)は、メッセージと子の出力を端末にも出す(既存の動作)。
- 書かないもの: 本番の設定の値、鍵、利用者のデータ、GitHub の API の応答の本文、例外のメッセージ(名前だけ)。

## 通知

- macOS の通知だけを使う(`process.ts` の `notify`)。外部のサービスに送らない。
- 文言: `自動デプロイに失敗しました(<段階>、<SHA の先頭7文字>)`。`rollback` は `自動デプロイの後に版を戻せませんでした(<failedStage>、<SHA の先頭7文字>)`。`config` は `自動デプロイの設定を確かめてください(config)`。
- ガードの拒否の通知は [runner-guard.md](./runner-guard.md)。
- 段階 `backup` の失敗では、既存のバックアップの処理が別に `バックアップに失敗しました(<段階>)` を通知する(既存の動作、SC-004)。
- 同じコミットについての通知は1回だけ。試行1回目で `known-failure` のときと、再実行で `rollback` を消せなかったときは通知しない。

## git の実行(引き継ぎ)

自動デプロイが実行するすべての `git` は `gitInvocation` の形にする(FR-011、ADR-0011)。環境変数 `GIT_CONFIG_GLOBAL=/dev/null`、`GIT_CONFIG_NOSYSTEM=1`、`GIT_ASKPASS=`、`SSH_ASKPASS=`、`GIT_TERMINAL_PROMPT=0`、引数の先頭 `-c credential.helper= -c core.askPass=`、カレントディレクトリはデプロイ専用のチェックアウト。`private:deploy` の子のプロセスには git の環境変数を渡さない。

## 手順の順番(復元、手での更新)

`pause` → `status` で `running: no` になるまで待つ → 復元や手での更新 → `resume`(再開と同時に、必要なら最新に更新される)。

## 既存のコマンドとの関係

- `npm run private:deploy` の動作、出力、終了コードは変えない。出力の `deployed. backup before the update: <名前>` と `deploy failed: <段階>` の行を自動デプロイが解釈する(`deploy.ts` の `parseDeployOutput`)。
- 手での更新(デプロイ専用のチェックアウトで `git pull --ff-only && npm run private:deploy`)は、これまでどおり使える(FR-015)。
- 廃止: launchd のジョブ `com.diary-log.auto-deploy`。既に登録している場合は `launchctl bootout gui/$(id -u)/com.diary-log.auto-deploy` で解除し、`~/Library/LaunchAgents/com.diary-log.auto-deploy.plist` を消す(手順書)。
