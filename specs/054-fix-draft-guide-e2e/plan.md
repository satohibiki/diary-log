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

5. **webkit の失敗を確かめて直す(US3。2026-12-30 の判断 B)**: 直した後の webkit で、1 枚目のタブの書きかけが 15 秒たっても書かれない失敗が 1 / 60 起きた(measurements.md §4(続き))。一時的な診断用のテスト `e2e/draft-webkit-054.spec.ts`(W1: 今の読み方、W2: 読み込みの後に読む)で、入力の直後と終わりの時点の画面の状態(読み込みの完了・エラーの表示・文章欄の値・書きかけ)を記録し、CI の webkit で各 180 回実行する(段階 3)。記録から「テスト側(H3)」「アプリ側(H1・H2・H4)」「特定できない」を判定し(research.md §9)、テスト側なら `expectDraftSaved` の読み方を、アプリ側なら再現するテストを先に書いてから記入画面を直す(research.md §10)。直した後、段階 2 と同じ 4 プロジェクト × 60 回で 0 件を確かめる(段階 4)。
6. **`minimatch` を更新する(US4。2026-12-30 の判断 2)**: push の前のチェックの `npm audit` が `minimatch` 11.0.10 の脆弱性(GHSA-p9q2-3w37-w9wr)で失敗し、どの担当も push できない。影響を受けない版は、`minimatch` が直接使う 2 つの依存(`brace-expansion`・`@isaacs/nonrecursive-glob-match`)の新しい版を必要とするため、**`minimatch` だけの更新はできない**(research.md §11)。FR-021 に従い、3 つの更新(`npm audit fix`、`--force` なし、lockfile だけ)を許すかを人間に確かめ、許されたら最初の push に含める。

7. **診断の対象を広げる(US3 の続き。2026-12-31 の人間の判断「案 1」)**: 段階 3 の 2 回で判定は「特定できない」だった(H3 は否定、記録のある失敗は H4 の形の 1 件、記録のない `:42` で 2 件)。一時的な helper `e2e/helpers/diag-054.ts` の自動の fixture で、`diary.spec.ts` のすべてのテストに記録(`idb`・`dom`・記入画面の作り直し・URL の変化)を付け、失敗したときだけ 1 行を出す。`diary.spec.ts` は import の 1 行だけを一時的に変える。上限は 2 回で、判定できなければ止まって人間に確かめる(research.md §12、contracts D7・RW9)。

依存の更新は、既存の開発用の依存の版の更新だけ(追加・削除なし。research.md §11)。新しい実行時依存はない。`actions/upload-artifact@v7` を測定用のワークフローでだけ使う(052 で確認済み。research.md §4)。

## Technical Context

**Language/Version**: TypeScript 6.0 / Node.js 26(`.nvmrc`)。変更は E2E のテスト(TypeScript)、一時的なワークフロー(YAML)、Markdown の記録

**Primary Dependencies**: `@playwright/test` ^1.65(既存)。GitHub Actions: `actions/checkout@v5`・`actions/setup-node@v5`(既存)、`actions/upload-artifact@v7`(測定用のワークフローでだけ)

**Storage**: ブラウザの IndexedDB `diary-drafts`(既存。形は変えない。テストから読むだけ)。PostgreSQL 18(CI のジョブごと、テスト用)。スキーマの変更なし

**Testing**: Playwright(E2E。4 プロジェクト: chromium・firefox・webkit・mobile-360)、Vitest(`scripts/tests/workflows.test.ts` は既存のまま通ること)

**Target Platform**: GitHub Actions `ubuntu-latest`(通常の CI の `e2e` ジョブと同じ)

**Project Type**: Web アプリ(`apps/web`・`apps/server`・`packages/shared` のモノレポ)。main に残る変更は `e2e/diary.spec.ts`・`e2e/helpers/draft.ts`・`specs/054-*/` だけ

**Performance Goals**: 測定の 1 回の実行(6 台)が 1 台 10 分程度で終わること(research.md §3 の見積もり)

**Constraints**(2026-12-31 改訂。アプリは、US3 で原因がアプリ側と判定された場合だけ、FR-018・FR-019 の範囲で変える。依存は US4 の `minimatch` とその 2 つの依存だけ): `playwright.config.ts`(`workers`・`retries: 0`・`expect.timeout` 15 秒・`trace`)・`ci.yml`・`deploy.yml` を変えない(FR-002・FR-009、045 C4)。テストの削除・skip・再試行・期待値の緩和・待ちの上限の変更・固定の待ちの延長をしない(FR-006・FR-008)。手元の実行を CI の再現率の代わりにしない(FR-002)。アプリの書きかけの書き込みのタイミング(029)を変えない(spec Out of Scope)

