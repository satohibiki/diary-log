# Data Model: 日記の見出しに書き手のプロフィール画像を表示

保存形式・テーブル・マイグレーション・API の型の変更はない。

## 既存のデータ(変更なし)

| 実体 | 場所 | 本機能での使い方 |
|------|------|------------------|
| プロフィール画像 | `users.avatar_enc`(暗号化、WebP、長辺 400px、埋め込み情報なし。001) | 既存の `GET /api/v1/users/:handle/avatar` で取得するだけ |
| `UserSummary` | `packages/shared/src/api.ts`: `{ handle: string; nickname: string; hasAvatar: boolean }` | `Diary.author` として、6画面の応答にすでに含まれる。`hasAvatar` で画像を要求するか既定のアイコンを出すかを決め、`handle` で URL を組み立てる |

## 画面のメモリだけの値(新規、保存しない)

| 名前 | 型 | 定義 | 規則 |
|------|----|------|------|
| `avatarVersion` | 正の整数 | `nextAvatarVersion()`(`apps/web/src/lib/avatar.ts`)が返す、文書の中で単調に増える連番 | 日記の読み込み(`DiaryList` の1ページ、`DiaryView` の1回の読み込み)ごとに1つ採る。その読み込みで得た日記すべてに同じ値を使う。サーバーは読まない。端末に保存しない |
| 失敗した URL | `string \| null` | `AuthorIcon` の状態 | 画像の `error` で記録する。描く URL がこれと同じなら既定のアイコンを描く。URL が変われば(次の読み込み)再び画像を試す |

## 見出しの状態(`AuthorIcon` の出し分け)

```text
author.hasAvatar = false            → 既定のアイコン(画像を要求しない)
author.hasAvatar = true
  ├─ 読み込み中・成功               → <img src="/api/v1/users/<handle>/avatar?v=<avatarVersion>" alt="">
  └─ 読み込みの失敗(error)        → 既定のアイコン(通知なし。FR-009)
```

## DiaryList の項目

`DiaryList` の項目の型(画面の内部)に `avatarVersion: number` を加える。ページの読み込みの成功時に、そのページの全項目へ同じ番号を付ける。「いいね」の付け外しで項目を更新しても番号は変えない(再読み込みではないため)。
