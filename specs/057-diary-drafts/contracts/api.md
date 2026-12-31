# API Contract: 絵日記の下書き(057)

ベースパスは今と同じ `/api/v1`。認証・CSRF の対策(`requireAuth('full')`、`apiGuard`)・エラーの形(problem+json)は既存のまま。
エラーの本文・ログに、日記の内容と状態を含めない。

## 共通: `Diary` の `draft`

日記を返すすべての応答(`Diary`・`CountedDiary`・`ListedDiary`)に `draft: boolean` を加える。

- 本人以外への応答に、`draft: true` の日記は**現れない**(第2段の閲覧条件。data-model.md §2)。
- 下書きの形は data-model.md §3 の `DraftDiary`(`body` が空・`weather: null`・絵日記の `imageUrl: null` がありうる)。

## `POST /me/diaries`(作成。変更)

`multipart/form-data` に任意の欄を加える。

| 欄 | 値 | 意味 |
|---|---|---|
| `draft` | `'true'` / `'false'`(省略は `'false'`) | `'true'` は下書きとして作る。それ以外の値・ファイルは 422 `{ field: 'draft', code: 'invalid' }` |

- `draft='true'` のときの検証は data-model.md §1「保存時の判定」の下書きの列。何も入力がなければ 422 `{ field: 'content', code: 'empty' }`。
- その日付に日記(下書き・公開済みのどちらでも)があれば、今と同じ 409 `diary-exists`。
- 応答は 201 の `Diary`(`draft` を含む)。

## `PUT /me/diaries/:date`(編集・公開。変更)

| 欄 | 値 | 意味 |
|---|---|---|
| `draft` | `'true'` / `'false'` / 省略 | `'true'`: 下書きのまま更新。省略・`'false'`: 公開済みとして保存(下書きなら公開する) |

判定の順序(既存の 404 → 検証 → 画像に、状態の判定を加える):

1. 日付の形式が不正・本人の行がない → 404
2. `draft` の値が不正 → 422 `{ field: 'draft', code: 'invalid' }`
3. `draft='true'` で、保存済みが公開済み → **409 `diary-published`**(「公開済みの絵日記は下書きに戻せません」)。何も書き込まない(FR-015a)
4. 内容の検証(`draft='true'` は下書きの規則、それ以外は公開済みの規則)→ 422
5. 画像の処理

- 公開(下書き → 公開済み)・下書きの更新は `updated_at` を更新する。お気に入りの印・タグ(省略時)は今と同じく引き継ぐ。
- 応答は 200 の `Diary`。

## `PUT /me/diaries/:date/favorite`(変更なし)

保存済みの `draft` を引き継ぐ。下書きにもお気に入りを登録・解除できる。

## `DELETE /me/diaries/:date`(変更なし)

下書きも同じく削除できる。

## `GET /me/drafts`(新規)

本人の下書きの日付。

- 応答 200: `{ "dates": ["2026-12-31", "2026-12-29"] }`(新しい順、重複なし。0 件なら `[]`)。応答のキーは `dates` だけ。
- 本人の日記を新しい順に読み、`parseStoredJson` の `draft` だけを見て求める。保存しない。
- 未ログイン → 401。ほかの利用者の下書きは返さない(`:handle` を受け取らない)。

## `GET /me/diaries?month=`(カレンダー。変更なし・意味の確認)

- `dates`・`favoriteDates` は本人の下書きの日付を含む(FR-019)。
- `followingDates` は、フォロー中の人の**公開済み**の日記がある日付だけ(下書きの日付を含めない。FR-003)。

## 本人以外の経路(変更: 下書きを除く)

| エンドポイント | 下書きに対する応答 |
|---|---|
| `GET /users/:handle/diaries/:date`・`…/image` | 存在しない場合と同じ 404 |
| `GET /users/:handle/diaries/:date/likes`・`…/comments`・`…/reactions/:reactionId/avatar` | 本人以外: 同じ 404。本人: 今と同じ(反応がないため空) |
| `PUT …/like`・`POST …/comments`(反応の追加) | 本人以外: 同じ 404。本人: 404(下書きには反応を付けられない。FR-005) |
| `GET /feed`(`?date=` を含む)・`GET /users/:handle/diaries` | 項目に含めない。カーソルの位置・`nextCursor` の有無も、下書きがない場合と同じ |
| `GET /feed/notebooks` | 公開済みの日記がない所有者は表紙を出さない。`latestDate` は最新の公開済みの日付 |
| `GET /users/:handle/notebook` | 項目・`hasOlder`・`hasNewer`・`latestDate` に下書きを含めない。`?date=<下書きの日付>` は 404 |
| `POST /search` | 他人の下書きは一致の対象にしない。本人の下書きは対象にし、`draft: true` で返す |

本人が自分の `:handle` で上の経路を使う場合は、今と同じく自分の日記として下書きを含める(`draft: true`。自分のノート・自分の利用者の画面)。
いいね・コメントの追加だけは、本人の下書きでも 404。

## エラーの一覧(追加分)

| 状態 | `type` / `errors` | 文言(画面) |
|---|---|---|
| 409 | `diary-published` | 公開済みの絵日記は下書きに戻せません |
| 422 | `{ field: 'draft', code: 'invalid' }` | (画面からは起きない) |
| 422 | `{ field: 'content', code: 'empty' }` | 何も入力されていないため、下書き保存できません |
