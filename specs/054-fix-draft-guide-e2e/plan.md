# Implementation Plan: 書きかけの絵日記の案内の E2E(diary.spec.ts:81)が firefox で不安定に失敗する原因を確かめ、安定させる

**Branch**: `054-fix-draft-guide-e2e` | **Date**: 2026-12-29 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/054-fix-draft-guide-e2e/spec.md`

## Summary

対象テスト(`e2e/diary.spec.ts` の「guides to a draft of an earlier day from 書く」)は、入力のあと**固定の 0.8 秒**待ってからタブを閉じる。記入画面は、読み込み(IndexedDB を 3 回開く)が終わってから 0.5 秒のタイマーを始めて書きかけを書くため、0.8 秒の中に「読み込みの残り + 0.5 秒 + 書き込み」が収まらないと、2 枚目のタブで案内が出ない(research.md §1)。この推定を確かめてから直す。

1. **確かめる(US1)**: 一時的な診断用のテスト `e2e/draft-close-054.spec.ts` を作る(contracts/e2e-changes.md D2)。
   - **A**: 書き込みの前にタブを閉じると案内が出ないこと(FR-001 の再現。手元で 4 プロジェクト)。
   - **B**: 書かれてから閉じると案内が出ること(対照)。
   - **C**: 対象テストと同じ 0.8 秒の時点で書きかけが書かれているかと、書かれるまでの時間を、CI の firefox で 60 回記録する。
2. **測る(US1)**: 052 と同じ一時的なワークフロー `.github/workflows/e2e-repeat-054.yml` で、`e2e/diary.spec.ts` と診断用のテストを firefox で 6 台 × `--repeat-each=10`(対象テスト 60 回)実行する。失敗したテストのトレースだけを 3 日保存する(contracts/repeat-workflow.md)。
3. **直す(US2)**: 判定が「書き込みが終わる前にタブを閉じた」なら、`:85` の `waitForTimeout(800)` を、同じファイルの `:67` と同じ `expectDraftSaved(page, '8かのぶん')` に置き換える(D3)。アプリのコードは変えない。
4. **確かめる(US2)**: 診断用のテストを消し、同じワークフローで `e2e/diary.spec.ts` を 4 プロジェクト × 60 回実行して 0 件を確かめる。ワークフローを消して PR にする。

新しい実行時依存・開発時依存はない。`actions/upload-artifact@v7` を測定用のワークフローでだけ使う(052 で確認済み。research.md §4)。

## Technical Context

**Language/Version**: TypeScript 6.0 / Node.js 26(`.nvmrc`)。変更は E2E のテスト(TypeScript)、一時的なワークフロー(YAML)、Markdown の記録

**Primary Dependencies**: `@playwright/test` ^1.65(既存)。GitHub Actions: `actions/checkout@v5`・`actions/setup-node@v5`(既存)、`actions/upload-artifact@v7`(測定用のワークフローでだけ)

**Storage**: ブラウザの IndexedDB `diary-drafts`(既存。形は変えない。テストから読むだけ)。PostgreSQL 18(CI のジョブごと、テスト用)。スキーマの変更なし

**Testing**: Playwright(E2E。4 プロジェクト: chromium・firefox・webkit・mobile-360)、Vitest(`scripts/tests/workflows.test.ts` は既存のまま通ること)

**Target Platform**: GitHub Actions `ubuntu-latest`(通常の CI の `e2e` ジョブと同じ)

**Project Type**: Web アプリ(`apps/web`・`apps/server`・`packages/shared` のモノレポ)。main に残る変更は `e2e/diary.spec.ts`・`e2e/helpers/draft.ts`・`specs/054-*/` だけ

**Performance Goals**: 測定の 1 回の実行(6 台)が 1 台 10 分程度で終わること(research.md §3 の見積もり)

**Constraints**: `playwright.config.ts`(`workers`・`retries: 0`・`expect.timeout` 15 秒・`trace`)・`ci.yml`・`deploy.yml` を変えない(FR-002・FR-009、045 C4)。テストの削除・skip・再試行・期待値の緩和・待ちの上限の変更・固定の待ちの延長をしない(FR-006・FR-008)。手元の実行を CI の再現率の代わりにしない(FR-002)。アプリの書きかけの書き込みのタイミング(029)を変えない(spec Out of Scope)

**Scale/Scope**: 対象テスト 1 件、置き換えは 1 行。段階 1 は 1 台 90 件(6 + 診断 3 × 10)、段階 2 は 1 台 240 件(6 × 4 × 10)

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| 原則 | 確認 | 結果 |
|---|---|---|
| I. セキュリティ最優先 | 下の「扱うデータ・想定される脅威・対策」を設けた。測定用のワークフローは `secrets.*` を使わず、鍵は実行のたびに生成する。`permissions: contents: read` だけ、`persist-credentials: false`。アーティファクトはトレースだけ(RW3・RW4) | ✅ |
| II. データの最小化 | 端末に保持するデータ(保存前の書きかけ)を増やさない。テストは IndexedDB を読むだけで、DB がなければ作らない(既存の `expectDraftSaved` と同じ)。保存するのは失敗したテストのトレースだけ・3 日(FR-013)。記録には件数・真偽値・ミリ秒・原因の要約だけ(data-model.md) | ✅ |
| III. プライバシー | トレース・ログに入るのは架空の利用者(`@example.com`、自動生成のハンドル)と固定の文章「8かのぶん」だけ(FR-011)。診断のログは真偽値とミリ秒だけ。アーティファクトは公開されるものとして扱う | ✅ |
| IV. データの保全 | 書きかけの保護の動作は変えない。A で分かる「0.5 秒以内に閉じると入力が残らない」ことは、利用者に見える動作の判断が要るため、本 Feature で直さず人間に提案する(spec Out of Scope・data-model.md §6) | ✅(提案として記録) |
| V. TDD | アプリの動作は変えない(テストの前提だけをそろえる)。原因の確かめ(A)を直す前に行い、アプリの不具合だった場合だけ、再現して失敗するテストを先に足す(FR-007)。テストの削除・skip・期待値の緩和・`retries` の追加をしない | ✅ |
| VI. シンプルさ | 直すのは 1 行。測定の仕組みは使い捨てのワークフローと診断用のテストで、main に残さない。`ci.yml` に設定項目を足さない | ✅ |
| VII. DRY | 待ち方は既存の `expectDraftSaved` を使う(FR-005)。診断用のテストが IndexedDB を 1 回だけ読むために、`expectDraftSaved` の中身を `hasDraft` に切り出し、読む知識を写さない(D1)。測定用のワークフローは `ci.yml` の手順を写すが、一時的なため共通化しない(052 と同じ。削除するまでの重複として記録) | ✅(重複の理由を記録) |
| VIII. 明示的なエラー処理 | 原因不明のまま上限・待ち・再試行を足さない(FR-008)。診断の C は時間で失敗させないが、書かれないまま 15 秒経てば `expect.poll` の失敗として表に出す。`retries: 0` のまま | ✅ |
| Web プラットフォーム要件 | 対象テストが確かめる「360px で横にはみ出さない」を変えない | ✅ |
| 開発ワークフロー(ADR) | 技術スタック・実行時依存・保存形式・セキュリティの判断に当たる変更は main に残らない。ADR は不要(research.md §7) | ✅ |

違反なし。Complexity Tracking は空。

**Phase 1 の後の再確認**: research.md・data-model.md・contracts/・quickstart.md を作った後も、上の判定は変わらない。✅

## 扱うデータ・想定される脅威・対策(憲章 I)

### 扱うデータ

- **E2E のテスト用のデータ**: `e2e/helpers/seed-session.ts` が作る利用者(`uniqueHandle('dia')`、`@example.com`)とセッション。CI のジョブの DB の中だけにあり、ジョブとともに消える。
- **端末の書きかけ**: ブラウザの IndexedDB `diary-drafts` の、固定の文章「8かのぶん」(2026-11-08)。Playwright の使い捨てのブラウザの文脈の中だけにある。テストは読むだけで、形を変えない。
- **トレース(`trace.zip`)**: 失敗したテストの画面と通信の記録(テスト用のセッションの Cookie を含む)。環境変数・`.env`・サーバーのログは含まない。
- **診断のログ**: `[054-timing]` の行(プロジェクト名・真偽値・ミリ秒だけ)。
- **測定の記録**: `measurements.md`(run の ID・コミット・件数・判定・原因の要約。data-model.md)。

### 想定される脅威と対策

| # | 脅威 | 対策 |
|---|---|---|
| T1 | 公開リポジトリのアーティファクト・ログから、本物の個人情報・日記の内容が漏れる | E2E は架空のデータだけを使う(FR-011)。診断のログに本文・ハンドル・メールアドレスを出さない(D2)。保存したトレースを開いて、架空のデータだけであることを確かめる(quickstart.md Q4) |
| T2 | CI の秘密情報がトレース・ログ・アーティファクトに入る | `secrets.*` を使わない。鍵は実行のたびに生成し、ブラウザには渡らない。アップロードを `test-results/**/trace.zip` だけに絞る。`persist-credentials: false`(RW3・RW4)。トレースに `ghs_`・`github_pat_`・鍵の名前がないことを確かめる(Q4) |
| T3 | トレースの中のテスト用のセッションの Cookie が悪用される | セッションはジョブの DB にだけあり、ジョブとともに消える。接続先は `localhost`。保存は 3 日、記録の後に削除する(FR-013) |
| T4 | 測定用のワークフロー・診断用のテストが main に入り、重い実行やアーティファクトの公開が続く | トリガーはフィーチャーブランチへの push だけ(RW1)。段階 2 の前に診断用のテストを、PR の前にワークフローを削除し、`git diff origin/main --name-only` で確かめる(Q7) |
| T5 | 新しい Action(`actions/upload-artifact`)のサプライチェーンの危険 | GitHub 公式、既知の脆弱性の公表なし(052 で 2026-12-29 に確認)。測定用のワークフローでだけ使い、main に残さない |
| T6 | 測定用のワークフローで本番への自動デプロイが動く | 名前が `CI` でなく main で動かないため、`deploy.yml`(`workflows: [CI]`・main の push の成功だけ)は動かない。`deploy.yml`・`ci.yml` を変えない |
| T7 | 待ちを変えて、書きかけが失われる本当の不具合(憲章 IV)を隠す | 直す前に A・B で「書かれなければ案内が出ない・書かれれば出る」ことを確かめ、原因がテストの前提であることを示してから直す(FR-001・FR-008)。A が示すアプリの動作は人間に提案する(data-model.md §6) |
| T8 | 診断用のテストが端末に余分なデータを作る | `hasDraft` は DB がないときに作成を取り消す(既存の処理のまま)。ブラウザの文脈はテストごとに捨てられる |

## Project Structure

### Documentation (this feature)

```text
specs/054-fix-draft-guide-e2e/
├── spec.md
├── plan.md              # 本ファイル
├── research.md          # Phase 0
├── data-model.md        # Phase 1(原因の確認と測定の記録の形)
├── quickstart.md        # Phase 1(確認・測定の手順)
├── contracts/
│   ├── repeat-workflow.md   # 測定用のワークフローの規則
│   └── e2e-changes.md       # 診断用のテスト・helper・対象テストの変更の規則
├── measurements.md      # 実装の段階で作る(記録)
├── checklists/requirements.md
└── tasks.md             # /speckit-tasks
```

### Source Code (repository root)

```text
e2e/
├── diary.spec.ts            # :85 の固定の待ちを expectDraftSaved に置き換える(main に残る)
├── helpers/draft.ts         # 読む処理を hasDraft に切り出す(動作は同じ。main に残る)
└── draft-close-054.spec.ts  # 一時的(診断用。段階 2 の前に削除する)

