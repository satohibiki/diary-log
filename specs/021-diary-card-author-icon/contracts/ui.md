# UI Contract: 日記の見出しと書き手のアイコン

API の変更はない(research.md §1)。使う既存の契約:

- `GET /api/v1/users/:handle/avatar` → 200 `image/webp`(`Cache-Control: no-store`)/ 未登録・ブロック・不正なハンドルは 404 / 未ログインは 401。クエリ `v` はサーバーが読まない。
- 日記の応答の `author: { handle, nickname, hasAvatar }`(変更なし)。

## `lib/avatar.ts`

```ts
/** プロフィール画像のパス。ハンドルは encodeURIComponent で包む */
export function avatarPath(handle: string): string; // '/api/v1/users/<handle>/avatar'

/** 文書の中で単調に増える正の整数。日記の読み込みごとに1つ採る。
 *  プロフィール画面の番号(0 から)と同じ URL にならないよう、1,000,001 から数える
 *  (同じ URL になると、Firefox・WebKit がプロフィール画面で変更前の画像を使い回す) */
export function nextAvatarVersion(): number;
```

- `UserPage` は `avatarPath(user.handle)`、`ProfilePage` は `` `${avatarPath(me.handle)}?v=${avatarVersion}` `` を使う。どちらも生成される URL は現在と同じ。

## `AuthorIcon`(`apps/web/src/features/diary/AuthorIcon.tsx`)

```ts
type Props = { author: UserSummary; version: number };
```

| 条件 | 描く要素 |
|------|----------|
| `author.hasAvatar === false` | `DefaultAvatarIcon`(`<svg class="avatar small avatar--default" aria-hidden="true" focusable="false">`)。画像の要求をしない |
| `author.hasAvatar === true` | `<img class="avatar small" src="/api/v1/users/<handle>/avatar?v=<version>" alt="">` |
| 上の `img` で `error` | `DefaultAvatarIcon` に置き換える。`img` を残さない。`console` に出力しない。通知しない |

- 押せない(リンク・ボタンにしない)。フォーカスを受けない。
- アクセシブルな名前を持たない(装飾。FR-008)。

## `DiaryCard`(`apps/web/src/features/diary/DiaryView.tsx`)

```ts
type Props = { diary: Diary; avatarVersion: number };
```

見出しの構造(上から順に、FR-001):

```html
<header class="diary-page__heading">
  <h2>2026年12月10日(木)</h2>
  <!-- お気に入りの日記だけ -->
  <span class="favorite-star" role="img" aria-label="お気に入り">★</span>
  <p class="diary-page__author">
    <!-- AuthorIcon -->
    <img class="avatar small" src="/api/v1/users/bob/avatar?v=3" alt="">
    <span class="diary-page__nickname">ぼぶ</span>
  </p>
</header>
```

- ニックネームはテキストとしてだけ描く。ID(ハンドル)は文字として出さない。
- 見出しの読み上げは「日付」「お気に入り(ある場合)」「ニックネーム」で、アイコンは含まれない。

## 番号の採り方

| 画面 | 番号を採る時点 | 番号を使う範囲 |
|------|----------------|----------------|
| `DiaryView`(閲覧画面) | 日記の読み込みの成功時(`handle`・`date` が変わったときを含む) | その日記の見出し。お気に入りの切り替えなどで日記を更新しても変えない |
| `DiaryList`(みんなの日記・ユーザーページ・カレンダーの「みんなの日記」・お気に入り・新しい反応) | 各ページの読み込みの成功時(最初のページ・「もっと見る」) | そのページの全項目。「いいね」の更新では変えない |

## スタイル(`styles.css`)

```css
.diary-page__author { display: inline-flex; align-items: center; gap: 0.5rem; min-width: 0; margin: 0; }
.diary-page__nickname { overflow-wrap: anywhere; }
.avatar--default { /* .avatar.small の大きさ・枠・円形をそのまま使い、背景と線の色だけを付ける */ }
```

- 幅 320px・360px で、長い名前でも見出しの横スクロールが発生しない(SC-007)。アイコンと名前は同じ行のまとまりとして折り返す。
