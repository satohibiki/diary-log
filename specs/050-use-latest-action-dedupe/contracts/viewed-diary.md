# Contract: `useViewedDiary` と `UnreadProvider` の振る舞い

**Feature**: 050-use-latest-action-dedupe

外から見える約束(型・戻り値・表示)は今と同じ。本 Feature で守る・定める振る舞いを番号で挙げ、テストと対応させる。`useLatestAction` の約束(047 `contracts/use-latest-action.md` の L1〜L10)はそのまま使う。

## `useViewedDiary(handle, date)`

戻り値の形は今と同じ: `{ diary, setDiary, avatarVersion, error, loading, reload, likeChanged }`。`reload: () => Promise<void>`。

| # | 振る舞い | spec | テスト |
|---|----------|------|--------|
| V1 | `handle`・`date` の変化ごとに最初の読み込みを始め、その開始で前の日記を消す(`diary === null`、`loading === true`) | FR-003、US1-3 | 既存 `diary-subpage.test.tsx` `does not keep the previous diary when the handle or the date changes` |
| V2 | 最後に始めた読み込みが最初の読み込みで、成功したら `diary` を表示し、`avatarVersion` を新しくする | FR-003、US1-1 | 既存 `diary-subpage.test.tsx` の表示・`avatarVersion` のテスト |
| V3 | 最後に始めた読み込みが最初の読み込みで、失敗したら `error` に入れる(ページは `ErrorMessage` だけ) | FR-003、US1-2 | 既存 `diary-subpage.test.tsx`(404 で `ErrorMessage` だけ) |
| V4 | 最初の読み込みと読み直しは 1 つの規則に従う。どちらを後に始めても、それより前に始めたものの応答(成功・失敗とも)は反映しない | FR-002、US1-3・US1-6・US1-7 | 新規 `use-viewed-diary.test.tsx` |
| V5 | `reload` は `diary` を消さない。最後に始めた読み込みとして成功したら `diary` を置き換え、`reload` は解決する | FR-004、US1-4 | 既存 `comments-page.test.tsx` `keeps the diary shown while posting and deleting comments, and updates the count (US1-4)` |
| V6 | `reload` が最後に始めた読み込みとして失敗したら、`reload` はその失敗(`api()` の値そのもの)で reject する。`error` は変えず、`diary` は残る | FR-004、US1-5 | 既存 `comments-page.test.tsx` `shows an error and does not keep the old count as correct ...`。新規でフックの `error === null`・`diary` が残ることを確かめる |
| V7 | 追い越された `reload` は、成功・失敗とも何も反映せず、解決する(reject しない) | FR-005、Clarifications Q3 | 新規(置き換えの前に失敗する) |
| V8 | 追い越された最初の読み込みの失敗は `error` に入れない | Clarifications Q3、Edge Cases | 新規(置き換えの前に失敗する) |
| V9 | 画面から外れた後に終わった読み込み・読み直しは、何も反映しない。`reload` は解決する | US1-8、Clarifications Q5 | 新規(失敗の場合は置き換えの前に失敗する) |
| V10 | 捨てた応答の値・エラーを、ログ・端末・エラーメッセージに出さない | FR-010 | quickstart.md §3 の検索 |

## `UnreadProvider` / `useUnread()`

`UnreadValue = { state: UnreadState; refresh: () => Promise<void> }` は今と同じ。

| # | 振る舞い | spec | テスト |
|---|----------|------|--------|
| U1 | 初回の確認の前は `unknown`(件数も失敗の印も出ない) | US2-1 | 既存 `app-shell.test.tsx` |
| U2 | 最後に始めた確認が成功したら `count`、失敗したら `failed`(前の件数を残さない) | FR-006、US2-2・US2-3 | 既存 `app-shell.test.tsx`(件数・「99+」・失敗の印・成功の後の失敗) |
| U3 | 確認のきっかけは、初回・`pathname` の変化・`refresh()`。回数は今と同じ | FR-006、US2-4 | 既存 `checks again on every screen change`・`checks again when a screen asks for it with refresh()` |
| U4 | 前に始めた確認の応答(成功・失敗とも)は、後の確認の結果を変えない | FR-006、US2-5 | 既存 `ignores the response of an older request that arrives late`(成功)、新規(失敗) |
| U5 | `refresh()` は reject しない | FR-006 | 047 contracts L7(`run` の約束)。U3 のテストで `void refresh()` が未処理の reject を出さない |
| U6 | 結果はメモリだけに置く | 014 FR-012 | 既存 `keeps nothing in the web storage (FR-012)` |
