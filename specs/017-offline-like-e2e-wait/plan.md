# Implementation Plan: オフライン「いいね」の E2E が時間切れしないよう待ち方を直す

**Branch**: `017-offline-like-e2e-wait` | **Date**: 2026-12-07 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/017-offline-like-e2e-wait/spec.md`

## Summary

`e2e/diary-reactions.spec.ts` の `keeps the display and shows an error when pressed offline (US1-6)` は、日記の本文が見えた時点でオフラインにしている。反応の欄(`ReactionsPanel`)は本文の表示後に「いいね」とコメントを別の通信で読み込むため、その読み込みが終わる前にオフラインになると読み込みが失敗し、「いいね」のボタンが最後まで出ず、`click()` が時間切れになる。

- **修正(FR-001)**: オフラインにする前に、「いいね」のボタンが `aria-pressed="false"` で表示され、操作できる(`toBeEnabled`)ことを待つ。これで反応の欄の読み込みが終わったことを確かめる。
- **失敗の通知の確認(FR-002・FR-006)**: 画面全体の `getByRole('alert')` をやめ、押した「いいね」のボタンを含む `.like-button` の中の `role="alert"` に絞り、文言が通信の失敗(`NETWORK_ERROR_TITLE`)と完全に一致することを確かめる。押した後も `aria-pressed="false"` のままであることの確認は残す。
- **修正前の確認(FR-004)**: 2つの方法で原因の切り分けを確かめてから修正する。(1) main のテストを mobile-360 で繰り返し、失敗がすべて「いいね」のボタンの `click()` での時間切れで、そのときの画面が「反応を読み込めませんでした」であることを、失敗時の記録(`error-context.md`・トレース)で確かめる。(2) コミットしない一時的なテストで、反応の欄の「いいね」の読み込みの応答を `page.route` で止め、オフラインにした後に `route.abort('internetdisconnected')` で失敗させて、修正前のテストの手順が毎回同じ形で失敗することを確かめる。どちらかが判断と異なれば修正を進めず要件定義へ差し戻す。
- **変えないもの(FR-003・FR-005・SC-004)**: `apps/`・`packages/`・`playwright.config.ts`。固定時間の待機、制限時間の延長、再試行、テストの省略・除外は使わない。補助関数(`e2e/helpers/`)の変更も不要と判断した(research §5)。

詳しくは [research.md](./research.md)、[contracts/offline-like-e2e.md](./contracts/offline-like-e2e.md)、[quickstart.md](./quickstart.md) を参照。

## Technical Context

**Language/Version**: TypeScript 6.0(strict)、Node.js 26

**Primary Dependencies**: 既存の @playwright/test。**追加なし**。

**Storage**: 変更なし(マイグレーションなし)

**Testing**: Playwright(E2E、`retries: 0`、`workers: 1`、プロジェクトは chromium・firefox・webkit・mobile-360)

**Target Platform**: 開発者の端末と CI の E2E の実行環境

**Project Type**: Web アプリ(npm workspaces: `apps/web`、`apps/server`、`packages/shared`)。今回はテストのみ

**Performance Goals**: 該当なし(待つ対象が1つ増えるだけで、テストの所要時間はほぼ変わらない)

**Constraints**:
- アプリのコード(`apps/`・`packages/`)と Playwright の設定(制限時間・再試行・並列数)を変えない(SC-004)。
- 固定時間の待機(`waitForTimeout` など)、`retries`、`test.setTimeout` などの制限時間の延長、`test.skip`/`fixme`、プロジェクトの除外をしない(FR-003)。
- US1-6 の期待値(失敗の通知、付いていない表示のまま)を緩めない(FR-002)。

**Scale/Scope**: `e2e/diary-reactions.spec.ts` の1つのテストだけ(数行)。

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| 原則 | 判定 | 根拠 |
|---|---|---|
| I. セキュリティ最優先 | PASS | アプリのコード・CSP・認証を変えない。テストに秘密情報を含めない。扱うデータ・脅威・対策は下の節 |
| II. サーバー保存とデータの最小化 | PASS | 保存するデータ・端末に残すデータは変わらない |
| III. プライバシー保護 | PASS | 外部送信・ログの出力は増えない。失敗時のトレースに含まれるのはテスト用のデータだけ |
| IV. データの保全と可搬性 | PASS | 該当なし |
| V. TDD | PASS | 動作を変えるコードはない(テストの修正のみ)。不具合(テストの不安定)は、修正前に自然な失敗の記録と、一時的なテストでの決定的な再現の2つで確かめる(FR-004、research §2)。期待値は緩めず、通知の確認は絞って厳しくする(FR-002、FR-006) |
| VI. KISS・YAGNI | PASS | 既存のテストに待つ条件を足し、通知の確認の範囲を絞るだけ。補助関数や汎用の「反応の欄の読み込みを待つ」仕組みは作らない(他に使う場所がない。research §5) |
| VII. DRY | PASS | 同じロケーター(「いいね」のボタン)を変数に1回だけ定義して使い回す |
| VIII. 明示的なエラー処理 | PASS | アプリのエラー表示(読み込みの失敗・「いいね」の失敗)はそのまま。テストは「いいね」の失敗の通知を明示的に確かめ続ける |
| Web プラットフォーム要件 | PASS | 役割(`role="alert"`、`aria-pressed`)で確かめる既存の方針を保つ |
| 開発ワークフロー(品質ゲート・ADR) | PASS | push 前に `npm run verify` と該当の E2E を実行する。ADR が必要な判断(技術選定・保存形式・セキュリティ・憲章の逸脱)はない |

**Phase 1 の後の再確認**: research、contracts、quickstart を作った後も判定は変わらない。違反はなく、Complexity Tracking は不要。

## 扱うデータ・想定される脅威・対策(憲章 I)

### 扱うデータ

| データ | 保存 | 扱い |
|---|---|---|
| テスト用の利用者(ランダムな利用者名、`seedUser`) | テスト用の DB に既存の補助関数で作る(変更なし) | 実在の利用者のデータは使わない |
| テスト用の日記の本文(「みんなに みせる にっき」) | 同上 | 同上 |
| テスト用のセッションのクッキー(`signInAs`) | ブラウザのコンテキストの中だけ | テストの終わりにコンテキストを閉じる(既存) |
| 失敗時のトレース・`error-context.md` | `test-results/`(Git の管理外) | テスト用のデータだけを含む。コミットしない |
| FR-004 の一時的な再現用のテスト | コミットしない | 実行後に削除する。記録(実行回数・結果)だけを `verification.md` に残す |

アプリが扱うデータ・保存するデータは変わらない。

### 脅威と対策

| 脅威 | 対策 |
|---|---|
| テストの不安定を「直す」ために、本当の不具合(「いいね」の失敗時に通知が出ない、表示が変わる)を見逃すようになる | 期待値を削らない。通知の確認を押した「いいね」の範囲と文言の完全一致に絞り、別の通知で合格しないようにする(FR-002、FR-006)。制限時間の延長・再試行で症状を隠さない(FR-003) |
| 原因の切り分けを誤り、アプリの不具合をテストの修正で覆い隠す | 修正前に、自然な失敗の記録と決定的な再現の両方で、失敗の場所と画面の状態を確かめる。判断と異なれば修正を止めて差し戻す(FR-004) |
| 再現用のコード(通信を止める `page.route`)が残り、他のテストの通信に影響する | 再現用のテストはコミットしない。差分に `page.route` が増えていないことと `apps/`・`packages/`・`playwright.config.ts` に変更がないことを確認する(SC-004) |
| オフラインの状態が後続のテストへ持ち越される | フォロワー側のコンテキストは `finally` で閉じる既存の後始末を保つ |
| 失敗時のトレースに秘密情報が入る | テスト用のアカウントのみを使う。`test-results/` はコミットしない(既存の `.gitignore`) |

## Project Structure

### Documentation (this feature)

```text
specs/017-offline-like-e2e-wait/
├── plan.md                   # この文書
├── research.md               # Phase 0
├── data-model.md             # Phase 1(保存するデータの変更なし、テストが待つ画面の状態)
├── quickstart.md             # Phase 1(再現と確認の手順)
├── contracts/
│   └── offline-like-e2e.md   # Phase 1: テストが依存する画面の状態と確認の範囲
├── verification.md           # 実装で作成: FR-004 の再現と SC-001〜SC-005 の結果の記録
└── tasks.md                  # Phase 2(/speckit-tasks)
```

### Source Code (repository root)

```text
e2e/
└── diary-reactions.spec.ts   # 変更: US1-6 のテストの待ち方と通知の確認の範囲だけ
```

`apps/`・`packages/`・`playwright.config.ts`・`e2e/helpers/` は変更しない。

**Structure Decision**: 既存の構成のまま。変更は E2E のテストファイル1つ。

## Complexity Tracking

違反なし。
