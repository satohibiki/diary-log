# Contract: 運営者のコマンド `npm run private:auto-deploy`

デプロイ専用のチェックアウトのディレクトリで実行する。`package.json` の `"private:auto-deploy": "node scripts/private/auto-deploy.ts"`。

| 呼び方 | 動作 | 終了コード |
|---|---|---|
| `npm run private:auto-deploy` | 確認を1回行う(launchd が実行する)。流れは [data-model.md](../data-model.md) の「関係」の図 | 下の「確認の終了コード」 |
| `npm run private:auto-deploy -- status` | 状態を表示する。ネットワークにつながず、ロックも取らない | 0。状態のファイルが壊れていれば 1 |
| `npm run private:auto-deploy -- pause` | 一時停止する(`paused: true`。ファイルを読み直して `paused` だけを変える)。実行中の更新は止めないが、その更新の結果の書き込みで一時停止は消えない。止めた後に `status` で `running: no` を待つ | 0。状態のファイルが壊れていれば 1 |
| `npm run private:auto-deploy -- resume` | 再開する(`paused: false`)。すぐには確認しない(次の定期の確認で反映する) | 0。状態のファイルが壊れていれば 1 |
| `npm run private:auto-deploy -- retry` | 最後の失敗の記録(`rollback` を含む)を消し、確認を1回行う。一時停止中なら、記録だけ消して `paused` と表示する | 確認と同じ |
| 上以外の引数 | 使い方を標準エラーに出す | 2 |

引数は上の5つの形だけを受け付ける(外部から入る値の検証。憲章 I)。

## 確認の終了コード

- 0: `paused`、`busy`、`up-to-date`、`known-failure`、`ci-pending`、`ci-failed`、`transient`、`deployed`
- 1: `failed`(段階は data-model.md の「失敗の段階」)

## `status` の出力

```text
auto-deploy: enabled                 # または paused
running: no                          # 古くないロックがあれば yes (since <ISO 8601>, pid <PID>)
production: <SHA の先頭12文字> <コミットの件名>   # デプロイ専用のチェックアウトの HEAD
                                     # rollback の記録があれば: uncertain (rollback failed; expected <previous の先頭12文字>)
main (last fetched): <SHA の先頭12文字>         # refs/remotes/origin/main。fetch はしない
last failure: none                   # または <SHA の先頭12文字> <段階> at <ISO 8601>(rollback は rollback after <failedStage>)
state file: ~/.config/diary-log/auto-deploy.json
log: ~/Library/Logs/diary-log/auto-deploy.log
```

状態のファイルが壊れている場合は、`state file is invalid: <パス>` と、直し方(手順書の節)を標準エラーに出して 1 で終わる。

## ログ

- 場所: `~/Library/Logs/diary-log/auto-deploy.log`(ディレクトリがなければ作る)。
- 各行: `<ISO 8601> <メッセージ>`。メッセージは data-model.md の「確認の結果」の表の形。
- `private:deploy` の子プロセスの標準出力と標準エラーも、同じログに流す(launchd の `StandardOutPath` と `StandardErrorPath` も同じファイル)。
- 端末から実行した場合(標準出力が TTY)は、メッセージを標準出力にも出す。
- 書かないもの: 本番の設定の値、鍵、利用者のデータ、GitHub の API の応答の本文。

## 通知

- macOS の通知だけを使う(`osascript -e 'display notification "<文言>" with title "diary-log"'`)。外部のサービスに送らない。
- 文言: `自動デプロイに失敗しました(<段階>、<SHA の先頭7文字>)`。段階 `rollback` では `自動デプロイの後に版を戻せませんでした(<failedStage>、<SHA の先頭7文字>)`。段階 `config` では `自動デプロイの設定を確かめてください(config)`。
- 段階 `backup` の失敗では、既存の更新の手順のバックアップの処理が、別に `バックアップに失敗しました(<段階>)` を通知する(既存の動作)。
- 同じコミットについての通知は1回だけ(spec の SC-004)。`config` は直すまで確認のたびに(5分ごと、1時間に12回)通知する。手順書にこのことを書く。

## git の実行

自動デプロイが実行するすべての `git` は、次の形にする(FR-011。research.md §3)。

- 環境変数: `GIT_CONFIG_GLOBAL=/dev/null`、`GIT_CONFIG_NOSYSTEM=1`(運営者のグローバルとシステムの設定を読まない。`url.*.insteadOf` による SSH への書き換えを防ぐ)。
- 環境変数: `GIT_ASKPASS=`、`SSH_ASKPASS=`(空)、`GIT_TERMINAL_PROMPT=0`(親のシェル、たとえば VS Code のターミナルから継承した askpass で、書き込みの権限を持つ開発用の認証情報が送られるのを防ぐ。認証を求められたら入力を求めずに失敗する。レビューの必須の指摘)。
- 引数の先頭: `-c credential.helper= -c core.askPass=`(デプロイ専用のチェックアウトのリポジトリの設定にあっても使わない)。
- カレントディレクトリ: デプロイ専用のチェックアウト。

`private:deploy` の子のプロセスには、これらの環境変数を渡さない(既存の動作を変えない)。

## 手順の順番(復元、手での更新)

`pause` → `status` で `running: no` になるまで待つ → 復元や手での更新 → `resume`。

## launchd のジョブ `com.diary-log.auto-deploy`

雛形 `deploy/private/com.diary-log.auto-deploy.plist`。005 の `com.diary-log.backup.plist` と同じ形で、次だけが異なる。

| キー | 値 |
|---|---|
| `Label` | `com.diary-log.auto-deploy` |
| `ProgramArguments` | `/bin/zsh -lc "cd '<デプロイ専用のチェックアウトの絶対パス>' && npm run --silent private:auto-deploy"` |
| `StartInterval` | `300` |
| `RunAtLoad` | `true` |
| `StandardOutPath`、`StandardErrorPath` | `<ホーム>/Library/Logs/diary-log/auto-deploy.log` |

- 登録: `launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/com.diary-log.auto-deploy.plist`
- 解除: `launchctl bootout gui/$(id -u)/com.diary-log.auto-deploy`
- すぐに確認する: `launchctl kickstart gui/$(id -u)/com.diary-log.auto-deploy`

## 既存のコマンドとの関係

- `npm run private:deploy` の動作、出力、終了コードは変えない。出力の次の2つの行の形を、自動デプロイが解釈する(定義と解釈の関数は `scripts/private/deploy.ts` に置く)。
  - `deployed. backup before the update: <バックアップの名前>`
  - `deploy failed: <段階>`
- 手での更新(デプロイ専用のチェックアウトで `git pull --ff-only && npm run private:deploy`)は、これまでどおり使える。自動デプロイは、その結果のチェックアウトの `HEAD` を本番の版として扱う。手で更新するときは、上の「手順の順番」に従う。
