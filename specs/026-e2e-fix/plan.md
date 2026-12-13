# Implementation Plan: CI の E2E が失敗し続けている状態を直す

**Branch**: `026-e2e-fix` | **Date**: 2026-12-14 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/026-e2e-fix/spec.md`

## Summary

020 のマージ以降、CI の E2E が一度も合格していない。主因は webkit の `e2e/toolbar.spec.ts`「keeps the focused element visible (FR-015)」(A)で、Tab でタグの入力欄にフォーカスした直後、WebKit がフォーカスによるスクロールを終える前に位置を一度だけ測っている。ほかに、ときどき失敗する C〜G がある。

- **A(P1)**: 位置を測る前に「フォーカスした要素が画面内に入り、かつスクロールが落ち着いた」状態を、画面のアニメーションフレームごとの観測で明示的に待つ(research §1)。待つ条件を満たさなければ、既定の制限時間で、どの要素で止まったかを示して失敗する(FR-008)。判定(下端 ≤ ツールバー上端 + 0.5px、調べた要素 > 3)は変えない(FR-002)。
  - **修正前のゲート(FR-003)**: 修正前のテストを webkit で繰り返し、失敗がタグの入力欄で起きること、`6.09` の失敗がどの要素で起きるかを、要素ごとの記録で確かめる。`6.09` が「スクロールが落ち着いた後もツールバーの裏に残る」状態なら、アプリの不具合の疑いとして要件定義へ差し戻す(research §2)。
- **D(P2)**: 017 と同じ形。オフラインにする前に反応の欄の読み込み完了(見出し「いいね」の表示)を待ち、通知の確認を「お気に入り」の欄(`.favorite-toggle`)の `alert` に絞る(research §3)。期待する文は 017 と同じ、接続できないことを示す文で厳密に確かめる。
- **C・E・F・G(P2)**: トレースが残っていないため、修正の前に、失敗した CI と同じプロジェクトで 30 回繰り返して再現を試み、`trace: 'retain-on-failure'`(既存の設定)のトレースで原因を確かめる(FR-006)。待ち方の問題なら待つべき画面の状態を明示的に待つよう直し、アプリの不具合ならその項目は直さずに差し戻す。30 回で再現しない場合は、research §4 の「ログから推定できる待ち不足」を直し、推定であることを記録する。
- **確認(P3)**: 修正したテストを失敗していないプロジェクトで 10 回ずつ、E2E 全体を 4 プロジェクトで 1 回、PR の CI を確かめる。
- **変えないもの(FR-005・FR-007・SC-004)**: `apps/`・`packages/`・`playwright.config.ts`・`.github/`。固定時間の待機、制限時間の延長、`retries`、テストの省略・除外、期待値の緩和は使わない。

詳しくは [research.md](./research.md)、[contracts/e2e-waits.md](./contracts/e2e-waits.md)、[quickstart.md](./quickstart.md) を参照。

## Technical Context

**Language/Version**: TypeScript 6.0(strict)、Node.js 26

**Primary Dependencies**: 既存の @playwright/test。**追加なし**

**Storage**: 変更なし(マイグレーションなし)。手元の再現では、開発用 DB(5432)とは別ポートの一時 postgres を使う(quickstart §0)

**Testing**: Playwright(E2E、`retries: 0`、`workers: 1`、`trace: 'retain-on-failure'`、プロジェクトは chromium・firefox・webkit・mobile-360)

**Target Platform**: 開発者の端末(macOS)と CI(GitHub Actions)の E2E の実行環境

**Project Type**: Web アプリ(npm workspaces: `apps/web`、`apps/server`、`packages/shared`)。今回はテストのみ

**Performance Goals**: 該当なし(待つ処理は条件を満たした時点で終わるため、合格時の所要時間はほぼ変わらない)

**Constraints**:
- アプリのコード・Playwright の設定・CI の設定を変えない(SC-004)。
- 固定時間の待機(`waitForTimeout`、`setTimeout` を使う待ち)、制限時間の延長(`test.setTimeout`、`{ timeout }`)、`retries`、`test.skip`/`fixme`/`fail`、プロジェクトの除外をしない(FR-005)。アニメーションフレームの観測による「落ち着いた」の判定は、時間ではなく画面の状態で終わる待ちとして扱う(research §1)。
- 期待値を緩めない(FR-002・FR-004)。

**Scale/Scope**: `e2e/toolbar.spec.ts`(A・F)、`e2e/diary-favorites.spec.ts`(D)、`e2e/diary-share.spec.ts`(C)、`e2e/notebook.spec.ts`(E)、`e2e/diary-tags-search.spec.ts`(G)の該当テスト。補助関数の追加は、2つ以上のファイルで同じ待ちが必要になった場合だけ(research §5)。

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| 原則 | 判定 | 根拠 |
|---|---|---|
| I. セキュリティ最優先 | PASS | アプリのコード・CSP・設定を変えない。テストに秘密情報を含めない。扱うデータ・脅威・対策は下の節 |
| II. サーバー保存とデータの最小化 | PASS | 保存するデータ・端末に残すデータは変わらない。手元の再現はテスト用の一時 DB だけを使う |
| III. プライバシー保護 | PASS | 外部送信・ログの出力は増えない。CI の設定(トレースの保存を含む)は変えない。トレースはテスト用のデータだけでコミットしない |
| IV. データの保全と可搬性 | PASS | 該当なし(アプリの振る舞いは変えない) |
| V. TDD | PASS | 動作を変えるコードはない(テストの修正のみ)。不具合(テストの不安定)は、修正の前に再現して記録する(FR-003・FR-006、tasks の Phase 2)。期待値を緩めない。A は、意図的に隠れる状態で修正後のテストが失敗することも確かめる(US1-5) |
| VI. KISS・YAGNI | PASS | 該当テストの待ちだけを直す。共通の補助関数は、同じ待ちが複数のファイルで必要なときだけ作る(research §5)。CI の変更はしない |
| VII. DRY | PASS | A の待ちは `toolbar.spec.ts` の中の1か所に置く。D の待ちは 017 と同じ手順だが、ファイルが別で変更理由も別のテストのため、共通化しない(偶然の類似。research §5) |
| VIII. 明示的なエラー処理 | PASS | 待つ処理は条件を満たさなければ制限時間で失敗し、失敗の内容に要素を示す(FR-008)。合格で隠さない |
| Web プラットフォーム要件 | PASS | Safari(WebKit)でのキーボード操作と、フォーカスした要素が隠れないことの確認を弱めずに安定させる |
| 開発ワークフロー(品質ゲート・ADR) | PASS | push 前に `npm run verify` と該当の E2E を実行する。ADR が必要な判断(技術選定・保存形式・セキュリティ・憲章の逸脱)はない |

**Phase 1 の後の再確認**: research、data-model、contracts、quickstart を作った後も判定は変わらない。違反はなく、Complexity Tracking は不要。

## 扱うデータ・想定される脅威・対策(憲章 I)

### 扱うデータ

| データ | 保存 | 扱い |
|---|---|---|
| テスト用の利用者(ランダムな利用者名、`seedUser`) | テスト用の DB に既存の補助関数で作る(変更なし) | 実在の利用者のデータは使わない |
| テスト用の日記の本文・タグ | 同上 | 同上 |
| テスト用のセッションのクッキー(`signInAs`) | ブラウザのコンテキストの中だけ | テストの終わりにコンテキストを閉じる(既存の後始末を保つ) |
| 失敗時のトレース・`error-context.md` | `test-results/`(Git の管理外) | テスト用のデータだけを含む。コミットしない。原因の要点だけを `verification.md` に書く |
| 手元の再現用の一時 postgres | 別ポートの一時コンテナ(ボリュームなし) | 作業後に止めて消す。開発用 DB(5432)には触れない |
| 再現用の一時的な記録用コード(A の要素ごとの記録など) | コミットしない | 実行後に戻す。差分に残らないことを確かめる(SC-004) |

アプリが扱うデータ・保存するデータは変わらない。

### 脅威と対策

| 脅威 | 対策 |
|---|---|
| 不安定を「直す」ために、本当の不具合(フォーカスした要素がツールバーの裏に隠れる、通知が出ない、など)を見逃すようになる | 判定の式・閾値・対象を変えない(FR-002・FR-004)。A は、意図的に隠れる状態を作って修正後のテストが失敗することを確かめる(US1-5)。待ちは条件を満たさなければ失敗する(FR-008) |
| 原因の切り分けを誤り、アプリの不具合をテストの修正で覆い隠す | 修正の前に再現し、トレースで原因を確かめる(FR-003・FR-006)。判断と異なる・アプリの不具合なら、その項目を直さず要件定義へ差し戻す |
| 手元の再現で開発用 DB のデータを汚す・消す | 別ポートの一時 postgres を使い、`.env` の `DATABASE_URL` をそちらへ向ける。作業後に `.env` を戻す(quickstart §0) |
| 記録用のコードや `.env` の変更が残り、コミットされる | コミット前に `git status`・`git diff --stat` で、変更が対象の E2E と `specs/026-e2e-fix/` だけであることを確かめる(SC-004) |
| 失敗時のトレースに秘密情報が入る | テスト用のアカウントだけを使う。`test-results/` はコミットしない(既存の `.gitignore`) |
| オフラインにしたコンテキストが後続のテストへ持ち越される | D は既存どおり最後に `setOffline(false)` する。テストごとのコンテキストは Playwright が閉じる |

## SC-003 の記録方法

`specs/026-e2e-fix/verification.md` を実装の中で新規作成し、次を記録する。

- 実行日・コミット(`git rev-parse --short HEAD`)・Playwright のバージョン・OS
- A: 修正前の webkit の繰り返しの回数と失敗の回数、失敗ごとの要素(タグ名・名前)・測った値・スクロール位置、`6.09` の失敗の要素と、その状態がスクロールの途中か落ち着いた後か(FR-003)
- C・E・F・G: 実行したコマンド・プロジェクト・回数・失敗の回数、失敗ごとのトレースから分かった原因(待ちの不足か、アプリの振る舞いの揺れか)、再現しなかった場合はその旨と推定した原因
- D: 修正後の確認の結果(修正前は CI のログで原因が確定しているため、再現は任意)
- 修正後: SC-001・SC-002・US1-5・US3-3・SC-005 のコマンドと結果、SC-004 の差分の確認の結果

トレースやスクリーンショットのファイル自体はコミットしない。

## Project Structure

### Documentation (this feature)

```text
specs/026-e2e-fix/
├── plan.md                 # この文書
├── research.md             # Phase 0: 待ち方の決定と、C〜G の仮説
├── data-model.md           # Phase 1: 保存するデータの変更なし。テストが待つ画面の状態
├── quickstart.md           # Phase 1: 一時 DB の用意、再現と確認の手順
├── contracts/
│   └── e2e-waits.md        # Phase 1: 各テストが待つ状態と判定(修正前・修正後)
├── checklists/requirements.md
├── verification.md         # 実装で作成: 再現と確認の結果の記録
└── tasks.md                # Phase 2(/speckit-tasks)
```

### Source Code (repository root)

```text
e2e/
├── toolbar.spec.ts          # A: FR-015 の位置の測定の前の待ち / F: 原因に応じた待ち
├── diary-favorites.spec.ts  # D: オフラインにする前の待ちと、通知の絞り込み
├── diary-share.spec.ts      # C: 原因に応じた待ち
├── notebook.spec.ts         # E: 原因に応じた待ち
├── diary-tags-search.spec.ts # G: 原因に応じた待ち(同じ形の block・private も)
└── helpers/                 # 原則として変更しない(research §5)
```

`apps/`・`packages/`・`playwright.config.ts`・`.github/` は変更しない。

**Structure Decision**: 既存の構成のまま。変更は E2E のテストファイルと、記録の `verification.md` だけ。

## Complexity Tracking

違反なし。
