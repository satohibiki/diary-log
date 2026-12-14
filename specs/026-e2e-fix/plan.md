# Implementation Plan: CI の E2E が失敗し続けている状態を直す

**Branch**: `026-e2e-fix` | **Date**: 2026-12-14(2 回目の設計で改訂) | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/026-e2e-fix/spec.md`

## Summary

020 のマージ以降、CI の E2E が一度も合格していない。1 回目の設計(c522c4f)で、A・C・D・F・G のテストの待ち方を直した(PR #34、047e8a7)。その後の CI と、Linux の WebKit での再検証(spec「A の再検証」、research §7)で、次のことが分かった。

- A の残り(`6.09`)は、テストの待ち方ではなく**アプリの問題**だった。Linux の WebKit では、キーボードでタグの入力欄に移ると、スクロールが落ち着いた後も、入力欄の下端の約 5px がツールバーの裏に残る。
- E(`notebook.spec.ts` US2)は、ノートの URL の `date` の書き戻しと開き直しがぶつかる、**アプリの不具合**である。
- H(`my-notebook.spec.ts` の「session is gone」)が、新しく 1 回失敗した。原因は分かっていない。

人間の決定(E と H をこの Feature に含める)を受けて、2 回目の設計では次を行う。

- **H の再現(最初に行う。research §10)**: macOS の webkit と Linux の WebKit で繰り返し実行し、トレースで原因を記録する。原因は (h1) テストの待ち不足、(h2) アプリの再描画、(h3) その他、のどれかとして扱う。
  - 原因に応じて直す。再現しない場合は、根拠のある (h1) の待ちだけを足す。
  - 直した後も、セッションが切れたら日記を見せずにログイン画面へ移る振る舞い(025 の Edge Cases)を確かめる。
- **A(FR-010・FR-011。research §8)**:
  - テスト: 位置の判定が失敗したときのメッセージに、要素・overlap・`scrollY`・ツールバーの上端と高さ・`scroll-padding-bottom` を含める(FR-011)。判定の式と 0.5 は変えない。
  - アプリ: ログイン後の共通レイアウトで、本文の 1 行の入力欄にフォーカスしたとき、**ツールバーの裏に隠れている場合だけ** `scrollIntoView({ block: 'nearest' })` で入れ直す。WebKit が要素の箱ではなく入力位置の矩形を画面に入れている(推定)ため、要素の箱を基準に入れ直す。隠れていないとき・ツールバーを隠しているとき(タッチ端末の入力中)は何もしない。
  - CSS の `scroll-margin-bottom` だけで直るかを先に Linux の WebKit で試し、直るならそちらを採る(憲章 VI)。
  - 確認: Linux の WebKit(Docker の Playwright イメージ)で、修正前は失敗し、修正後は 30 回合格すること(SC-006、research §7)。
- **E(FR-012。research §9)**:
  - `Notebook` に「自分が書いて、まだ URL に反映されていない `date`」の並び(メモリの `ref`)を持つ。その反映による URL の変化では開き直さない。外からの変化(「戻る」「進む」・リンク)は、これまでどおり開き直す。
  - 023 の相手のノートと、025 の自分のノートの両方に効く。
  - E のテストに、めくる間に `notebook?date=` の要求が出ないことの確認を加える(判定を強める)。
- **変えないもの**:
  - アプリの変更は FR-010・FR-012・FR-013 の範囲だけにする(research §11)。`apps/server/`・`packages/`・`playwright.config.ts`・`.github/`・`package.json` は変えない。
  - 固定時間の待機、制限時間の延長、`retries`、テストの省略・除外、期待値の緩和は使わない。
  - CI にトレースを保存しない(リポジトリが公開のため。spec の Clarifications)。

1 回目の設計(A の待ち方、C・D・F・G)は実施済みで、変えない。詳しくは次を参照。

- [research.md](./research.md): §1〜§6 が 1 回目、§7〜§11 が 2 回目
- [contracts/e2e-waits.md](./contracts/e2e-waits.md): §5〜§7 が 2 回目
- [quickstart.md](./quickstart.md): §7〜§9 が 2 回目

## Technical Context

**Language/Version**: TypeScript 6.0(strict)、Node.js 26

**Primary Dependencies**: 既存の React・React Router・@playwright/test。**追加なし**

**Storage**: 変更なし(マイグレーションなし)。手元の再現では、開発用 DB(5432)とは別ポートの一時 postgres を使う(quickstart §0)

**Testing**:
- E2E は Playwright(`retries: 0`、`workers: 1`、`trace: 'retain-on-failure'`、プロジェクトは chromium・firefox・webkit・mobile-360)。
- CI と同じ Linux の WebKit は、Playwright 公式の Docker イメージで手元で動かす(research §7)。
- アプリの修正は、vitest(`apps/web/tests/`、jsdom・Testing Library)の単体テストを先に書く。

**Target Platform**: 開発者の端末(macOS)、Linux の WebKit(Docker)、CI(GitHub Actions)

**Project Type**: Web アプリ(npm workspaces: `apps/web`、`apps/server`、`packages/shared`)。E2E のテストと、`apps/web` の FR-010・FR-012・FR-013 の範囲の修正

**Performance Goals**: 該当なし(A の補正は、フォーカスのたびに矩形を 2 つ読むだけ。E は配列の比較だけ)

**Constraints**:
- アプリのコードは FR-010・FR-012・FR-013 の範囲だけを変える(research §11)。Playwright の設定・CI の設定は変えない(SC-004)。
- 標準の文字の大きさの見た目・レイアウトを変えない(FR-010)。
- 固定時間の待機(`waitForTimeout`、`setTimeout` を使う待ち)、制限時間の延長(`test.setTimeout`、`{ timeout }`)、`retries`、`test.skip`/`fixme`/`fail`、プロジェクトの除外はしない(FR-005)。
- 期待値を緩めない(FR-002・FR-004・FR-012)。

**Scale/Scope**:
- 2 回目:
  - A: `apps/web/src/components/Layout.tsx` と、新しい小さなファイル 1 つ
  - E: `apps/web/src/features/notebook/Notebook.tsx`・`notebook-state.ts`
  - H: 原因の箇所(再現の後に決まる)
  - テスト: `e2e/toolbar.spec.ts`(A の FR-011)、`e2e/notebook.spec.ts`(E)、`e2e/my-notebook.spec.ts`(H)
- 1 回目(実施済み): `e2e/toolbar.spec.ts`(A・F)、`e2e/diary-favorites.spec.ts`(D)、`e2e/diary-share.spec.ts`(C)、`e2e/diary-tags-search.spec.ts`(G)

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| 原則 | 判定 | 根拠 |
|---|---|---|
| I. セキュリティ最優先 | PASS | アプリの変更は、フォーカス時のスクロールの補正(A)、ノートの URL の扱い(E)、H の原因の箇所だけである。CSP・認証・入力の検証・表示の無害化は変えない。URL の `date` は、既存どおり `diaryDateSchema` で検証してから使う。CI にトレースを保存しない(公開リポジトリで Cookie が漏れるため)。扱うデータ・脅威・対策は下の節 |
| II. サーバー保存とデータの最小化 | PASS | 保存するデータ・端末に残すデータは変わらない。E の「自分が書いた `date`」の並びは、メモリの `ref` だけに置く。Web Storage・`history.state` には書かない(023 FR-015)。手元の再現は、テスト用の一時 DB だけを使う |
| III. プライバシー保護 | PASS | 外部送信・ログの出力は増えない。A の失敗のメッセージ(FR-011)に入るのは、テスト用のデータと寸法だけ。トレースはテスト用のデータだけで、コミットしない |
| IV. データの保全と可搬性 | PASS | 保存・入力内容の扱いは変えない。A の補正はスクロールだけで、入力欄の値に触れない |
| V. TDD | PASS | アプリの修正(A・E、H がアプリの場合)は、判定を副作用のない関数に分け、単体テストを先に書いて失敗を確かめてから実装する。不具合は修正の前に E2E で再現して記録する(A は Linux の WebKit、E は chromium で 60 回、H は Linux と macOS の webkit)。期待値は緩めない(E のテストはむしろ強める) |
| VI. KISS・YAGNI | PASS | A は、隠れているときだけ入れ直す最小の補正にする(CSS だけで直るならそちらを採る)。E は `ref` 1 つと関数 1 つ。設定項目・抽象化は足さない。CI の変更はしない |
| VII. DRY | PASS | A の判定は 1 か所(新しいファイル)に置く。E の判定は `notebook-state.ts` に置き、023・025 は同じ部品を使う |
| VIII. 明示的なエラー処理 | PASS | ノートの読み込みの失敗・セッション切れの扱いは変えない。待つ処理は、条件を満たさなければ失敗する。A の失敗のメッセージには測定値を含める(FR-008・FR-011) |
| Web プラットフォーム要件 | PASS | Safari の代わりの WebKit で、キーボードでフォーカスした入力欄が隠れないようにする(014 FR-015)。標準の文字の大きさのレイアウトは変えない |
| 開発ワークフロー(品質ゲート・ADR) | PASS | push 前に `npm run verify` と該当の E2E を実行する。新しい依存はないので ADR は不要。Docker のイメージは手元の確認だけに使い、リポジトリには加えない |

**Phase 1 の後の再確認**(2 回目の設計の後も同じ): research、data-model、contracts、quickstart を作った後も、判定は変わらない。違反はなく、Complexity Tracking は不要。

## 扱うデータ・想定される脅威・対策(憲章 I)

### 扱うデータ

| データ | 保存 | 扱い |
|---|---|---|
| テスト用の利用者(ランダムな利用者名、`seedUser`) | テスト用の DB に既存の補助関数で作る(変更なし) | 実在の利用者のデータは使わない |
| テスト用の日記の本文・タグ | 同上 | 同上 |
| テスト用のセッションのクッキー(`signInAs`) | ブラウザのコンテキストの中だけ | テストの終わりにコンテキストを閉じる(既存の後始末を保つ) |
| 失敗時のトレース・`error-context.md` | `test-results/`(Git の管理外) | テスト用のデータだけを含む。コミットしない。原因の要点だけを `verification.md` に書く |
| A の失敗のメッセージの測定値(FR-011) | CI のログ(公開) | 要素のタグ名・役割・ラベル(テスト用のデータ)と寸法だけ。Cookie・URL のトークンなどは含めない |
| 手元の再現用の一時 postgres | 別ポートの一時コンテナ(ボリュームなし) | 作業後に止めて消す。開発用 DB(5432)には触れない |
| Linux の WebKit の確認用の展開先(`git archive` の展開、`.env`・`.certs/` の写し、Linux 用の `node_modules`) | 作業ツリーの外の一時ディレクトリー | 作業後に消す。`.env` の値・証明書を、コミット・ログに出さない |
| E の「自分が書いた `date`」の並び | ブラウザのメモリ(`Notebook` の `ref`)だけ | 画面を離れると消える。端末の保存先・`history.state` に書かない |
| 再現用の一時的な記録用コード(要素ごとの記録、`scroll-margin` の試しなど) | コミットしない | 実行後に戻す。差分に残らないことを確かめる(SC-004) |

アプリが保存するデータは変わらない。

### 脅威と対策

| 脅威 | 対策 |
|---|---|
| 不安定を「直す」ために、本当の不具合を見逃すようになる | 判定の式・閾値・対象を変えない(FR-002・FR-004)。E のテストは要求の確認を足して強める。待ちは条件を満たさなければ失敗する(FR-008) |
| 原因の切り分けを誤り、アプリの不具合をテストの修正で覆い隠す | 修正の前に再現し、トレース・測定値で原因を確かめる(FR-003・FR-006・FR-013)。A は Linux の WebKit で、修正前に失敗することを確かめる |
| A の補正が、ほかの画面・ほかの要素のスクロールを変える(見た目の回帰) | 本文の 1 行の入力欄で、ツールバーの裏に隠れているときだけ動かす。単体テストで、隠れていないとき・textarea・本文の外・ツールバーを隠しているときに何もしないことを確かめる。既存のツールバーの E2E を全プロジェクトで実行する |
| E の修正で、「戻る」・リンクで別の日付を開けなくなる(US2-5 の回帰) | 外からの URL の変化は、これまでどおり開き直す。既存の単体テスト(reopens… / returns to the ?date= page…)と E2E を保つ |
| E の修正で、日記の内容が端末・履歴に残る | 並びはメモリの `ref` だけに置く。既存の単体テスト「writes nothing to Web Storage and no diary content to history.state」を保つ |
| H の修正で、セッションが切れた後に日記が見えてしまう | 025 の Edge Cases のテスト(ログイン画面へ移り、本文が 0 件)を、Linux と macOS の webkit で繰り返して確かめる |
| CI の失敗の原因を探るためにトレースを CI に保存し、公開リポジトリから Cookie が漏れる | 保存しない。原因の確認は、手元の Linux の WebKit と、失敗のメッセージの測定値(FR-011。テスト用のデータだけ)で行う |
| 手元の再現で開発用 DB のデータを汚す・消す | 別ポートの一時 postgres を使い、`.env` の `DATABASE_URL` をそちらへ向ける。作業後に `.env` を戻す(quickstart §0) |
| 記録用のコードや `.env` の変更が残り、コミットされる | コミットの前に `git status`・`git diff --stat` で、変更が許した範囲(research §11)と `specs/026-e2e-fix/` だけであることを確かめる(SC-004) |
| オフラインにしたコンテキストが後続のテストへ持ち越される | D は既存どおり、最後に `setOffline(false)` する。テストごとのコンテキストは Playwright が閉じる |

## SC-003 の記録方法

`specs/026-e2e-fix/verification.md` に記録する。トレースやスクリーンショットのファイル自体はコミットしない。

- 1 回目(記録済み): 環境、A の修正前の要素ごとの値、C〜G の再現と原因、修正後の繰り返しの結果、SC-004 の差分の確認。
- 2 回目(見出し「2 回目」以下に追記する):
  - 環境: Docker イメージの名前と版、一時 DB のポート、実行日、コミット
  - H: 再現の結果と原因(h1〜h3)、採った直し方
  - A: Linux の WebKit での修正前の失敗(FR-011 のメッセージの値)、`scroll-margin` の試しの結果、採った直し方、SC-006 の結果
  - E: 修正前の 60 回の結果と余分な要求、SC-007 の結果
  - SC-008 の結果
  - 変更したアプリのファイルの一覧(SC-004)

## Project Structure

### Documentation (this feature)

```text
specs/026-e2e-fix/
├── plan.md                 # この文書
├── research.md             # Phase 0: 1 回目 §1〜§6、2 回目 §7〜§11
├── data-model.md           # Phase 1: 保存するデータの変更なし。テストが待つ状態・ノートの URL の同期の状態
├── quickstart.md           # Phase 1: 一時 DB・Linux の WebKit の用意、再現と確認の手順
├── contracts/
│   └── e2e-waits.md        # Phase 1: 各テストが待つ状態と判定、アプリの振る舞いの約束(2 回目)
├── checklists/requirements.md
├── verification.md         # 実装で作成・追記: 再現と確認の結果の記録
└── tasks.md                # Phase 2(/speckit-tasks)
```

### Source Code (repository root)

```text
e2e/
├── toolbar.spec.ts           # A: 測定の前の待ち(1 回目)・失敗時のメッセージ(FR-011) / F: 見出しの待ち(1 回目)
├── notebook.spec.ts          # E: めくる間に notebook?date= の要求が出ないことの確認を追加
├── my-notebook.spec.ts       # H: 原因がテストの待ち不足の場合の待ち
├── diary-favorites.spec.ts   # D(1 回目)
├── diary-share.spec.ts       # C(1 回目)
├── diary-tags-search.spec.ts # G(1 回目)
└── helpers/                  # 原則として変更しない(research §5)

apps/web/
├── src/components/Layout.tsx               # A: focusin の補正の登録・解除(FR-010)
├── src/lib/keep-field-visible.ts           # A: 新規。隠れているかの判定(名前は例)
├── src/features/notebook/Notebook.tsx      # E: 自分が書いた date の並び(FR-012)
├── src/features/notebook/notebook-state.ts # E: consumeOwnWrite(名前は例)
└── tests/                                  # A・E(・H)の単体テスト
```

H で原因がアプリと分かった場合は、その処理のファイルとテストも変更してよい(research §11)。`apps/server/`・`packages/`・`playwright.config.ts`・`.github/`・`package.json` は変更しない。

**Structure Decision**: 既存の構成のまま。変更は、E2E のテストファイル、`apps/web` の FR-010・FR-012・FR-013 の範囲、記録の `verification.md`。

## Complexity Tracking

違反なし。
