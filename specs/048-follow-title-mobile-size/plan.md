# Implementation Plan: フォローの画面の一覧の見出しをスマートフォンで小さくする

**Branch**: `048-follow-title-mobile-size` | **Date**: 2026-12-27 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/048-follow-title-mobile-size/spec.md`

## Summary

Web の見た目だけの変更。部品(`ConnectionsPage.tsx`)・サーバー・共有の型・保存形式・依存・ルートは変えない。

- `apps/web/src/styles.css` の 046 のスマートフォン用メディアクエリ `@media (max-width: 30rem)`(h1 を `1.25rem` にする規則)の中に、`.connections h2 { font-size: 1.125rem; }` を1つ足す(research.md §1〜§3)。
- 境目は 046 と同じ `30rem`(480px)。大きさは 042 の日記の見出し(`.diary-page__heading h2`)と同じ `1.125rem`(18px 相当)。PC の幅(481px 以上)では今の大きさ(ブラウザーの既定、`1.5em` = 24px 相当)のまま。
- 5つの一覧(「承認待ちの申請」「フォロワー」「フォロー中」「申請中」「ブロック中」)は同じ部品 `UserList` で描かれ、`div.connections` の中の h2 はこの5つだけなので、1つの規則で5つすべてに当たる(FR-002・FR-003)。
- 確かめ方は 046 と同じ: 新規 E2E `e2e/follow-title-mobile-size.spec.ts` で 360px / 480px / 481px / 1280px の計算後の `font-size` を確かめる(research.md §4)。

## Technical Context

**Language/Version**: CSS(既存と同じ)、テストは TypeScript 6.0(strict)

**Primary Dependencies**: 既存のみ(React 19、Vite 8、Vitest、Playwright)。追加なし(research.md §5)

**Storage**: 変更なし(data-model.md)

**Testing**:
- Playwright: 新規 `e2e/follow-title-mobile-size.spec.ts`(360px・480px・481px・1280px の見出しの大きさ、本文・ボタンが変わらない、ほかの画面の h2 が変わらない、文字 200%)
- Vitest(jsdom、Web): `apps/web/tests/social.test.tsx` の `describe('ConnectionsPage')` に、CSS の規則が前提とする構造(5つの h2 が `.connections` の中にあり、h1 の下に並び、各 `section` の名前になる)を確かめるテストを追加(US1-7、contracts/ui.md C2)
- 既存テストの変更: なし(research.md §6)

**Target Platform**: Chrome、Edge、Firefox、Safari の最新安定版。幅 360px 以上

**Project Type**: Web アプリ(npm workspaces: `apps/web`、`apps/server`、`packages/shared`)。本機能は `apps/web/src/styles.css` だけを変える

**Performance Goals**: 影響なし(CSS の規則1つ)

**Constraints**:
- 大きさは `rem` で決め、ブラウザーの文字の大きさの設定に従う(FR-004)
- 境目は 046 と同じ `30rem`。新しい境目・新しい大きさの値を増やさない(憲章 VI)
- CSP・`style` 属性・インラインのスクリプトを増やさない
- フォローの画面以外の h2、フォローの画面の h1・本文・ボタン・空のときの文言の大きさは変えない(FR-005)

**Scale/Scope**: 変更 `apps/web/src/styles.css`(規則1つとコメント)。テストの追加 2 ファイル(新規 E2E 1、既存の単体テストへの追加 1)

## 作業メモ(新しい作業ディレクトリで始めるとき)

- **push の前に `npm ci` を実行する**。`.githooks/pre-push` は `npm run verify`(`tsc` による型検査・lint・vitest・audit・secrets)を実行するため、依存を入れていない新しい作業ディレクトリでは `tsc` が見つからず push できない。
- E2E は pre-push では動かない。push の前に、tasks.md の「push の区切り」に書いた E2E をローカルで実行する。

## 扱うデータ・想定される脅威・対策(憲章 I)

### 扱うデータ

| データ | どこにあるか | 扱い |
|---|---|---|
| フォロー・フォロワー・申請・ブロックの一覧(ニックネーム・ID) | 既存の応答(`GET /me/following`、`GET /me/followers`、`GET /me/blocks`) | 今と同じく表示するだけ。本機能は見出しの文字の大きさだけを変え、一覧の中身・取得・操作に触れない |

新しく保存・送受信するデータ、新しい個人情報、新しい外部からの入力はない(憲章 II・III、FR-006)。

### 想定される脅威と対策

| # | 脅威 | 対策 | 確認 |
|---|---|---|---|
| T1 | **見出しが本文より小さくなる・文字 200% で横スクロールが出る**(読みにくさ、WCAG 1.4.4・1.4.10) | `px` ではなく `rem` で決める。`1.125rem` は本文(`1rem`)より常に大きい。折り返しの性質は変えない | E2E: 360px・文字 200% で h2 が本文より大きく、画面に横スクロールが出ない(SC-003) |
| T2 | **規則がほかの画面の h2 に漏れる**(プロフィール・セキュリティ設定・今日のページなどの見た目が変わる。スコープ外) | セレクターを `.connections h2` に限る。`.connections` はフォローの画面の部品だけが使うクラス(research.md §2) | E2E: 360px でプロフィール・セキュリティ設定・プライバシーの説明の h2 が 1280px と同じ大きさ(US1-6、SC-004) |
| T3 | **見出しの構造・読み上げが変わる**(スクリーンリーダーの利用者が一覧を見つけにくくなる) | DOM・`aria-labelledby` を変えない。CSS だけを変える | 単体テスト: h1 の下に5つの h2、各 `section` の名前が見出しの文言(US1-7) |
| T4 | 権限・応答の内容が変わる | サーバー・部品を変えない | 既存のサーバーのテスト・`social.spec.ts` を変えずに通す(FR-006) |
| T5 | 新しい依存の脆弱性 | 依存を追加しない | `npm audit`(品質ゲート) |

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*(憲章 v4.0.0)

| 原則 | 判定 | 根拠 |
|---|---|---|
| I. セキュリティ最優先 | PASS | 上の節に扱うデータ・脅威・対策を記載。権限・通信・CSP・URL を変えない |
| II. サーバー保存とデータの最小化 | PASS | 保存・送受信するデータを増やさない。サーバー・DDL・型の変更なし |
| III. プライバシー保護 | PASS | 他人に見える範囲は変わらない。外部から読み込むものは増えない |
| IV. データの保全と可搬性 | PASS(対象外) | 入力・保存形式に触れない |
| V. テスト駆動開発 | PASS | tasks.md で実装(CSS)の前に E2E を置き、変更前に失敗することを確かめる。見た目だけの調整(TDD の対象外)だが 046 と同じく計算後の大きさを自動テストで確かめる。既存テストの変更・緩和はない(research.md §6) |
| VI. シンプルさ | PASS | 依存・設定・部品の変更なし。既存の境目(`30rem`)と既存の大きさ(`1.125rem`)を再利用し、046 の同じメディアクエリの中に規則を1つ足すだけ |
| VII. DRY | PASS | 5つの一覧は同じ部品で、1つの規則で5つに当たる(FR-003)。メディアクエリを新しく書かず 046 のブロックに入れるので、境目の値は1か所のまま。`1.125rem` は 042 の日記の見出しと同じ値だが、要素が別でセレクターの文脈も異なるため、変数にはしない(research.md §3) |
| VIII. 明示的なエラー処理 | PASS(対象外) | エラーの表示(`ErrorMessage`)は変えない |
| Web プラットフォーム要件 | PASS | 360px・文字 200% で横スクロールなし、見出しの構造と読み上げを変えない、色に触れない(FR-004・FR-005) |

**Post-design re-check**(Phase 1 の後): 違反なし。Complexity Tracking は空。

## Project Structure

### Documentation (this feature)

```text
specs/048-follow-title-mobile-size/
├── plan.md              # This file
├── research.md          # Phase 0
├── data-model.md        # Phase 1(データの変更なしの確認)
├── quickstart.md        # Phase 1
├── contracts/
│   └── ui.md            # Phase 1(見た目と DOM の約束)
├── checklists/
│   └── requirements.md  # 要件定義で作成済み
└── tasks.md             # Phase 2(/speckit-tasks)
```

ADR は作らない(技術スタック・依存・保存形式・セキュリティの判断・憲章からの逸脱のいずれもないため)。

### Source Code (repository root)

```text
apps/web/src/
└── styles.css                    # 変更: 046 の @media (max-width: 30rem) に .connections h2 を追加

apps/web/tests/
└── social.test.tsx               # 追加: ConnectionsPage の見出しの構造(US1-7)

e2e/
└── follow-title-mobile-size.spec.ts  # 新規: 見出しの大きさ(US1-1〜US1-6)
```

**Structure Decision**: 部品(`apps/web/src/features/social/ConnectionsPage.tsx`)にクラスを足さず、既存の `div.connections` を使う。`.connections` の中の h2 は `UserList` の見出しだけであり(research.md §2)、部品を変えずに済む方が変更が小さい(憲章 VI)。

## Complexity Tracking

> **Fill ONLY if Constitution Check has violations that must be justified**

違反なし。
