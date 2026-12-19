# Implementation Plan: タグを色とりどりの紙の付箋風の見た目にし、タグ欄に「+」ボタンを加える

**Branch**: `037-tag-sticky-note-style` | **Date**: 2026-12-19 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/037-tag-sticky-note-style/spec.md`

## Summary

タグを表示する2つの部品(記入画面・検索画面のタグ欄 `TagInput` のチップ、閲覧画面の `DiaryTags`)を、同じ「付箋」の見た目(紙の色の地・角張った四角形・影・わずかな傾き)にし、`TagInput` の入力欄の横に「+」(タグを追加)のボタンを置く。

- **色の決め方**: 新しい関数 `tagColor(tag)`(`apps/web/src/lib/tag-color.ts`)が、022 の `tagKey(tag)` を FNV-1a(32bit)でハッシュし、`TAG_COLOR_COUNT = 6` で割った余り(0〜5)を返す。部品はこの値を `data-color` 属性に出し、色は CSS の `.sticky-note[data-color='N']` で付ける。CSP が `style-src 'self'` のため `style` 属性は使わない。色は保存しない(research.md §1、§2)。
- **配色**: 6色(黄・桃・青・緑・橙・紫)を `:root` の `--note-0`〜`--note-5` に、暗い配色の値を `@media (prefers-color-scheme: dark)` に定義する。文字は既存の `--fg`。文字と地のコントラストは明るい配色で 11.30:1 以上、暗い配色で 6.59:1 以上(research.md §3)。
- **影・傾き**: 影は `--note-shadow`(明暗で値を変える)。傾きはリストの中の位置で 4 通り(−1.5°、+1°、−0.75°、+1.5°)を CSS の `:nth-child(4n+k)` で付け、JavaScript は使わない(research.md §4)。
- **「+」ボタン**: `TagInput` の入力欄と同じ行の右に、032 と同じ `button.icon-link`(44px)と名前の吹き出し(`.icon-link__name`「タグを追加」、`useDismissibleNames()`)で置く。アイコンは `components/icons.tsx` に `PlusIcon` を加える。押したときは、Enter で候補を選んでいないときと**同じ関数** `commitField()` を呼び、入力欄へフォーカスを戻す(research.md §5、§6)。
- **保存**: 「+」はタグ欄の値(親の state)を変えるだけで、要求を送らない。記入画面では既存の書きかけの一時保持(022、`writeDraft`)にそのまま載る(FR-015)。
- **依存・サーバー・保存形式**: 依存の追加なし。サーバー・API・DDL・共有の型・保存形式・エクスポート・マイグレーションの変更なし。新しい個人情報なし。ADR なし(research.md §8)。

## Technical Context

**Language/Version**: TypeScript 6.0(strict)、Node.js 26、CSS(既存と同じ)

**Primary Dependencies**:
- 既存: React 19、React Router、Vite 8(Web)、`@diary/shared` の `tagKey`・`splitTagInput`(022)
- 追加: なし

**Storage**: 変更なし。付箋の色は表示のたびにタグの文字から計算し、どこにも保存しない(data-model.md)

**Testing**:
- Vitest(jsdom): 新規 `apps/web/tests/tag-color.test.ts`(関数の決定性・範囲・正規化・全色の出現)、新規 `apps/web/tests/sticky-note-look.test.ts`(styles.css の配色のコントラスト・色の数・傾きの上限。`cover-look.test.ts` と同じ読み方)、既存 `tag-input.test.tsx`・`diary-tags.test.tsx`・`diary-editor.test.tsx`・`search-page.test.tsx` に追加
- Playwright: 新規 `e2e/tag-sticky-notes.spec.ts`。既存 `e2e/diary-tags-search.spec.ts` を変えずに通し、`e2e/accessibility.spec.ts` は Tab の順の1か所(E1)だけを直して通す(SC-007、下の「既存テストの扱い」)

**Target Platform**: Chrome、Edge、Firefox、Safari の最新安定版。幅 360px 以上

**Project Type**: Web アプリ(npm workspaces: `apps/web`、`apps/server`、`packages/shared`)。本機能は `apps/web` と `e2e/` だけ

**Performance Goals**: 要求の数は変わらない。ハッシュはタグ1つにつき 20 文字程度の文字列の1回の走査で、描画のたびに計算してよい(メモ化しない)

**Constraints**:
- CSP(`style-src 'self'`)を変えない。`style` 属性・インラインのスクリプト・外部の画像・フォントを使わない(FR-018)
- 022 の確定の規則・メッセージ・名前(「タグ「〇〇」を外す」「〇〇 のタグで検索」)・役割を変えない(FR-016、FR-021)。既存の E2E の `getByRole(..., { name })` と `'#旅行'` の文字の確認をそのまま通す
- 付箋の文字は React の文字列としてだけ描く(FR-017)

**Scale/Scope**: 新規 `lib/tag-color.ts`・2つの単体テスト・1つの E2E。変更 `TagInput.tsx`・`DiaryTags.tsx`・`icons.tsx`・`styles.css`

## 扱うデータ・想定される脅威・対策(憲章 I)

### 扱うデータ

| データ | どこにあるか | 扱い |
|---|---|---|
| タグの文字(022、既存) | 日記の応答 → 画面の state、記入中は親の state と書きかけ(022 の一時保持) | 今のまま。色の計算の入力に使うが、計算は画面の中だけで、送信・保存・ログ出力しない |
| 付箋の色の番号(0〜5) | 描画のたびに `tagColor()` で計算し、DOM の `data-color` 属性に出す | 保存しない・送信しない。番号は色の種類であり、タグの文字を復元できない |
| 入力欄の文字(022、既存) | `TagInput` の state | 今のまま。「+」は Enter と同じ関数で確定するだけで、要求を送らない |

新しく保存・送信するデータ・個人情報はない(憲章 II)。

### 想定される脅威と対策

| # | 脅威 | 対策 | 確認 |
|---|---|---|---|
| T1 | **タグの文字がスクリプト・マークアップとして解釈される**(付箋化で `dangerouslySetInnerHTML` や属性への埋め込みが入る) | タグの文字は今と同じく React の子(文字列)としてだけ描く。`data-color` には数値(0〜5)だけを出し、タグの文字を属性・クラス名・CSS に入れない | `tag-input.test.tsx` の既存の `<script>` の件、`diary-tags.test.tsx` に追加する `<img onerror>` の件(`data-color` が数字だけ) |
| T2 | **色を付けるために CSP を緩める**(`style` 属性のための `'unsafe-inline'`) | 色は `data-color` 属性 + 外部の CSS ファイルの規則で付ける。`style` 属性を使わない。CSP は変えない | 単体(要素に `style` 属性がない)、既存の CSP の E2E |
| T3 | **タグの文字が外部・ログへ出る**(色の計算を外部のサービス・ライブラリに頼る、計算の失敗をログに出す) | ハッシュは自前の数行の関数(依存なし)。例外を投げる経路がなく、ログを出さない(FR-019) | `tag-color.ts` のレビュー、依存の追加なし |
| T4 | **「+」で日記が保存される・送信される**(フォームの中のボタンの既定の `type="submit"`) | 「+」は `type="button"`。押したときに要求を送らない(FR-015)。記入画面・検索画面のフォームを送信しない | 単体(押しても `fetch` が呼ばれない、`onSubmit` が呼ばれない)、E2E(押した後に再読み込みすると保存前のまま。保存ボタンで保存される) |
| T5 | **「+」で確定したタグが、保存の失敗・タブの終了で消える**(憲章 IV) | 「+」は Enter と同じく親の `onChange` を呼ぶため、記入画面の既存の書きかけの保存(`writeDraft`)の対象になる | `diary-editor.test.tsx`(「+」の後に書きかけにタグが入る) |
| T6 | **確定の規則が二重になり、「+」だけ 022 の上限・文字の検査を通らない** | Enter(候補を選んでいないとき)・「+」・保存時の `commit()` の3つが同じ `commitField()` を呼ぶ(憲章 VII) | `tag-input.test.tsx`(同じ入力で Enter と「+」の結果が一致する表のテスト。SC-005) |
| T7 | **IME の変換途中の文字が二重に加わる** | 「+」の `mousedown` で既定の動作を止めない(入力欄のフォーカスが外れて変換が確定してから `click` が来る)。キー操作の `isComposing` の扱いは今のまま | `tag-input.test.tsx`(変換中の `change` の後に「+」で1つだけ加わる)、手動確認(quickstart.md) |
| T8 | 新しい依存の脆弱性 | 依存を追加しない | `npm audit`(品質ゲート) |

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| 原則 | 判定 | 根拠 |
|---|---|---|
| I. セキュリティ最優先 | PASS | 上の節に扱うデータ・脅威・対策を記載。タグの文字は文字列としてだけ描く(T1)。CSP を変えない(T2)。新しい外部から入る値・権限・要求はない |
| II. サーバー保存とデータの最小化 | PASS | 色は保存しない(人間の回答 Q1 = A)。保存形式・エクスポート・マイグレーションは変えない |
| III. プライバシー保護 | PASS | タグの文字を外部へ送らず、ログに出さない(T3)。アイコン・CSS は同じ配信元(バンドル)。タグを閲覧できる人の範囲は変えない(FR-020) |
| IV. データの保全と可搬性 | PASS | 「+」で確定したタグは既存の書きかけの一時保持の対象(T5)。保存は日記の保存ボタン(Q2 = A) |
| V. TDD | PASS | tasks.md で各実装タスクの前に失敗するテストのタスクを置く。見た目だけの CSS は TDD の対象外だが、配色の値・傾きの上限は単体で、付箋の4特徴・幅は E2E で確かめる。既存テストの期待値は、仕様変更(FR-014)による E1 の1か所を除いて変えない。E1 は確認を足す変更で、理由を記録した(下の「既存テストの扱い」) |
| VI. KISS・YAGNI | PASS | 依存なし。色の番号は1つの関数、傾きは CSS の位置だけ。色の選択・設定項目・汎用の付箋部品は作らない |
| VII. DRY | PASS | 色の決め方は `tagColor()` の1か所、色の値は `:root` の1か所。付箋の見た目は `.sticky-note` の1つの規則を両方の部品が使う。確定の規則は `commitField()` の1か所。吹き出しは 032 の `.icon-link` と `useDismissibleNames()` を再利用 |
| VIII. 明示的なエラー処理 | PASS | 「+」の失敗(上限など)は 022 と同じ `role="alert"` のメッセージを示し、入力欄に残す。`tagColor()` は失敗しない純粋な関数で、既定値でエラーを隠す箇所はない |
| Web プラットフォーム要件 | PASS | 360px・タグ10個×20文字で横スクロールなし(research.md §4)。「+」はキーボードで押せ、名前は読み上げ・フォーカス・ホバーで分かる。明暗の両方で AA |
| 開発ワークフロー(ADR) | PASS(ADR 不要) | 依存・保存形式・API の変更、新しいセキュリティの判断、憲章からの逸脱はない |

**再確認(Phase 1 の設計後)**: すべて PASS。違反はなく、Complexity Tracking は不要。

## 判断の記録(spec が計画に任せたこと、申し送りの論点)

- **色の組の数と色**: 6色。黄 `#fff1a6`・桃 `#ffd5df`・青 `#cfe6fb`・緑 `#d6efc7`・橙 `#ffdcbc`・紫 `#e5dbfa`(明るい配色)、黄 `#5a4f1c`・桃 `#5c2c3a`・青 `#21405b`・緑 `#2c4d2d`・橙 `#5e3a1c`・紫 `#41345c`(暗い配色)。番号 0〜5 はこの順(research.md §3)。
- **色の決め方**: `tagColor(tag) = fnv1a32(tagKey(tag)) % 6`。`tagKey` は 022 の同一判定のキーなので、「旅行」「Travel / travel / ｔｒａｖｅｌ / #travel」など同じタグと判定されるものは必ず同じ色になる(FR-005)。例: 誕生日=0、travel=1、読書=2、ごはん=3、旅行=4、散歩=5(全色が出る。SC-002)(research.md §2)。
- **影**: 明るい配色 `0 1px 1px rgb(0 0 0 / 0.15), 0 4px 6px -3px rgb(0 0 0 / 0.3)`、暗い配色 `0 1px 1px rgb(0 0 0 / 0.5), 0 4px 8px -3px rgb(0 0 0 / 0.7)`。上端に糊の帯(上 0.3rem を `rgb(0 0 0 / 0.06)` で重ねる)。角は `border-radius: 0`(research.md §4)。
- **傾き**: リストの中の位置で −1.5°・+1°・−0.75°・+1.5° を繰り返す(最大 1.5°)。`li` に `rotate` を付ける。同じタグでも位置で傾きが変わるが、傾きは意味を持たない装飾なので許す(research.md §4)。
- **閲覧画面の「#」**: 残す(`aria-hidden` のまま)。022 の E2E(`'#旅行'` の文字の確認)と単体を変えずに通すため。付箋の見た目(地・形・影・傾き・色)は記入画面と同じで、FR-001 を満たす(research.md §7)。
- **閲覧画面の付箋のホバー・フォーカス**: 影を強め(`--note-shadow-raised`)、1px 持ち上げ、文字に下線を引く(色だけに頼らない。FR-008)。フォーカスの枠は既存の `:focus-visible`。
- **「+」の配置**: 入力欄と同じ行(`.tag-input__row`、flex)の右端。押せる範囲 44px×44px。名前の吹き出しは右端そろえ(032 の既定)。候補の一覧は行の下に出る(research.md §5)。
- **確定の共通化**: `TagInput` の中に `commitField()`(`commitTokens(splitTagInput(text), value)`)を置き、Enter(候補を選んでいないとき)・「+」・`handleRef.commit()` が呼ぶ。「+」の後に `inputRef.current?.focus()`(research.md §6)。

