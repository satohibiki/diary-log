---

description: "日記の見出しに書き手のプロフィール画像を表示する機能の実装タスク"
---

# Tasks: 日記の見出しに書き手のプロフィール画像を表示

**Input**: Design documents from `/specs/021-diary-card-author-icon/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/ui.md, quickstart.md

**Tests**: 憲章 V(TDD、NON-NEGOTIABLE)により必須。各実装タスクの前に、対応するテストのタスクを置く。テストを書いたら失敗を確かめてからコミットし、次の実装タスクで通す。見た目だけの調整(CSS)と文書は TDD の対象外。

**Organization**: ユーザーストーリーごとに分ける。1つのタスクは1回のコミットで終わる大きさにする。各実装のコミットで `npm run typecheck` が通るよう、型の変更とその利用箇所の追従は同じタスクに入れる。push はすべての品質ゲート(`npm run verify`)が通る状態でだけ行う。

**計画で済んでいること**: 依存関係の追加なし。保存形式・DDL・API の変更なし(マイグレーションなし)。ADR は不要(research.md §7)。

## 既存のテストの変更(憲章 V の記録)

期待値を緩めるものはない。次の変更は、本仕様で部品の属性と見出しの構造が変わるためのものである。

| ファイル | 変更 | 理由 | タスク |
|----------|------|------|--------|
| `apps/web/tests/diary-view.test.tsx` の `render(<DiaryCard diary={…} />)` | `avatarVersion={1}` を加える(検査は変えない) | `DiaryCard` の必須の属性が増える(contracts/ui.md) | T007 |
| `apps/web/tests/social.test.tsx`・`diary-view.test.tsx` の「画像がない」検査(`querySelector('img')` が `null`) | 変えない。モックの書き手は `hasAvatar: false` で、既定のアイコンは `svg` のため、そのまま通る。`hasAvatar: true` のモックを加える箇所では、絵の検査を `figure` の中に限る | 見出しに書き手の画像の `img` が加わりうる | T006 |

ここにない既存のテストを変える必要が出た場合は、この表に行を追記してから変える。

## Format: `[ID] [P?] [Story] Description`

- **[P]**: 並行して進められる(別のファイルで、未完了のタスクに依存しない)
- **[Story]**: 対応するユーザーストーリー(US1〜US3)

---

## Phase 1: Setup

依存関係・設定の追加はないため、タスクなし。

---

## Phase 2: Foundational(すべてのストーリーの前提)

**Purpose**: サーバーの前提を確かめ、アイコンの URL と出し分けの部品を作る。

- [X] T001 [P] `apps/server/tests/integration/diary-author-avatar.test.ts` を新規作成し、既存の動作を確かめるテストを書く(サーバーのコードは変えない。research.md §1):
  - (a) B がアイコンを登録した後、A(承認済みフォロワー)の `GET /feed`・`GET /users/bob/diaries`・`GET /users/bob/diaries/:date` の `author.hasAvatar` が `true`。B が `DELETE /me/avatar` した直後は `false`(FR-010 の前提)
  - (b) A が自分の日記について `GET /me/favorites`・`GET /me/reactions/unread`・`GET /users/alice/diaries/:date` の `author.hasAvatar` が登録・削除の状態と一致する
  - (c) B の日記を閲覧できる A は `GET /users/bob/avatar` で 200・`image/webp`・`Cache-Control: no-store`(FR-004・FR-005 の前提)
  - (d) A と B の間にブロック(両方の向き)があると、B の日記は一覧にも閲覧にも出ず、`GET /users/bob/avatar` も 404(SC-005)
  - (e) クエリ `?v=12` を付けても同じ応答(サーバーは `v` を読まない)
  - 注: 実装を伴わない確認テストのため、最初から通る想定。通らない場合は research.md §1 の前提の誤りとして作業を止め、Solution Architect に差し戻す
- [X] T002 [P] `apps/web/tests/avatar.test.ts` を新規作成する(失敗を確認してコミット。contracts/ui.md「lib/avatar.ts」): `avatarPath('bob')` が `/api/v1/users/bob/avatar`、特殊な文字は `encodeURIComponent` で包まれる(脅威 T5)、`nextAvatarVersion()` が呼ぶたびに増える正の整数
- [X] T003 `apps/web/src/lib/avatar.ts` を新規作成し T002 を通す。`apps/web/src/features/social/UserPage.tsx` と `apps/web/src/features/profile/ProfilePage.tsx` の URL の組み立てを `avatarPath` に置き換える(生成される URL は同じ。既存の `social.test.tsx`・`profile.test.tsx` がそのまま通ること。research.md §6)
- [X] T004 [P] `apps/web/tests/author-icon.test.tsx` を新規作成する(失敗を確認してコミット。contracts/ui.md「AuthorIcon」):
  - `hasAvatar: true`、`version: 3` で `img.avatar.small` の `src` が `/api/v1/users/bob/avatar?v=3`、`alt` が空(アクセシブルな名前なし。FR-008)
  - `hasAvatar: false` で `img` がなく、`svg.avatar--default`(`aria-hidden="true"`、`focusable="false"`)がある。`fetch` も画像の要求もない(FR-003・FR-006)
  - `img` に `error` を起こすと `img` が消えて既定のアイコンになり、代替テキストもエラーの表示もない。`console.error`・`console.warn` が呼ばれない(FR-009、脅威 T7)
  - `error` の後に `version` が変わると、新しい URL の `img` を再び描く
  - リンク・ボタン・`tabindex` を持たない
- [X] T005 `apps/web/src/components/icons.tsx` に `DefaultAvatarIcon` を追加し(research.md §2)、`apps/web/src/features/diary/AuthorIcon.tsx` を新規作成して T004 を通す

**Checkpoint**: アイコンの URL と出し分けの部品ができた。画面はまだ変わっていない。

---

## Phase 3: User Story 1 - 他の人の日記で、書き手のアイコンを見る (Priority: P1) 🎯 MVP

**Goal**: 6つの画面の日記の見出しが「日付 → お気に入りの印 → アイコン → 名前」になる。

**Independent Test**: アイコンを登録した B の公開日記を、承認済みのフォロワー A がみんなの日記の一覧と閲覧画面で表示し、日付と B の名前の間に B のアイコンが出る(spec US1)。

- [X] T006 [US1] `apps/web/tests/diary-view.test.tsx` と `apps/web/tests/social.test.tsx` にテストを追加する(失敗を確認してコミット。contracts/ui.md「DiaryCard」「番号の採り方」):
  - `DiaryCard`: `header.diary-page__heading` の子が `h2`(日付)→ `p.diary-page__author` の順で、`p` の中が `AuthorIcon` → ニックネームの順(US1-1・2)。お気に入りでは `h2` → `★` → `p.diary-page__author`(US1-3)。`hasAvatar: false` で既定のアイコン(US1-6)。見出しの文字は日付・ニックネームだけで ID を含まない(FR-001)。`<script>` を含むニックネームが文字として表示される(脅威 T6)。見出しのアクセシブルな内容にアイコンが含まれない(FR-008)
  - `DiaryList`(`/feed`): B と C の日記が並ぶとき、それぞれの `img` の `src` が `/api/v1/users/bob/avatar?v=<n>`・`/api/v1/users/carol/avatar?v=<n>` で取り違えがない(US1-5、SC-002)。同じページの同じ書き手の `src` が一致する(脅威 T10)。「もっと見る」で読んだページは新しい番号になり、先のページの `src` は変わらない。「いいね」を付け外ししても `src` が変わらない
  - `DiaryList` を使う5画面(みんなの日記・ユーザーページ・カレンダーの「みんなの日記」・お気に入り・新しい反応)で見出しにアイコンが出る(FR-002、SC-001)
  - `DiaryView`: 閲覧画面の見出しにアイコンが出る。`handle`・`date` が変わって読み込み直すと番号が変わる
  - 既存のテストの変更は上の表のとおり
- [X] T007 [US1] 実装して T006 を通す: `apps/web/src/features/diary/DiaryView.tsx` の `DiaryCard` に `avatarVersion` を加え、見出しを contracts/ui.md の構造にする。`DiaryView` は日記の読み込みの成功時に `nextAvatarVersion()` で番号を採って渡す(お気に入りの切り替えでは変えない)。`apps/web/src/features/social/DiaryList.tsx` はページの読み込みの成功時に番号を1つ採り、そのページの項目に `avatarVersion` として付けて `DiaryCard` に渡す。`diary-view.test.tsx` の既存の `render` に `avatarVersion={1}` を加える
- [X] T008 [US1] `apps/web/src/styles.css` に `.diary-page__author`・`.diary-page__nickname`・`.avatar--default` を追加する(contracts/ui.md「スタイル」。見た目だけの調整のため TDD の対象外。幅の検査は T010・T013 の E2E)
- [X] T009 [US1] `e2e/diary-author-icon.spec.ts` を新規作成し、US1 のシナリオを書く(T007 の前に書いて失敗を確認してコミットしてもよい。T008 の後に通ることを確かめる): B と C が別々の画像(色の違う PNG を `/me/avatar` に登録)、D は未登録。A でみんなの日記の一覧と閲覧画面に「日付 → アイコン → 名前」の順(要素の `x` 座標の順、US1-1・2)、お気に入りで ★ がアイコンの前(US1-3)、ユーザーページ・カレンダーの「みんなの日記」・お気に入り一覧・新しい反応の一覧でも同じ(US1-4)、B・C のアイコンの要求がそれぞれの handle の URL で、画像が読み込み済み(`naturalWidth > 0`)(US1-5)、D は既定のアイコンで D のアイコンの要求がない(US1-6)

**Checkpoint**: すべての対象画面の見出しに書き手のアイコンが出る(MVP)。

---

## Phase 4: User Story 2 - 自分の日記で、自分のアイコンを見る (Priority: P2)

**Goal**: 自分の日記にも自分のアイコンが出て、プロフィールで変更・削除すると、その後に開いた日記に反映される。

**Independent Test**: A が自分の日記を開き、プロフィールでアイコンを変更・削除して開き直すと表示が変わる(spec US2)。

注: 番号の仕組みは Phase 2・3 で実装済みのため、このストーリーのテストは最初から通る場合がある。その場合はコミットメッセージにその旨を書く(テストは FR-010 の回帰の検出のために残す)。

- [X] T010 [US2] `e2e/diary-author-icon.spec.ts` に US2-1〜3 を追加する: A が自分の日記の閲覧画面を開くと自分のアイコン(US2-1)。同じタブのまま(SPA の画面遷移で)プロフィールで別の色の画像に変え、自分の日記の閲覧画面を開き直すと、新しい `?v=` の要求が出て、その応答が変更後の画像で、表示された画像のピクセルの色が変更後の色(US2-2、SC-003)。アイコンを削除して開き直すと既定のアイコン(US2-3)。一覧(自分のユーザーページ)でも同じ
- [X] T011 [US2] `apps/web/tests/diary-view.test.tsx` に追加する: 1回目の読み込みで `hasAvatar: true`、2回目で `hasAvatar: false` の応答のとき、2回目は既定のアイコンで `img` がない。2回とも `true` のとき、2回目の `src` の番号が1回目と異なる(FR-010)

**Checkpoint**: 変更前のアイコンが残らない。

---

## Phase 5: User Story 3 - 閲覧の規則と、読み込みに失敗したときの扱い (Priority: P3)

**Goal**: 閲覧の規則・外部への通信・読み込みの失敗・読み上げ・狭い画面の条件を満たすことを確かめる。

**Independent Test**: 閲覧を許可されていない状態、通信の記録、アイコンの読み込みの失敗を作り、それぞれの結果を確かめる(spec US3)。

- [X] T012 [US3] `e2e/diary-author-icon.spec.ts` に US3-1〜3 を追加する: B が非公開・A が未承認・どちらかの向きのブロックのとき、A のどの一覧・閲覧画面にも B の日記の見出しとアイコンが出ない(US3-1、SC-005)。6画面の表示中の要求がすべて同じ配信元(`data:`・`blob:` を除く。US3-2、SC-004)。`page.route` で `**/api/v1/users/*/avatar*` を失敗(`abort`)させると、既定のアイコンが出て `img` がなく、日付・名前・本文・絵が表示され、エラーの表示がない(US3-3、SC-006)
- [X] T013 [US3] `e2e/diary-author-icon.spec.ts` に US3-4・5 を追加する: 見出しのアクセシビリティツリーに日付と名前があり、アイコンの名前がない(US3-4)。axe の検査で違反なし。幅 360px と 320px で、20文字程度の長いニックネームの書き手の日記を一覧と閲覧画面に出し、`document.documentElement.scrollWidth <= clientWidth`、アイコンと名前が同じ行にある(US3-5、SC-007)。結果が崩れた場合は T008 の CSS を直す(見た目の調整)

**Checkpoint**: spec のすべての受け入れ条件を自動テストで確かめた。

---

## Phase 6: Polish & Cross-Cutting Concerns

- [ ] T014 quickstart.md の自動テストと手動の確認シナリオ(1〜10)を実施し、結果を PR の説明に記録する。共有(006)の既存のテストとエクスポートのテストがそのまま通ることを確かめる(FR-011、脅威 T8)。`npm run verify` と `npm run test:e2e` を通す

---

## 受け入れ条件の対応

| spec | タスク |
|------|--------|
| US1-1・2(並び) | T006・T009 |
| US1-3(お気に入り) | T006・T009 |
| US1-4(他の画面) | T006・T009 |
| US1-5(取り違えなし) | T006・T009 |
| US1-6(未登録) | T004・T006・T009 |
| US2-1 | T010 |
| US2-2(変更の反映) | T010・T011 |
| US2-3(削除の反映) | T001・T010・T011 |
| US3-1(閲覧できない) | T001・T012 |
| US3-2(外部への通信なし) | T004・T012 |
| US3-3(読み込みの失敗) | T004・T012 |
| US3-4(読み上げ) | T004・T006・T013 |
| US3-5(狭い画面) | T008・T013 |
| FR-001〜FR-011 | FR-001・002: T006・T007・T009 / FR-003: T004・T006 / FR-004: T001・T012 / FR-005・006: T001・T004・T012 / FR-007: T008・T013 / FR-008: T004・T006・T013 / FR-009: T004・T012 / FR-010: T001・T006・T010・T011 / FR-011: T014 |
| SC-001〜SC-007 | SC-001: T006・T009 / SC-002: T006・T009 / SC-003: T010 / SC-004: T012 / SC-005: T001・T012 / SC-006: T012 / SC-007: T013 |

## Dependencies & Execution Order

- Phase 2: T001・T002・T004 は並行できる。T003 は T002 の後、T005 は T004 の後。
- Phase 3: T006 は T003・T005 の後。T007 は T006 の後。T008 は T007 の後。T009 は T008 の後に通す。
- Phase 4・5: Phase 3 の後。T010〜T013 は同じ E2E のファイルを変えるため順に進める(T011 は別ファイルで並行できる)。
- Phase 6: すべての後。

## Implementation Strategy

MVP は Phase 3(US1)まで。US2・US3 は主に既存の仕組みと Phase 2・3 の実装を確かめるテストで、実装の追加は CSS の調整に限られる見込み。
