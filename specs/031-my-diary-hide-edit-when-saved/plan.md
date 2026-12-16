# Implementation Plan: 自分のノートで、今日の日記を保存済みなら「今日の日記を編集」のページを置かない

**Branch**: `031-my-diary-hide-edit-when-saved` | **Date**: 2026-12-16 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/031-my-diary-hide-edit-when-saved/spec.md`

## Summary

029 の今日のページのうち、今日の日記がすでにあるときのもの(見出し「今日の日記を編集」)をなくす。029 Q3 の回答を B から A に改める変更で、029 の実装から「今日の日記がある」場合の分岐を取り除くのが中心になる。029 の spec(Q3、FR-002、FR-007、FR-010 など)と 031 が食い違うところは、031 spec の「029 との差分」表を正とする(029 の spec 自体は書き換えない)。

- **今日のページを置く条件を1か所で決める**: `notebook-state.ts` の `hasTodayPage()` に「最後の日記が今日でない」を加える。`backIndex`・`sheetAt`・`canFlip`・`jump`・`jumpLoaded`・`turnLayers` はこの関数から導いているため、今日の日記があるときは自動的に「今日の日記のページの次が裏表紙」(027・028 の並び)になる。`openIndex()` も同じ規則の関数(`todayPageIn()`)を使う(research.md §1、憲章 VII)。
- **編集の分岐を取り除く**: `todayMode()` から `edit` をなくし、`todaySaved()` の置き換えの分岐を消す。`TodayPage` は `DiaryForm` を新規(`{ kind: 'new', fixedDate: true }`)でだけ使う。編集の今日のページのためにあった、保存のたびの作り直し(`version`)・「保存する」へのフォーカスの戻し(`focusSaveWhenReady`)・`onEdit` は使われなくなるので消す(research.md §2、憲章 VI)。
- **新しく書いて保存したとき**: 既存の読み直し(`GET /users/<me>/notebook?date=<今日>&limit=1`)で今日の日記を得て、`todaySaved()` で最後に加える。表示中の `index` は変えない。今日のページがあった位置(`items.length`)はそのまま今日の日記のページになり、裏表紙は同じ位置のまま(めくりの動きなし)。「保存しました」はノートの領域に出し、フォーカスは「次のページ」へ移す(research.md §3、§4)。
- **保存できたが読み直せなかったとき**: 今日のページは入力欄のない「保存済み」の表示(`saved`)にし、「保存しました。ノートのページを更新できませんでした」と「再試行」を出す。編集の入力欄には変えない(research.md §5、憲章 VIII)。
- **`?page=today` を今日の日記の保存後に開いたとき**: `openIndex()` が今日の日記のページを返し、開いた直後に URL を `?date=<今日>` へ `replace` で書き換える(履歴を増やさない)。値の検証は 029 のまま(research.md §6)。
- **依存・保存・サーバー**: 依存の追加なし。サーバー・API・DDL・共有の型・保存形式・エクスポート・書きかけのキーの変更なし。新しい個人情報なし。

## Technical Context

**Language/Version**: TypeScript 6.0(strict)、Node.js 26、CSS(既存と同じ)

**Primary Dependencies**:
- 既存: React 19、React Router(`useSearchParams`)、Vite 8(Web)。サーバーは変更なし
- 追加: なし(research.md §8)

**Storage**: 変更なし。サーバー(PostgreSQL)・端末の IndexedDB の書きかけ(`diary-drafts`)のキー・形式・書く時点は 029 のまま。今日のページが編集の書きかけを読み書きしなくなるだけ(data-model.md §2)

**Testing**:
- Vitest(Node): `apps/web/tests/notebook-state.test.ts`(029 の `today page (029)` の組のうち、今日の日記があるときの期待値)
- Vitest(jsdom): `apps/web/tests/notebook-today.test.tsx`(029 US2 の組の置き換え、保存後の置き換え・URL・フォーカス・読み直しの失敗)、`apps/web/tests/notebook.test.tsx`(U2 の置き換え)。`apps/web/tests/diary-editor.test.tsx` は変えずに通す
- Playwright(Chromium・WebKit。029 と同じ対象): `e2e/my-notebook-today.spec.ts`(029 US2 の組の置き換えと、`editHeading` を使う箇所)

**Target Platform**: Chrome、Edge、Firefox、Safari の最新安定版。幅 360px 以上

**Project Type**: Web アプリ(既存の npm workspaces: `apps/web`、`apps/server`、`packages/shared`)。本機能は `apps/web` だけ

**Performance Goals**: 要求の数は 029 と同じ(開くとき1回、保存のあとの読み直し1回)。今日の日記があるときは、編集の初期値の読み込み(`GET /users/<me>/diaries/<今日>`)が今日のページから出なくなり、1回減る

**Constraints**:
- CSP を変えない。外部の資源・通信なし。`style` 属性・インラインのスクリプトを増やさない
- 記入画面・編集画面・閲覧画面の見た目・文言・振る舞いを変えない(FR-007)。`DiaryForm` の新規・編集の振る舞いは変えない(`diary-editor.test.tsx` を変えずに通す)
- 他人のノートの表示・振る舞い・要求を変えない(FR-009)
- 今日の日記がないときの今日のページ(「今日の日記を書く」)の見た目・入力・保存・失敗の振る舞いは 029 のまま(SC-005)

**Scale/Scope**: 変更 `notebook-state.ts`・`Notebook.tsx`・`TodayPage.tsx`・`DiaryForm.tsx`(使われなくなった `onEdit`・`focusSaveWhenReady` の削除だけ)。テスト: 変更 `notebook-state.test.ts`・`notebook-today.test.tsx`・`notebook.test.tsx`・`e2e/my-notebook-today.spec.ts`

## 扱うデータ・想定される脅威・対策(憲章 I)

### 扱うデータ

| データ | どこにあるか | 扱い |
|---|---|---|
| 今日の日記の入力内容(新しく書くときだけ) | 画面の state → 保存の操作で `POST /me/diaries`(既存) | 029 と同じ。今日のページからの `PUT /me/diaries/:date` はなくなる |
| 書きかけ(保存前の入力内容) | 端末の IndexedDB `diary-drafts`(既存のキー) | 今日のページは新規の書きかけだけを扱う。編集の書きかけは編集画面だけが扱い、本変更で消去・移行しない(FR-008) |
| 今日の日記の保存済みの内容 | `GET /users/<me>/notebook`(既存)→ 画面の state | 日記のページ(`DiaryListItem`)として表示するだけ。今日のページの編集の初期値としての読み込み(`GET /users/<me>/diaries/<今日>`)はなくなる |
| `todayDate`・表示中の位置(`page=today`・`date=<今日>`) | 画面の state と URL | 029 と同じ。サーバー・端末のストレージに書かない |

新しく保存・送信するデータ・個人情報はない(FR-010)。

### 想定される脅威と対策

| # | 脅威 | 対策 | 確認 |
|---|---|---|---|
| T1 | **他人のノートで今日のページ・入力欄が出る**(`?page=today` の改ざん) | 029 のまま、他人のノートの `?page=today` は要求を送らずに開けないことを示す。今日のページを置く条件(`todayPageIn()`)は `todayDate`(自分のノートでだけ非 null)を前提にする | 既存の `notebook-today.test.tsx`(029 US5)と E2E(US5-4)を変えずに通す |
| T2 | **URL の値で、今日の日記があるのに入力欄・編集の初期値を読む** | `?page=today` でも、今日の日記があれば `openIndex()` が日記のページを返し、`TodayPage` を描かない。描かないので `GET /users/<me>/diaries/<今日>` も送らない。URL の値の検証は 029 FR-018 のまま | `notebook-state.test.ts`(`openIndex`)、`notebook-today.test.tsx`(`?page=today` → 日記のページ、`/diaries/<今日>` の要求なし) |
| T3 | **既存の今日の日記を上書きする**(表示中に別の端末で保存) | 今日のページは新規の `POST` だけ。サービスの一意制約で `diary-exists` になり、入力を残す(029 FR-011 のまま。FR-011) | 既存の `notebook-today.test.tsx`(409)を変えずに通す |
| T4 | **入力内容を失う**(保存後の置き換えで入力欄が消える、保存中に離れる、読み直しの失敗) | 置き換えは保存の成功(書きかけの消去のあと)にだけ行う。失敗では今日のページ・入力を残す(029 のまま)。読み直しの失敗は「保存済み」の表示で、失敗を示す | `notebook-today.test.tsx`(保存の失敗・読み直しの失敗・監査 M1・L4) |
| T5 | **失敗・読み込み中を今日のページや裏表紙として見せる** | `todayPageIn()` は新しい側の端が `end` のときだけ真(029 のまま)。今日の日記の有無も、サービスから読んだ `items` だけで決める | `notebook-state.test.ts` |
| T6 | **古い応答の反映**(読み直しが開き直したあとに届く) | 029 の `generationRef` のまま。`todaySaved()` は今日のページがあり日付が `todayDate` と一致するときだけ反映する | `notebook-state.test.ts`(`todaySaved` の無視の条件) |
| T7 | 日記・書きかけの内容がログ・外部へ出る、スクリプトが動く | 表示は既存の部品(`DiaryListItem`)だけ。ログ出力・外部への通信を加えない | 既存の E2E(T6・CSP・外部への要求)を通す |
| T8 | 新しい依存の脆弱性 | 依存を追加しない | `npm audit`(品質ゲート) |

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| 原則 | 判定 | 根拠 |
|---|---|---|
| I. セキュリティ最優先 | PASS | 上の節に扱うデータ・脅威・対策を記載。新しい操作・権限・要求はなく、今日のページからの `PUT` と編集の初期値の読み込みがなくなる。URL の値の検証は 029 のまま(T1、T2)。CSP を変えない |
| II. サーバー保存とデータの最小化 | PASS | 保存・送信するデータを増やさない。今日のページで編集の書きかけを扱わなくなる(FR-010) |
| III. プライバシー保護 | PASS | 他人のノートの要求・応答・表示は変わらない(FR-009)。外部への通信・ログへの出力なし |
| IV. データの保全と可搬性 | PASS | 新しく書く今日のページの入力・書きかけ・保存の失敗の扱いは 029 のまま。置き換えは保存の成功のあとだけ(T4)。編集画面の書きかけは消去・移行しない(FR-008)。保存形式・エクスポートは変えない |
| V. TDD | PASS | tasks.md で各実装タスクの前に失敗するテストのタスクを置く。仕様変更で期待値が変わる既存テストは、下の「既存テストの変更」に理由(031 の FR)を記録して置き換える。編集の今日のページだけを確かめていたテストは、対象がなくなるため「今日の日記があるときに編集の入力欄が出ない」ことを確かめるテストに置き換える(緩めない) |
| VI. KISS・YAGNI | PASS | 状態を増やさない。今日のページを置く条件に1つ足し、編集の分岐と、その分岐だけが使っていた作り直し・フォーカスの戻し・`onEdit` を消す |
| VII. DRY | PASS | 今日のページを置く条件は `todayPageIn()` の1か所にし、`hasTodayPage()`・`openIndex()` が使う(029 では `openIndex()` が同じ条件を別に書いていた)。今日の日記のページの表示は既存の `DiaryListItem` |
| VIII. 明示的なエラー処理 | PASS | 読み直しの失敗は「保存済み」の今日のページで失敗として示す(成功に見せない・編集の入力欄で隠さない)。読み込み中・失敗を今日のページや裏表紙として見せない(T5) |
| Web プラットフォーム要件 | PASS | 保存後に「保存する」がなくなってもフォーカスを body に落とさず、「次のページ」へ移す。読み上げは日記のページの文と「保存しました」(research.md §4)。360px・拡大200%の配置は 029 から変わらない |
| 開発ワークフロー(ADR) | PASS(ADR 不要) | 依存・保存形式・API の変更、新しいセキュリティの判断、憲章からの逸脱はない |

**再確認(Phase 1 の設計後)**: すべて PASS。違反はなく、Complexity Tracking は不要。

## 判断の記録(spec が計画に任せたこと、計画で決めたこと)

- **今日のページを置く条件の置き場所**: `hasTodayPage()`(状態から)と `openIndex()`(開く前の `items` から)が同じ `todayPageIn(items, newerEnd, todayDate)` を使う(research.md §1)。
- **保存後の位置**: `index` を変えない。今日のページを表示していたなら、その位置が今日の日記のページになる(めくりなし。FR-004)。離れていた場合(監査 M1)も `index` は変えず、裏表紙は裏表紙のまま(research.md §3)。
- **保存できたことの示し方**: ノートの領域(矢印の行の下、`awayError` と同じ場所)の `role="status"` に「保存しました」。次にめくる・表紙へ・裏表紙へ・開き直すときに消す(contracts/ui.md §2)。
- **保存後のフォーカス**: 保存の成功のときにフォーカスが今日のページの中にあった(または `body` に落ちていた)ら、「次のページ」へ移す(research.md §4)。
- **読み直しの失敗**: 入力欄のない「保存済み」の今日のページ(`todayMode` = `saved`)。「再試行」で読み直せたら、上と同じく今日の日記のページに置き換える(research.md §5)。
- **`?page=today` の書き換え**: 開いた直後に `?date=<今日>` へ `replace`(research.md §6)。
- **029 の spec の扱い**: 029 の spec・plan は書き換えない。031 spec の「029 との差分」表を正とし、029 の実装のコメントで 029 の FR を参照している箇所は、変更した部分だけ 031 の FR に書き換える。

## 029 との差分の設計への反映

| 029 の決定(031 spec の差分表) | 設計 |
|---|---|
| Q3: B / FR-002・FR-007(今日の日記があれば編集の今日のページ) | `todayPageIn()` が「最後の日記が今日」なら偽。`todayMode()` から `edit` を削除。`TodayPage` の `target` は新規だけ |
| FR-010(保存後は編集の今日のページ) | `todaySaved()` は最後に加え、`index` を変えない。置き換えの分岐を削除。`todayWritten()` は `saved`(入力欄なし)にする |
| FR-014〜FR-016(今日の日記があっても間に今日のページ) | `backIndex`・`jump` などは `hasTodayPage()` から導くため変更なし。期待値だけが変わる |
| FR-017・FR-018(今日のページの URL) | `openIndex({ kind: 'today' })` は今日の日記があれば最後の日記。開いた直後に URL を `replace` |
| FR-006(編集の読み上げ) | `todayAnnouncement()` から編集の文を削除し、`saved` の文を加える |
| FR-009(編集の書きかけの共有) | 今日のページは編集の書きかけを読まない。`DiaryForm`・`draft-store` は変えない |
| FR-019(開く位置) | 変えない(`openIndex()` の指定なしの結果は同じ) |

## Project Structure

### Documentation (this feature)

```text
specs/031-my-diary-hide-edit-when-saved/
├── spec.md              # 仕様(確定)
├── plan.md              # この計画
├── research.md          # Phase 0: 設計上の決定と根拠
├── data-model.md        # Phase 1: 保存するデータはない。画面の状態の差分
├── quickstart.md        # Phase 1: 動作確認の手順
├── contracts/
│   └── ui.md            # Phase 1: 029 contracts/ui.md からの差分(API は変更なし)
├── checklists/
│   └── requirements.md  # 仕様の品質チェック(既存)
└── tasks.md             # Phase 2(/speckit-tasks で作成)
```

### Source Code (repository root)

```text
apps/web/
├── src/features/
│   ├── notebook/
│   │   ├── notebook-state.ts   # 変更: todayPageIn、hasTodayPage・todayMode・openIndex・todaySaved・todayWritten
│   │   ├── Notebook.tsx        # 変更: 保存後の「保存しました」・フォーカス、?page=today の書き換え、読み上げ
│   │   └── TodayPage.tsx       # 変更: 編集をなくし、saved(入力欄なし)を加える。作り直し・フォーカスの戻しを削除
│   └── diary/DiaryForm.tsx     # 変更: 使われなくなった onEdit・focusSaveWhenReady の削除(振る舞いは変えない)
└── tests/
    ├── notebook-state.test.ts  # 変更
    ├── notebook-today.test.tsx # 変更
    └── notebook.test.tsx       # 変更(U2)