.github/workflows/
└── e2e-repeat-054.yml       # 一時的(測定の間だけ。PR の前に削除する)
```

**Structure Decision**: 原因の確認と測定は、フィーチャーブランチにだけ置く使い捨てのテストとワークフローで行う。main に残る変更はテストの 1 行と helper の切り出し、文書だけ。

## 原因ごとの対応(FR-005〜FR-008)

| 確かめた原因 | 対応 |
|---|---|
| 書き込みが終わる前にタブを閉じた(A が再現・B が成功、research.md §2 の判定の規則) | `:85` を `expectDraftSaved(page, '8かのぶん')` に置き換える(D3)。同じファイルで書きかけを前提にする他の箇所は置き換え済み(`:42`・`:67`)のため、変えるのは `:85` だけ |
| アプリの不具合(B でも案内が出ない、書かれているのに案内に出ない、など) | 不具合を再現して修正の前に失敗するテストを先に足し、`apps/web/src/` を最小の変更で直す(FR-007)。案内・記入画面・書き込みの見た目と動作は必要な範囲を超えて変えない |
| 2 枚目のタブの API の遅れ(044 §11)が重なった | 開発サーバーの遅れそのものは対象外。テストの側に取れる対応がなければ、記録して人間に確かめる |
| 特定できない(A が再現しない、など) | 推測で直さない。分かったこと・分からなかったことと再現率を記録し、人間に確かめる(FR-008) |

## Complexity Tracking

> **Fill ONLY if Constitution Check has violations that must be justified**

(違反なし)