**Scale/Scope**: 対象テスト 1 件、置き換えは 1 行。段階 1 は 1 台 90 件(6 + 診断 3 × 10)、段階 2 は 1 台 240 件(6 × 4 × 10)

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| 原則 | 確認 | 結果 |
|---|---|---|
| I. セキュリティ最優先 | 下の「扱うデータ・想定される脅威・対策」を設けた。測定用のワークフローは `secrets.*` を使わず、鍵は実行のたびに生成する。`permissions: contents: read` だけ、`persist-credentials: false`。アーティファクトはトレースだけ(RW3・RW4) | ✅ |
| II. データの最小化 | 端末に保持するデータ(保存前の書きかけ)を増やさない。テストは IndexedDB を読むだけで、DB がなければ作らない(既存の `expectDraftSaved` と同じ)。保存するのは失敗したテストのトレースだけ・3 日(FR-013)。記録には件数・真偽値・ミリ秒・原因の要約だけ(data-model.md) | ✅ |
| III. プライバシー | トレース・ログに入るのは架空の利用者(`@example.com`、自動生成のハンドル)と固定の文章「8かのぶん」だけ(FR-011)。診断のログは真偽値とミリ秒だけ。アーティファクトは公開されるものとして扱う | ✅ |
| IV. データの保全 | 書きかけの保護の動作は変えない。A で分かる「0.5 秒以内に閉じると入力が残らない」ことは、利用者に見える動作の判断が要るため、本 Feature で直さない。人間の判断(2026-12-30)で起票もしない(spec Out of Scope・data-model.md §6) | ✅(判断を記録) |
| V. TDD | アプリの動作は変えない(テストの前提だけをそろえる)。原因の確かめ(A)を直す前に行い、アプリの不具合だった場合だけ、再現して失敗するテストを先に足す(FR-007)。テストの削除・skip・期待値の緩和・`retries` の追加をしない | ✅ |
| VI. シンプルさ | 直すのは 1 行。測定の仕組みは使い捨てのワークフローと診断用のテストで、main に残さない。`ci.yml` に設定項目を足さない | ✅ |
| VII. DRY | 待ち方は既存の `expectDraftSaved` を使う(FR-005)。診断用のテストが IndexedDB を 1 回だけ読むために、`expectDraftSaved` の中身を `hasDraft` に切り出し、読む知識を写さない(D1)。測定用のワークフローは `ci.yml` の手順を写すが、一時的なため共通化しない(052 と同じ。削除するまでの重複として記録) | ✅(重複の理由を記録) |
| I(改訂). 依存の脆弱性 | `minimatch` の既知の脆弱性を残したまま push しない。`--no-verify` を使わない(FR-023)。更新は同じメジャー版の中で、`--force` を使わない。`minimatch` だけで更新できないことを記録し、2 つの依存の更新を人間に確かめる(FR-021、research.md §11)。2026-12-31 に人間が 3 つの更新を認めた(判断 1) | ✅(2026-12-31) |
| IV(改訂). webkit の失敗 | 原因がアプリ側(入力が書きかけとして書かれない)なら、憲章 IV に反する不具合として本件で直す(FR-018)。書き込みのタイミング・書きかけの項目・見た目は変えない(FR-019)。端末に保持するデータを増やさない(憲章 II) | ✅ |
| V(改訂). webkit の失敗 | 原因を診断(W1・W2)で確かめてから直す。アプリ側なら再現して修正の前に失敗するテストを先に書く(FR-018)。テスト側なら確かめる内容を変えない(FR-017) | ✅ |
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
| T7 | 待ちを変えて、書きかけが失われる本当の不具合(憲章 IV)を隠す | 直す前に A・B で「書かれなければ案内が出ない・書かれれば出る」ことを確かめ、原因がテストの前提であることを示してから直す(FR-001・FR-008)。A が示すアプリの動作は、人間の判断(2026-12-30)で起票しないことを記録する(data-model.md §6) |
| T9 | 依存の更新で、lint・型の確認・テストの結果が黙って変わる(検査が弱まる) | 更新の前後で lint の対象のファイルと指摘の件数を比べる(US4-4)。`npm run verify` と PR の CI の E2E 全件で確かめる(research.md §11) |
| T10 | 依存の更新が、`minimatch` を超えて広がる(サプライチェーンの範囲が広がる) | `--force` を使わない。lockfile の差分が 3 つの依存の版(と `resolved`・`integrity`)だけであることを確かめる。`package.json` は変えない。2 つの依存を更新することは人間に確かめる(FR-021) |
| T11 | webkit の修正で、記入画面の動作が必要以上に変わる、または読み込みの失敗を隠す | FR-019 の範囲(書き込みのタイミング・項目・見た目を変えない)。再現するテストを先に書く。読み込みの失敗はエラーとして表示する(憲章 VIII)。直し方に「読み込みまで入力できない」を選ぶ場合は、利用者に見える変化のため plan を改訂して監査を受ける(research.md §10) |
| T12 | 一時的な import の変更(`diary.spec.ts`)や診断の helper が main に残る | T024 の前に戻し・削除し、T025 で `git diff origin/main -- e2e/diary.spec.ts` が `:85` の置き換えとコメントだけであることを確かめる |
| T13 | 診断のログに本文・文言・URL の中身が入る | 記録は種類・時刻・長さ・真偽値だけ(contracts D7)。失敗したときだけ出す |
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
├── draft-close-054.spec.ts  # 一時的(診断用。段階 2 の前に削除済み)
└── draft-webkit-054.spec.ts # 一時的(webkit の診断用。段階 4 の前に削除する)

apps/web/src/features/diary/  # US3 で原因がアプリ側の場合だけ(DiaryForm.tsx など。再現するテストを先に書く)
package-lock.json             # US4: minimatch・brace-expansion・@isaacs/nonrecursive-glob-match の版だけ(人間の判断の後)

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
| (webkit・段階 3)テスト側(H3。research.md §9) | `expectDraftSaved` の読み方を、アプリの最初の DB の作成と競合しない形に直す。使うすべてのテストに当たる(FR-017、research.md §10) |
| (webkit・段階 3)アプリ側(H1・H2・H4) | 再現して修正の前に失敗するテストを先に書き、記入画面を FR-019 の範囲で直す(FR-018、research.md §10) |
| (webkit・段階 3)失敗 0 件・記録から判定できない | 推測で直さない。記録して人間に確かめる(FR-016) |
| 特定できない(A が再現しない、など) | 推測で直さない。分かったこと・分からなかったことと再現率を記録し、人間に確かめる(FR-008) |

## Complexity Tracking

> **Fill ONLY if Constitution Check has violations that must be justified**

(違反なし)
