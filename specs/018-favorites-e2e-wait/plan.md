# Implementation Plan: お気に入りの E2E が一覧の読み込み前に失敗しないよう待ち方を直す

**Branch**: `018-favorites-e2e-wait` | **Date**: 2026-12-08 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/018-favorites-e2e-wait/spec.md`

## Summary

`e2e/diary-favorites.spec.ts` の US5-1 のテストは、インポート先のお気に入り画面で見出しが見えた直後に、一覧の本文を `allTextContents()` で一度だけ読み取っている。お気に入り画面は見出しを先に描画し、一覧(`DiaryList`)を `GET /api/v1/me/favorites` で後から読み込むため、読み込みの前に読むと `[]` になって失敗する。

- **修正(FR-001・FR-002・FR-006)**: 該当の1行(`e2e/diary-favorites.spec.ts:244`)を `await expect(otherPage.locator('article.diary-page .ruled-text')).toHaveText(['ほぞんの さん', 'ほぞんの いち']);` に置き換える。配列の `toHaveText` は、件数・順序・本文がすべて揃うまで自動で再判定するため、一覧の一部だけが見えた時点では合格しない。期待値は修正前の `toEqual` と同等(余分な項目があれば件数で失敗する)。
- **修正前の確認(FR-004、SC-003)**: (1) webkit で修正前のテストを繰り返し、自然な失敗が並び順の確認で `[]` を受け取ったものであることを確かめる(参考)。(2) コミットしない一時的なテストで、`**/api/v1/me/favorites` の GET を `page.route` で保留し、修正前の版が毎回 `[]` で失敗し、修正後の版(アサーションの開始後に応答を通す)が毎回合格することを、4つのプロジェクトで確かめる(ゲート)。判断と異なれば修正を進めず要件定義へ差し戻す。
- **変えないもの(FR-003・FR-005・SC-004)**: `apps/`・`packages/`・`playwright.config.ts`・`e2e/helpers/`。固定時間の待機、制限時間の延長、再試行、テストの省略・除外は使わない。同じファイルの US2 のテストも変えない。

詳しくは [research.md](./research.md)、[contracts/favorites-e2e.md](./contracts/favorites-e2e.md)、[quickstart.md](./quickstart.md) を参照。

## Technical Context

**Language/Version**: TypeScript 6.0(strict)、Node.js 26

**Primary Dependencies**: 既存の @playwright/test(^1.65.0)。**追加なし**。

**Storage**: 変更なし(マイグレーションなし)

**Testing**: Playwright(E2E、`retries: 0`、`workers: 1`、プロジェクトは chromium・firefox・webkit・mobile-360)

**Target Platform**: 開発者の端末と CI の E2E の実行環境

**Project Type**: Web アプリ(npm workspaces: `apps/web`、`apps/server`、`packages/shared`)。今回はテストのみ

**Performance Goals**: 該当なし(一覧の表示を待つだけで、テストの所要時間はほぼ変わらない)

**Constraints**:
- アプリのコード(`apps/`・`packages/`)と Playwright の設定(制限時間・再試行・並列数)を変えない(SC-004)。
- 固定時間の待機(`waitForTimeout` など)、`retries`、`test.setTimeout`・`{ timeout }` などの制限時間の延長、`test.skip`/`fixme`/`fail`、プロジェクトの除外をしない(FR-003)。
- US5-1 の期待値(2件だけ、「ほぞんの さん」→「ほぞんの いち」)を緩めない(FR-002)。

**Scale/Scope**: `e2e/diary-favorites.spec.ts` の1つのテストの1行。

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| 原則 | 判定 | 根拠 |
|---|---|---|
| I. セキュリティ最優先 | PASS | アプリのコード・CSP・インポートの検証を変えない。テストに秘密情報を含めない。扱うデータ・脅威・対策は下の節 |
| II. サーバー保存とデータの最小化 | PASS | 保存するデータ・端末に残すデータは変わらない |
| III. プライバシー保護 | PASS | 外部送信・ログの出力は増えない。失敗時のトレースに含まれるのはテスト用のデータだけ |
| IV. データの保全と可搬性 | PASS | エクスポート・インポートでお気に入りが引き継がれることの確認(US5-1)を、弱めずに安定させる |
| V. TDD | PASS | 動作を変えるコードはない(テストの修正のみ)。不具合(テストの不安定)は、修正前に自然な失敗の観察と、一時的なテストでの決定的な再現で確かめる(FR-004、research §2)。期待値は緩めない(FR-002) |
| VI. KISS・YAGNI | PASS | 1行のアサーションの置き換えだけ。補助関数は作らない(research §4) |
| VII. DRY | PASS | 新たな重複はない |
| VIII. 明示的なエラー処理 | PASS | アプリのエラー表示はそのまま。テストは一覧が読み込めない・揃わない場合に、受け取った値を示して失敗する |
| Web プラットフォーム要件 | PASS | 変更なし |
| 開発ワークフロー(品質ゲート・ADR) | PASS | push 前に `npm run verify` と該当の E2E を実行する。ADR が必要な判断(技術選定・保存形式・セキュリティ・憲章の逸脱)はない |

**Phase 1 の後の再確認**: research、data-model、contracts、quickstart を作った後も判定は変わらない。違反はなく、Complexity Tracking は不要。

## 扱うデータ・想定される脅威・対策(憲章 I)

### 扱うデータ

| データ | 保存 | 扱い |
|---|---|---|
| テスト用の利用者2人(ランダムな利用者名、`seedUser`) | テスト用の DB に既存の補助関数で作る(変更なし) | 実在の利用者のデータは使わない |
| テスト用の日記の本文(「ほぞんの いち/に/さん」) | 同上 | 同上 |
| エクスポートしたファイル | Playwright のダウンロードの一時ファイル | テスト用のデータだけ。コミットしない |
| テスト用のセッションのクッキー(`signInAs`) | ブラウザのコンテキストの中だけ | テストの終わりにコンテキストを閉じる(既存) |
| 失敗時のトレース・`error-context.md` | `test-results/`(Git の管理外) | テスト用のデータだけを含む。コミットしない |
| FR-004 の一時的な再現用のテスト | コミットしない | 実行後に削除する。記録(実行回数・結果・要点)だけを `verification.md` に残す |

アプリが扱うデータ・保存するデータは変わらない。

### 脅威と対策

| 脅威 | 対策 |
|---|---|
| テストの不安定を「直す」ために、本当の不具合(お気に入りが引き継がれない、順序が違う、お気に入りでない日記が混ざる)を見逃すようになる | 件数・順序・本文を、修正前と同等の厳しさで確かめる(配列の `toHaveText` は件数の一致も求める。FR-002)。制限時間の延長・再試行で症状を隠さない(FR-003) |
| 原因の切り分けを誤り、アプリの不具合(インポートの欠落など)をテストの修正で覆い隠す | 修正前に、自然な失敗で受け取った値が `[]` であることと、決定的な再現で修正後の版が応答の後に合格することを確かめる。判断と異なれば修正を止めて差し戻す(FR-004) |
| 再現用のコード(通信を保留する `page.route`)が残り、他のテストに影響する | 再現用のテストはコミットしない。差分に `page.route` と `tmp-018` が含まれず、`apps/`・`packages/`・`playwright.config.ts`・`e2e/helpers/` に変更がないことを確認する(SC-004) |
| 別アカウントのコンテキストが後続のテストへ持ち越される | `finally` で閉じる既存の後始末を保つ |
| 失敗時のトレースに秘密情報が入る | テスト用のアカウントのみを使う。`test-results/` はコミットしない(既存の `.gitignore`) |

## SC-003 の記録方法

`specs/018-favorites-e2e-wait/verification.md` を実装の中で新規作成し、次を記録する(tasks の T001・T002・T004〜T007)。

- 実行日・コミット(`git rev-parse --short HEAD`)・Playwright のバージョン
- FR-004(1): webkit 15 回の合格・失敗の回数、失敗ごとの失敗した行と受け取った値
- FR-004(2): 再現用のテストの要点(route の条件 `**/api/v1/me/favorites` の GET、保留と `route.continue()` の時点)、修正前の版・修正後の版それぞれのプロジェクト別の合格・失敗の回数、修正前の版の失敗のメッセージ(`[]` を受け取ったこと)の抜粋
- SC-001・SC-002・SC-005 と US2-2 の実行コマンドと結果
- SC-004 の差分の確認の結果と、受け入れ条件の対応表の結果

トレースやスクリーンショットのファイル自体はコミットしない。

## Project Structure

### Documentation (this feature)

```text
specs/018-favorites-e2e-wait/
├── plan.md                   # この文書
├── research.md               # Phase 0
├── data-model.md             # Phase 1(保存するデータの変更なし、テストが待つ画面の状態)
├── quickstart.md             # Phase 1(再現と確認の手順)
├── contracts/
│   └── favorites-e2e.md      # Phase 1: テストが依存する画面の状態と確認の手順
├── checklists/requirements.md
├── verification.md           # 実装で作成: FR-004 の再現と SC-001〜SC-005 の結果の記録
└── tasks.md                  # Phase 2(/speckit-tasks)
```

### Source Code (repository root)

```text
e2e/
└── diary-favorites.spec.ts   # 変更: US5-1 のテストの並び順の確認の1行だけ
```

`apps/`・`packages/`・`playwright.config.ts`・`e2e/helpers/` は変更しない。

**Structure Decision**: 既存の構成のまま。変更は E2E のテストファイル1つ。

## Complexity Tracking

違反なし。
