# Data Model: フォロー中メンバーの公開日記への「いいね」・コメント

**Feature**: `011-diary-likes-comments` | **Date**: 2026-12-06

## 1. テーブル(新規、マイグレーション `0003`)

### `diary_likes`(「いいね」)

| 列 | 型 | 制約 | 内容 |
|---|---|---|---|
| `id` | `uuid` | PK、`gen_random_uuid()`(v4) | 反応の ID。API で使う(アバターの URL) |
| `diary_id` | `uuid` | NOT NULL、FK → `diaries.id` **ON DELETE CASCADE** | 対象の日記 |
| `author_tag` | `bytea` | NOT NULL | `HMAC("reaction-author", "<diary_id>:<利用者ID>")`(32 バイト)。日記ごとの仮名 |
| `seq` | `bigint` | NOT NULL、`GENERATED ALWAYS AS IDENTITY` | 並び順。API に出さない |
| `content_enc` | `bytea` | NOT NULL | 暗号化した JSON(下記) |
| `key_version` | `integer` | NOT NULL | 暗号の鍵のバージョン |

- 一意制約: `diary_likes_diary_author_unique (diary_id, author_tag)` — 1人1日記につき1つ(FR-002)
- インデックス: 一意制約が `diary_id` での検索を兼ねる

### `diary_comments`(コメント)

| 列 | 型 | 制約 | 内容 |
|---|---|---|---|
| `id` | `uuid` | PK、`gen_random_uuid()`(v4) | コメントの ID。削除・カーソル・アバターの URL で使う |
| `diary_id` | `uuid` | NOT NULL、FK → `diaries.id` **ON DELETE CASCADE** | 対象の日記 |
| `author_tag` | `bytea` | NOT NULL | `diary_likes` と同じ式 |
| `seq` | `bigint` | NOT NULL、`GENERATED ALWAYS AS IDENTITY` | 投稿順(FR-003a)。API に出さない |
| `content_enc` | `bytea` | NOT NULL | 暗号化した JSON(下記) |
| `key_version` | `integer` | NOT NULL | 暗号の鍵のバージョン |

- インデックス: `diary_comments_diary_seq_idx (diary_id, seq)` — 日記ごとの投稿順の取得、ページ分け
- インデックス: `diary_comments_diary_author_idx (diary_id, author_tag)` — 退会時の削除

### 持たない列(FR-014c、FR-017)

`created_at`、`updated_at`、既読にした日時、閲覧回数、平文の利用者 ID、平文の未読の印。日時型の列を1つも持たないことを結合テストで確かめる。

## 2. 暗号化する内容(`content_enc` の平文)

`apps/server/src/reactions/repository.ts` の `sealLike` / `sealComment` と `readLike` / `readComment` の1箇所で封印・解釈する。

```text
いいね:   {"userId":"<uuid>","unread":0|1}
コメント: {"authorId":"<uuid>","body":"<1〜200書記素>","unread":0|1}
```

- AAD: `aad('diary.like', '<diary_id>:<id>')`、`aad('diary.comment', '<diary_id>:<id>')`
- `unread` は必ず `0` / `1`(固定長)で書き込み、キーを省かない。読み込みで `0` / `1` 以外、キーの欠落、`userId`・`authorId` が UUID でない、`body` が `commentBodySchema` を満たさない場合は、内容を含まない固定のメッセージの例外にする(憲章 VIII)
- 読み込み時に `author_tag` と `HMAC(diary_id:復号した ID)` が一致しなければ例外にする(行の改ざんの検出)

## 3. 状態の遷移

### いいね(1人1日記)

```text
なし --付ける(PUT liked=true)--> あり(unread=1)
あり --外す(PUT liked=false)--> なし            ※ 行を削除。未読も消える
あり(unread=1) --本人の既読化--> あり(unread=0)
同じ状態への操作 --> 変化なし(エラーにしない)
```

### コメント

```text
なし --投稿(他人)--> あり(unread=1)
なし --投稿(本人の返信)--> あり(unread=0)
あり --削除(書き手 or 本人)--> なし              ※ 行を削除。未読も消える
あり(unread=1) --本人の既読化--> あり(unread=0)
```
編集はない(FR-003a)。

### 日記・利用者との関係

| 出来事 | 反応 |
|---|---|
| 日記の編集・スタイルの変更 | 変わらない(FR-009) |
| 日記の削除 | FK のカスケードで削除(FR-011) |
| 本人の退会 | 本人の日記のカスケードで削除 + 本人が他の日記に付けた反応を `author_tag` で削除(FR-012) |
| 非公開への切り替え | 保持。本人以外に提供しない(FR-010) |
| フォロー解除・フォロワーの削除・ブロック | 保持。書き手は閲覧判定で 404(FR-013) |

## 4. 共有の型(`packages/shared`)

### スキーマ(`src/schemas.ts`)

```ts
export const COMMENT_MAX = 200;
export const commentBodySchema; // string: trim 後に空でない('empty')、書記素 ≤ 200('too_long')、改行以外の制御文字なし('control_character')
export const commentCreateSchema = z.strictObject({ body: commentBodySchema });
export const likeBodySchema = z.strictObject({ liked: z.boolean() });
```

### 応答の型(`src/api.ts`)

```ts
/** 反応の書き手。ハンドル(ID)・メールアドレスを持たない(FR-020) */
export type ReactionAuthor = { nickname: string; avatarUrl: string | null; isMe: boolean };

export type Like = { id: string; author: ReactionAuthor };
/** canLike: 閲覧者が本人でないとき true。liked: 閲覧者自身の「いいね」の有無 */
export type LikeList = { items: Like[]; liked: boolean; canLike: boolean };
export type LikeState = { liked: boolean };

/** canDelete: 書き手が自分、または閲覧者が日記の本人 */
export type Comment = { id: string; body: string; author: ReactionAuthor; canDelete: boolean };
export type CommentPage = { items: Comment[]; nextCursor: string | null };
```

- どの型も `unread`・件数・日時・`seq` を持たない(FR-014d、FR-017)。未読は本人専用の `GET /me/reactions/unread`(既存の `DiaryPage`)でだけ表す
- `Diary` 型は変えない(一覧・ユーザーページに反応を出さない)

## 5. サーバー内部の型(`apps/server/src/reactions/repository.ts`)

```ts
type StoredLike = { userId: string; unread: boolean };
type StoredComment = { authorId: string; body: string; unread: boolean };
```

`unread` の真偽と保存値 `0` / `1` の変換は、この1箇所だけで行う。
