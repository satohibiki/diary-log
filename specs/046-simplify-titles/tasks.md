---

description: "画面の見出しを簡素にし、スマートフォンでは小さくする の実装タスク"
---

# Tasks: 画面の見出しを簡素にし、スマートフォンでは小さくする

**Input**: Design documents from `/specs/046-simplify-titles/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/ui.md, quickstart.md

**Tests**: 憲章 V(TDD、NON-NEGOTIABLE)により必須。各実装タスクの前に、対応するテストのタスク(既存テストの置き換えを含む)を置く。テストを書いたら失敗を確かめてからコミットし、次の実装タスクで通す。品質ゲートにより、**失敗するテストを含むコミットは、通す実装のコミットができるまで push しない**。push してよい区切りは下の「push の区切り」だけとする。見た目だけの調整(CSS)は TDD の対象外だが、先に書いた E2E で大きさ・位置・横スクロールを確かめる。

**Organization**: 「(確認のタスク)」はコミットを作らず、テストを実行して区切りを確かめるだけのタスク。US1(見出しの文言)→ US2(SP の見出しの大きさ)→ US3(戻るアイコン)→ US4(相手のページの上部)の順。4つは互いに独立で、どの順でも実装できるが、US1-4(360px で1行)は US2 の CSS で満たすため、US2 の E2E で確かめる。1つのタスクは1回のコミットで終わる大きさにする。各コミットで `npm run typecheck` と `npm run lint` が通るよう、import の削除はその利用をなくすタスクに入れる。

**計画で済んでいること**: 依存の追加・サーバー・`packages/shared`・DDL・保存形式・マイグレーション・ADR はない(plan.md、research.md §6)。Setup・Foundational のフェーズは不要。

## 既存テストの変更の記録(憲章 V)

research.md §7 の各行を、下のタスクで変更する。削除・無効化・期待値の緩和はしない。各テストのコメントとコミットメッセージに「046 FR-xxx による仕様変更」と理由を書く。

| research.md の # | ファイル | タスク |
|---|---|---|
| E1 | `apps/web/tests/diary-subpage.test.tsx`(見出しの文言 3 か所) | T001 |
| E3 | `e2e/diary-reactions.spec.ts`(見出しの文言 3 か所) | T002 |
| E4 | `e2e/diary-favorites.spec.ts`(見出しの文言 1 か所) | T002 |
| E5 | `e2e/notebook-covers.spec.ts`(`header.user-header` の位置) | T013 |
| E6 | `e2e/notebook-cover-jump.spec.ts`(`header.user-header` との交わり) | T013 |

上の一覧にない既存テストが失敗した場合は、実装を止めて research.md §7 に E7 以降として追記してから進める。サーバーのテスト、`/profile` のテスト、名前で戻るリンクを探すテスト(research.md §7 の「変えずに通る」)は**変えずに**通す。

## push の区切り(品質ゲート)

pre-push フック(`.githooks/pre-push`)は `npm run verify`(vitest を含む)を実行する。E2E は pre-push では動かないため、各区切りの push の前に、その区切りで触れた E2E をローカルで実行して成功を確かめる。

| 区切り | 最後のタスク | push の前に実行する E2E |
|---|---|---|
| P1 | T003 | `e2e/simplify-titles.spec.ts`(US1)、`e2e/diary-reactions.spec.ts`、`e2e/diary-favorites.spec.ts` |
| P2 | T005 | `e2e/simplify-titles.spec.ts`(US1・US2) |
| P3 | T011 | `e2e/simplify-titles.spec.ts`(US3)、`e2e/diary-icon-pages.spec.ts`、`e2e/diary-content-on-pages.spec.ts` |
| P4 | T015 | `e2e/simplify-titles.spec.ts`(US4)、`e2e/notebook-covers.spec.ts`、`e2e/notebook-cover-jump.spec.ts`、`e2e/social.spec.ts`、`e2e/my-notebook.spec.ts` |
| 最終 | T016 | すべての E2E(`npm run test:e2e`) |

## Format: `[ID] [P?] [Story] Description`

- **[P]**: 並行して進められる(別のファイルで、未完了のタスクに依存しない)
- **[Story]**: 対応するユーザーストーリー(US1〜US4)

---

## Phase 1: User Story 1 - 「いいね」・コメントのページの見出しを短くする (Priority: P1) 🎯 MVP

**Goal**: 「いいね」・コメントのページの見出しを、本人・他人の日記のどちらでも「いいね」「コメント」だけにする(FR-001〜FR-003)。

**Independent Test**: 他人の日記と自分の日記のコメント・「いいね」のページを開き、h1 の文字が「コメント」「いいね」だけであることを確かめる。

### Tests for User Story 1 ⚠️

- [x] T001 [US1] `apps/web/tests/diary-subpage.test.tsx` を変更する(E1、046 FR-001・FR-002 による仕様変更): `:63` の期待値を `いいね`、`:189` を `コメント` にする。`:176` の見出しの期待値を `いいね` にし、「ニックネームを文字のまま描く」確認(`<b>` が要素にならない)は見出しの下の日記の `.diary-page__nickname` の `textContent === '<b>ボブ</b>'` と `querySelector('b') === null` に移す。追加: 自分の日記のコメントのページ・他人の日記の「いいね」のページでも、h1 の `textContent` が `コメント`/`いいね` と完全に一致し、ニックネーム・日付(`FULL`)・「「」を含まない(US1-1〜US1-3、FR-003)。h1 が1つだけで、その直後に `.diary-page` が続く順(043 FR-003 の既存の順のテスト)は変えない。`npx vitest run apps/web/tests/diary-subpage.test.tsx` で失敗を確かめる
- [x] T002 [P] [US1] 新規 `e2e/simplify-titles.spec.ts` を作り、`test.describe('US1: …')` に次を書く(既存の `e2e/diary-content-on-pages.spec.ts` のシードの関数・`viewPath` の組み立てを参考にし、同じ helpers を使う): フォロワーが他人の日記のコメント・「いいね」のページ、本人が自分の日記の両ページを開くと、`getByRole('heading', { level: 1 })` が `toHaveText('コメント')`/`toHaveText('いいね')`。見出しの下の日記にニックネームと日付が表示される(US1-1〜US1-3、US1-5 の読み上げの順は DOM の順で確かめる: h1 → `.diary-page`)。同じコミットで `e2e/diary-reactions.spec.ts:41,74` を `toHaveText('いいね')`、`:168` と `e2e/diary-favorites.spec.ts:115` を `toHaveText('コメント')` にする(E3・E4、各箇所に「046 FR-001・FR-002 による仕様変更」のコメント)。ローカルで失敗を確かめる

### Implementation for User Story 1

- [x] T003 [US1] `apps/web/src/features/diary/DiarySubpage.tsx` の `TITLES` を `{ likes: 'いいね', comments: 'コメント' }` にし、`<h1>{TITLES[kind]}</h1>` で描く。`isOwn`・`fullDate`・`heading` の組み立てと、使われなくなる `useMe`・`formatJapaneseDate` の import を取り除く。部品のコメント(JSDoc)の「見出し」の説明を 046 に合わせて更新する(research.md §1、contracts/ui.md C1)。T001・T002 を通す → **P1**

**Checkpoint**: US1 の文言が完了。360px での1行の確認は US2(T004)で行う。

---

## Phase 2: User Story 2 - スマートフォンの幅で見出しを小さくする (Priority: P1)

**Goal**: 480px 以下でだけ、すべてのページの見出し(h1)を 1.25rem(20px 相当)にする(FR-004〜FR-007)。

**Independent Test**: 360px と 1280px で各画面を開き、h1 の計算後の `font-size` が 20px / 32px であることを確かめる。

### Tests for User Story 2 ⚠️

- [x] T004 [US2] `e2e/simplify-titles.spec.ts` に `test.describe('US2: …')` を追加する(見た目の調整を確かめる E2E。憲章 V の対象外だが先に書く): ログインした利用者で、`/feed`(みんなの日記)・`/favorites`・`/search`・`/reactions`(新しい反応)・`/connections`(フォロー)・`/profile`・日付のみんなの日記・コメントのページ・`/calendar` を開き、(a) 幅 360px で `h1` の `getComputedStyle(...).fontSize` が `20px`、(b) 幅 1280px で `/calendar` 以外は `32px`、`/calendar` は `20px`(FR-004・FR-005、SC-002)、(c) 幅 360px と 1280px で本文の段落(`main p` の1つ、ボタン1つ)の `fontSize` が同じ(FR-007、US2-4)、(d) 幅 481px で `h1` が `32px`(境目。Edge Cases)、(e) 幅 360px のコメントのページで h1 の高さが行の高さ1行分(`height <= lineHeight * 1.5`)(US1-4、SC-001)、(f) 幅 360px・文字 200%(既存の E2E の文字 200% の作り方に合わせる)で、各画面の `scrollWidth <= clientWidth` で、h1 の `fontSize` が本文より大きい(FR-006、US2-3、SC-005)。`/settings/security` は h1 を持たない(research.md §2 の補足)ため対象にしない。ローカルで (a)(d)(e) が失敗することを確かめる

### Implementation for User Story 2

- [x] T005 [US2] `apps/web/src/styles.css` の 042 の `h1 { overflow-wrap: anywhere; }` の直後に、research.md §2 の `@media (max-width: 30rem) { h1 { font-size: 1.25rem; } }` を、理由のコメント(046・024 と同じ境目・カレンダーの見出しと同じ大きさ)とともに追加する。ほかの規則は変えない(見た目のみ。contracts/ui.md C5)。T004 を通す → **P2**

**Checkpoint**: US1・US2 が完了(MVP)。

---

## Phase 3: User Story 3 - 戻るアイコン (Priority: P2)

**Goal**: 「日記に戻る」「この日の画面に戻る」を、3つのページで同じ戻るアイコンのリンク `BackLink` にする(FR-008〜FR-012)。

**Independent Test**: コメントのページの戻るアイコンを、マウス・キーボード・名前で操作し、日記の閲覧画面へ戻れることを確かめる。

### Tests for User Story 3 ⚠️

- [x] T006 [P] [US3] 新規 `apps/web/tests/back-link.test.tsx`(`BackLink` を `MemoryRouter` で描く。既存のテストの描き方に合わせる): (a) `getByRole('link', { name: '日記に戻る' })` の `href` が渡した `to`、(b) リンクの class に `icon-link` と `back-link` があり、`.icon-link__name` の文字が名前と一致し、リンクの中の文字は `.icon-link__name` の分だけ(見える文字を持たない。US3-1)、(c) `svg` があり `aria-hidden="true"`・`focusable="false"`(FR-012)、(d) `aria-current` を持たない、(e) 名前「この日の画面に戻る」でも同じ構造(US3-5)、(f) リンクにフォーカスして Esc を押すと `data-name-dismissed` が付き、フォーカスを外すと消える(`useDismissibleNames`、WCAG 1.4.13)、(g) 全体が `p.back-link-row` に入っている(contracts/ui.md C3)。失敗を確かめる
- [x] T007 [P] [US3] `apps/web/tests/diary-subpage.test.tsx` と `apps/web/tests/friends-page.test.tsx` に追加する: 「いいね」・コメントのページ、日付のみんなの日記(自分の日記がある日・ない日)で、名前「日記に戻る」/「この日の画面に戻る」のリンクが `.back-link` で、見える文字を持たず(T006 (b) と同じ確かめ方)、h1 より前にある(US3-1、US3-5、US3-6、FR-011)。移動先(`href`)の既存の確認は変えない(FR-008)。失敗を確かめる

### Implementation for User Story 3

- [x] T008 [US3] 新規 `apps/web/src/features/diary/BackLink.tsx` を research.md §3 のとおり作る(`{ to: string; name: '日記に戻る' | 'この日の画面に戻る' }`、`p.back-link-row` > `Link.icon-link.back-link` > `ArrowLeftIcon` + `span.icon-link__name`、`useDismissibleNames` のハンドラーを `Link` に付ける)。部品のコメントに 046 FR-008〜FR-012 と 032・014 と同じ考え方であることを書く。T006 を通す
- [x] T009 [US3] `apps/web/src/features/diary/DiarySubpage.tsx` の `<p><Link …>日記に戻る</Link></p>` を `<BackLink to={diaryPath(handle, date)} name="日記に戻る" />` に、`apps/web/src/features/diary/DayFriendsPage.tsx` の2か所を `name="この日の画面に戻る"`・`name="日記に戻る"` の `BackLink` に置き換える。使われなくなる `Link` の import を取り除く(`DayFriendsPage` の「この日の日記を書く」で `Link` を使い続ける場合は残す)。T007 と既存の `likes-page.test.tsx:178`(フォーカスが戻るリンクに移る)を通す
- [x] T010 [US3] `e2e/simplify-titles.spec.ts` に `test.describe('US3: …')` を追加する: (a) コメント・「いいね」・日付のみんなの日記(日記がある日・ない日)で、`getByText('日記に戻る', { exact: true })` が見えず(`toBeHidden`)、名前のリンクが見える(US3-1)、(b) リンクの大きさが 44px × 44px 以上(FR-010)、(c) マウスを重ねる・Tab で選ぶと `.icon-link__name` が見え、文字が名前と一致し、幅 360px でも吹き出しの `left >= 0`・`right <= innerWidth`(FR-010、T4)、Esc で見えなくなる、(d) 押すと閲覧画面の URL(`viewPath`)へ移る。Enter でも移る(US3-2、SC-003)、(e) 3つのページでリンクの `boundingBox` の x・width・height が同じで、h1 より上(US3-6、FR-011)、(f) ダーク(`colorScheme: 'dark'`)・強制カラー(`forcedColors: 'active'`)でアイコンの `color` が背景と異なり、フォーカスの枠(`outline-style` が `none` でない)が出る(FR-012。既存の 032 の E2E の確かめ方に合わせる)、(g) 幅 360px・文字 200% で横スクロールなし(SC-005)。(c)(e) のうち CSS が要る部分が失敗することをローカルで確かめる
- [x] T011 [US3] `apps/web/src/styles.css` に research.md §4 の `.back-link-row`(`margin: 0`)と、`.back-link:is(:hover, :focus-visible):not([data-name-dismissed]) .icon-link__name` の左端そろえを、理由のコメントとともに追加する。見出しとの間の余白は 360px・1280px の見た目を確かめて調整してよい(見た目のみ)。T010 を通す → **P3**

**Checkpoint**: US3 が完了。

---

## Phase 4: User Story 4 - 相手のページの上部に名前と ID を出さない (Priority: P2)

**Goal**: `/users/:handle`(「自分の日記」を含む)の上部のプロフィール画像・ニックネーム・「ID: 〇〇」を表示せず、画面に表示しない h1 を1つ残す(FR-013〜FR-016)。

**Independent Test**: 「自分の日記」と、みんなの日記の表紙からノートを開き、上部に見出しがなくノートから始まることを確かめる。

### Tests for User Story 4 ⚠️

- [x] T012 [US4] `apps/web/tests/social.test.tsx` の `describe('UserPage')` に追加する: (a) 相手のページ・自分のページ(`me.handle === handle`)のどちらでも、`header.user-header` がなく、`/^ID: /` の文字がなく、ノートの領域(`region { name: '〇〇さんのノート' }`)の外に `img.avatar` がない(FR-013、US4-1、US4-2)、(b) h1 がちょうど1つで、class に `visually-hidden` があり、名前がニックネーム(`getByRole('heading', { level: 1, name: 'きゃろる' })`。US4-3、FR-014)、(c) ニックネーム `<b>きゃろる</b>` でも見出しの文字は `<b>きゃろる</b>` のままで `b` 要素がない(T1)、(d) ノートが閲覧できない(404)・0件のときのお知らせの文が変更前と同じで、上部の表示がない(US4-4、FR-015)。既存の `heading { name: 'きゃろる' }` の確認(`social.test.tsx:261`・`notebook.test.tsx:57`)は変えない。失敗を確かめる

- [x] T013 [US4] `e2e/simplify-titles.spec.ts` に `test.describe('US4: …')` を追加する: ツールバーの「自分の日記」を押したとき・みんなの日記で表紙を選んだとき・`/users/<ID>` を直接開いたとき(閲覧できない人・日記がない人を含む)に、(a) `header.user-header` の数が 0、`getByText(/^ID: /)` の数が 0、ノートの領域の外に見える `img.avatar` がない、(b) h1 が1つで、見えない(`toBeHidden` ではなく `boundingBox` の幅・高さが 1px 以下、または `.visually-hidden`)が、`getByRole('heading', { level: 1, name: nickname })` で見つかる、(c) ノート(表紙・ページ・矢印の行)と、閲覧できないとき・日記がないときのお知らせが表示される(US4-1〜US4-4、SC-004)、(d) `/profile` ではニックネーム・ID・プロフィール画像が変更前と同じに表示される(FR-016)。同じコミットで `e2e/notebook-covers.spec.ts:561` 付近(E5)と `e2e/notebook-cover-jump.spec.ts:526` 付近(E6)を research.md §7 のとおり置き換え、「046 FR-013 による仕様変更」のコメントを書く。ローカルで (a)(b) と E5・E6 が失敗することを確かめる(`header.user-header` がまだあるため)
### Implementation for User Story 4

- [x] T014 [US4] `apps/web/src/features/social/UserPage.tsx` の `<header className="user-header">…</header>` を `<h1 className="visually-hidden">{user.nickname}</h1>` に置き換え、使われなくなる `avatarPath` の import を取り除く(research.md §5、contracts/ui.md C4)。部品にコメントで 046 FR-013・FR-014 を書く。T012・T013 を通す
- [x] T015 [US4] `apps/web/src/styles.css` の `.user-header` と `.user-header h1` の規則を削る(使われない CSS。research.md §5、憲章 VII)。`rg user-header apps/web/src` が 0 件であることを確かめる → **P4**

**Checkpoint**: US1〜US4 がすべて完了。

---

## Phase 5: Polish & Cross-Cutting Concerns

- [ ] T016 (確認のタスク) `npm run verify` と `npm run test:e2e` をすべて実行し、サーバーのテスト(FR-017、SC-006)・`/profile` のテスト(FR-016)・`e2e/accessibility.spec.ts` が変更なしで通ることを確かめる。quickstart.md の手で確かめる手順 1〜12 を行う。research.md §7 にない既存テストの失敗があれば、追記してから直すコミットを足す → **最終**

---

## 受け入れ条件とタスクの対応

| spec | タスク |
|---|---|
| US1-1〜US1-3、FR-001〜FR-003 | T001、T002、T003 |
| US1-4、SC-001 | T004 (e)、T005 |
| US1-5 | T001(DOM の順)、T002 |
| US2-1、US2-2、FR-004、FR-005、SC-002 | T004 (a)(b)(d)、T005 |
| US2-3、FR-006、SC-005 | T004 (f)、T010 (g) |
| US2-4、FR-007 | T004 (c) |
| US3-1、FR-008 | T006 (b)、T007、T009、T010 (a) |
| US3-2、SC-003 | T007(href)、T010 (d) |
| US3-3、FR-010 | T006 (f)、T010 (b)(c)、T011 |
| US3-4、FR-009 | T006 (a)(e)、T007 |
| US3-5 | T006 (e)、T007、T010 (a) |
| US3-6、FR-011 | T007、T010 (e) |
| FR-012 | T006 (c)、T010 (f) |
| US4-1、US4-2、FR-013、SC-004 | T012 (a)、T013 (a)、T014 |
| US4-3、FR-014 | T012 (b)、T013 (b)、T014 |
| US4-4、FR-015 | T012 (d)、T013 (c)、T014 |
| FR-016 | T013 (d)、T016 |
| FR-017、SC-006 | T016(サーバーのテストを変えずに通す) |
| Edge Cases(長いニックネーム・閲覧できない日記・境目・ダーク/強制カラー・ブラウザーの戻る) | T001(既存の 404 のテスト)、T004 (d)、T010 (f)、T012 (c)。ブラウザーの戻る・新しいタブはリンクのままであること(T006 (a))で担保 |

## Dependencies & Execution Order

- US1(T001〜T003)、US2(T004〜T005)、US3(T006〜T011)、US4(T012〜T015)は互いに独立。ただし `e2e/simplify-titles.spec.ts` を共有するため、E2E のタスク(T002・T004・T010・T013)は同時に編集しない。
- 各ストーリーの中は、テスト → 実装の順。T008 の後も T007 は失敗したままなので、P3 の push は T011 の後。
- T016 は全タスクの後。

## Parallel Example

```text
# US1 の中: 単体テストと E2E は別のファイル
T001 apps/web/tests/diary-subpage.test.tsx
T002 e2e/simplify-titles.spec.ts, e2e/diary-reactions.spec.ts, e2e/diary-favorites.spec.ts

# US3 の中: 部品のテストと画面のテストは別のファイル
T006 apps/web/tests/back-link.test.tsx
T007 apps/web/tests/diary-subpage.test.tsx, apps/web/tests/friends-page.test.tsx
```

## Implementation Strategy

1. **MVP**: US1 + US2(P1・P2 の区切り)。スクリーンショットの不満(コメントのページの3行の見出し)が解消する。
2. US3(P3)、US4(P4)を順に足す。どちらも独立して確かめられる。
3. T016 で全体を確かめる。