## 既存テストの扱い(憲章 V)

既存のテストの期待値は、下の例外1件を除いて変えない。次は変えずに通すことを tasks.md の各区切りで確かめる。

- `apps/web/tests/tag-input.test.tsx`(022 の確定・候補・キーボード操作。キーボード操作のテストは Shift+Tab で戻るため「+」の影響を受けない)
- `apps/web/tests/diary-tags.test.tsx`(名前・`#` の `aria-hidden`・`'#旅行'` の文字)
- `apps/web/tests/diary-editor.test.tsx`・`apps/web/tests/search-page.test.tsx`(タグ欄)
- `e2e/diary-tags-search.spec.ts`(`tabTo` は目的の要素まで Tab を繰り返すため影響を受けない)
- `e2e/accessibility.spec.ts`(下の例外の1か所を除く)

Backspace でチップの「外す」へ移る処理(`.tag-chip button`)は「+」を拾わないため、変更しない。

### 例外: 仕様変更で期待値を変える既存テスト(憲章 V の記録)

| # | ファイル・テスト | 今の期待値 | 新しい期待値 | 理由 |
|---|---|---|---|---|
| E1 | `e2e/accessibility.spec.ts` の `writes a diary using only the keyboard`(「022: 文章の次にタグの欄があり、その次が保存ボタン」の箇所) | タグ欄から Tab 1回で「保存する」にフォーカス | タグ欄 → Tab → 「タグを追加」(`getByRole('button', { name: 'タグを追加' })`)にフォーカス → Tab → 「保存する」にフォーカス | 037 FR-014・US3-1 による仕様変更: 「+」はキーボードで移動して押せなければならず、タブの順は入力欄の次になる(contracts/ui.md §3)。`tabindex="-1"` で順から外すと FR-014 に反するため、テストを直す |