e2e/
└── my-notebook-today.spec.ts   # 変更
```

**Structure Decision**: 既存の npm workspaces の構成のまま。変更は `apps/web` と `e2e/` だけ。サーバー・共有の型・DDL・マイグレーションは変えない。

## 既存テストの変更(憲章 V)

031 の仕様変更(029 Q3 を A に改める)により、次の既存テストは期待値を置き換える。**緩めない**: 「編集の今日のページが出る」ことを確かめていたところは、「出ない」ことと、代わりに出るもの(今日の日記のページ・裏表紙)を確かめる形にする。対象そのものがなくなるテスト(今日のページでの編集の保存など)は、同じ受け入れ条件の番号を持つ 031 のテストに置き換え、テストのコメントとコミットメッセージに「031 FR-xxx による仕様変更(029 Q3 を A に改めた)」と理由を書く。

### `apps/web/tests/notebook-state.test.ts`(`today page (029)` の組)

| # | 既存のテスト | 変える内容 | 理由(031) |
|---|---|---|---|
| S1 | (1) `hasTodayPage` | 最後の日記が今日なら false を足す(今の確認は残す) | FR-001 |
| S2 | (2) `todayMode` | 最後の日記が今日 → `edit` の期待を、今日のページがないので `null` に。`todayWritten` のあとは `saved` | FR-001、FR-004 |
| S3 | (3)〜(7) のうち `withToday` など今日の日記を含む状態 | `backIndex = items.length`、`sheetAt(items.length)` が裏表紙、今日の日記のページから「次」で裏表紙 | FR-002 |
| S4 | (8) `openIndex` の表 | 今日の日記ありの `back` は `items.length`、`today` は `items.length - 1` | FR-002、FR-005 |
| S5 | (9) `todaySaved` 新規 | 最後に加わり、`index` は変えず、その位置が今日の日記のページ・次が裏表紙・`hasTodayPage` が false | FR-004 |
| S6 | (9) `todaySaved` 編集で置き換え | 置き換えの対象がなくなる。今日の日記がある状態(今日のページなし)では `s` のまま返す確認に置き換える | FR-001、FR-004 |
| S7 | (9) 監査 M1 の位置 | 裏表紙で保存が終わっても `index` は変えず裏表紙のまま(029 の `index + 1` を置き換え)。編集の組(`editing`)は S6 と同じく置き換え | FR-004 |
| S8 | (10)〜(11) のうち今日の日記を含む状態 | `jump('back')` は今日の日記のページから1枚(028 FR-008)、それより前から `items.length` へ riffle | FR-003 |

### `apps/web/tests/notebook-today.test.tsx`

| # | 既存のテスト(029) | 変える内容 | 理由(031) |
|---|---|---|---|
| U-a | US1「saves today, adds the diary page before the today page and turns it into an edit page」 | 保存後、同じ位置に今日の日記のページ(めくりの枠なし)、「保存しました」、編集の見出しなし、URL `?date=<今日>`、「次のページ」で裏表紙 | FR-004 |
| U-b | US1「puts the focus on the new save button…」 | 「保存する」にフォーカスがあったら、保存後は「次のページ」にフォーカス | FR-004、Web 要件 |
| U-c | US2「shows the saved content in the edit page after the diary page of today」 | 今日の日記のページの次は裏表紙で、編集の見出し・入力欄がない。読み上げは「裏表紙。…」 | FR-001、FR-002 |
| U-d | US2「saves the edit with PUT, reads the page again and keeps the today page」 | 今日の日記があるとき、表紙から裏表紙までめくって `/me/diaries` の `PUT` と `/users/alice/diaries/<今日>` の要求がないことに置き換え | FR-001、FR-007、SC-001 |
| U-e | US2「says the page could not be updated…」(編集の保存の読み直し失敗) | 新しく書いて保存したあとの読み直しの失敗: 「保存済み」の今日のページ(入力欄なし)と「再試行」、再試行で今日の日記のページに置き換わる | FR-004、憲章 VIII |
| U-f | US2「turns the new page into an edit page and saves with PUT even when reading back fails」 | 読み直しに失敗しても編集の入力欄にならず、めくって戻っても「保存済み」の表示のまま、`PUT` は送らない | FR-004 |
| U-g | US2「does not write an edit draft just by showing the edit page」 | 今日の日記があるノートをめくっても、今日の書きかけ(`loadDraft`・`loadNewDraft`)を作らないことに置き換え | FR-008、FR-010 |
| U-h | US3「shares the draft of an edit with the edit screen in both directions」 | 編集画面の書きかけが残っているとき、ノートには入力欄が出ず、編集画面を開くと書きかけが戻ることに置き換え | FR-008(US3-3) |
| U-i | US3「shows the sentence of the edit screen when the diary was deleted elsewhere」(今日のページでの `PUT` の 404) | 対象がなくなる。今日の日記を閲覧画面で削除したあと自分のノートを開くと「今日の日記を書く」で開くこと(Edge Cases)に置き換え | FR-001(Edge Cases) |
| U-j | US3 監査 M1 の2件・保存の日付(監査 L3)・監査 L4 の `todayHeading('今日の日記を編集')` | 保存後に今日のページの位置へ戻ると今日の日記のページ、その次が裏表紙 | FR-004 |
| U-k | US4「becomes front cover, the diary page, the edit today page and the back cover after saving」 | 表紙 → 今日の日記のページ → 裏表紙 | FR-004、FR-002 |
| U-l | US2「shows the saved content…」の読み上げの確認(`今日の日記を編集するページ。…`) | U-c に含め、編集の読み上げがないことを確かめる | FR-001(029 FR-006 の差分) |

US2 の組の名前を `today page: when today is already written (031 US1)` に改める。029 US2 のうち「今日の日記のページで開く」「日記のページに編集・削除がない」「端末の日付の遅れ」は変えない。

### `apps/web/tests/notebook.test.tsx`

| # | 既存のテスト | 変える内容 | 理由(031) |
|---|---|---|---|
| N1 | 「becomes the front cover, the diary, the edit today page and the back cover after saving in the today page (US4-5)」(029 で U2 として置き換えたもの) | 保存後は 表紙 → 今日の日記のページ → 裏表紙。編集の見出しがない | FR-004 |

### `e2e/my-notebook-today.spec.ts`

| # | 既存のテスト(029) | 変える内容 | 理由(031) |
|---|---|---|---|
| P1 | US1「saves today, adds the page before the today page and turns it into an edit page (US1-7)」 | 同じ位置に 1/5 のページ・「保存しました」・URL `?date=2026-01-05`、「次のページ」で裏表紙、編集の見出しなし | FR-004 |
| P2 | US1「shows the saved content on the view screen and the edit screen (US1-8)」 | 保存後のノートの確認を 1/5 のページにする。閲覧画面・編集画面の確認は残す | FR-004 |
| P3 | US2「opens on the diary page of today, and the next page is the today page with the saved content」 | 1/5 で開き、「次のページ」で裏表紙。編集の見出し・入力欄なし。「裏表紙へ」は1枚のめくり | FR-001〜FR-003(031 US1-1〜US1-5) |
| P4 | US2「saves the edit, stays on the today page and shows the new content on the diary page」 | 1/5 のページから閲覧画面 → 編集画面で直して保存し、自分のノートの 1/5 が直した内容・次が裏表紙(031 US3-1、US3-2) | FR-007 |
| P5 | US3「shares the draft with the edit screen when there is a diary of today (US3-3)」 | 編集画面の書きかけはノートに出ず、編集画面で戻る(031 US3-3) | FR-008 |
| P6 | US4「becomes the front cover, the diary, the edit today page and the back cover after saving (US4-5)」 | 表紙 → 1/5 → 裏表紙 | FR-004 |
| P7 | US5「shows nobody's input in another notebook, and only the saved diary after saving」の `editHeading(pa)` | A は保存後に 1/5 のページ(編集の見出しなし)。B 側の確認は残す | FR-004 |
| P8 | US6「writes and saves with the keyboard only, then leaves with the previous button (SC-006)」 | 保存後のフォーカスが「次のページ」にあり、キーボードだけで「前のページ」へ移れる | FR-004、Web 要件 |
| P9 | privacy「…writes no draft by only showing the edit page…」・T6「shows a script string as text」・a11y の `editHeading` | 今日の日記があるノートをめくっても IndexedDB に今日の書きかけがない/保存後は 1/5 のページで文字として表示/a11y は今日の日記のページで確かめる | FR-001、FR-010 |

- 029 の `editHeading` は「出ないこと(`toHaveCount(0)`)」の確認にだけ使う。
- 上の一覧にない既存テストが失敗した場合は、実装を止めて plan に追記してから進める(緩めない)。`diary-editor.test.tsx` は変えずに通す。

## Complexity Tracking

違反なし。