- E1 は**確認を1つ足す変更**で、既存の確認(タグ欄のフォーカス、「保存する」のフォーカスと Enter での保存)はすべて残す。削除・無効化・期待値の緩和ではない(憲章 V)。
- コメントを「022・037: 文章の次にタグの欄、その次に「タグを追加」、その次が保存ボタン」に改め、コミットメッセージにも「037 FR-014・US3-1 による仕様変更」と書く。
- 「+」がない間は失敗するため、テストを先に書くタスク(tasks.md T011)に入れる。

上にない既存テストが失敗した場合は、実装を止めて、この節に理由を追記してから進める。

## Project Structure

### Documentation (this feature)

```text
specs/037-tag-sticky-note-style/
├── spec.md              # 仕様(確定)
├── plan.md              # この計画
├── research.md          # Phase 0: 設計上の決定と根拠
├── data-model.md        # Phase 1: 保存するデータはない。表示上の性質
├── quickstart.md        # Phase 1: 動作確認の手順
├── contracts/
│   └── ui.md            # Phase 1: 部品の約束(API は変更なし)
├── checklists/
│   └── requirements.md  # 仕様の品質チェック(既存)
└── tasks.md             # Phase 2(/speckit-tasks で作成)
```

### Source Code (repository root)

```text
apps/web/
├── src/
│   ├── lib/
│   │   └── tag-color.ts                 # 新規: TAG_COLOR_COUNT、tagColor()
│   ├── components/
│   │   └── icons.tsx                    # 変更: PlusIcon を追加
│   ├── features/diary/
│   │   ├── TagInput.tsx                 # 変更: チップを付箋に、commitField()、「+」ボタン
│   │   └── DiaryTags.tsx                # 変更: ボタンを付箋に
│   └── styles.css                       # 変更: --note-*、.sticky-note、傾き、.tag-input__row
└── tests/
    ├── tag-color.test.ts                # 新規
    ├── sticky-note-look.test.ts         # 新規
    ├── tag-input.test.tsx               # 追加
    ├── diary-tags.test.tsx              # 追加
    ├── diary-editor.test.tsx            # 追加
    └── search-page.test.tsx             # 追加

e2e/
└── tag-sticky-notes.spec.ts             # 新規
```

**Structure Decision**: 既存の `apps/web` の構成に合わせる。色の決め方は表示の知識なので `packages/shared` ではなく `apps/web/src/lib/` に置く(サーバーは色を使わない)。正規化のキーは `@diary/shared` の `tagKey` を使う。

## Complexity Tracking

違反なし。
