# UI Contract: 「いいね」のアイコンと件数

**Feature**: `044-like-count-ui` | **Date**: 2026-12-25

テストが頼ってよい約束(役割・名前・class・属性)を定める。ここにない DOM の細部は実装で変えてよい。

## HeartIcon(`apps/web/src/components/icons.tsx`)

```tsx
<HeartIcon filled={boolean} />
```

- 既存の `Icon` で描く `svg.icon`。`aria-hidden="true"`、`focusable="false"`、`stroke="currentColor"`。
- `filled` のとき `fill="currentColor"`、そうでないとき `fill="none"`(`StarIcon` と同じ)。

## LikeTally(`apps/web/src/features/reactions/LikeCount.tsx` から export)

```tsx
<LikeTally liked={boolean} count={number} />
```

- 子の順: `HeartIcon`(`filled={liked}`)→ `span.like-tally__count`(件数の数字。省略しない)。
- 単独では役割を持たない。ボタンの中身、または `LikeCount` の見える部分として使う。

## LikeButton(付けられる日記。変更)

```tsx
<LikeButton handle date liked count target? onChange />
```

- 外枠 `div.like-button`(列の中では `display: contents`)の中に、`button.icon-link.like-button__toggle` と、失敗のとき `p.error[role=alert]`。
- ボタン: 名前 `いいね N件` / `いいね N件(target)`、`aria-pressed={liked}`、送信中は `disabled`。中身は `LikeTally`。
- 振る舞い(付け外し・送信中・フォーカスの戻し・429 の文言)は 011・020 のまま。

## LikeCount(付けられない日記。新規)

```tsx
<LikeCount count target? />
```

- `span.icon-link.like-count`。`button`・`a` を持たず、フォーカスを受けない。
- 見える部分 `LikeTally`(`liked={false}`)は `aria-hidden="true"` の要素の中。
- 隠し文字 `span.visually-hidden`: `いいね N件` / `いいね N件(target)`。

## LikersLink(新規。`LikeLink` を置き換える)

```tsx
<LikersLink handle date count target? current? />
```

- `a.likers-link`、`href` = `diaryPath(handle, date, 'likes')`(`/users/:handle/diaries/:date/likes`)。
- 見える文字: `いいねした人`。名前(`aria-label`): `いいねした人を見る N件` / `いいねした人を見る N件(target)`。
- `current` のとき `aria-current="page"`(下の線 3px と色で示す。042 と同じ規則)。
- 文字は件数より小さく(`0.8125rem`)、下線付き。押せる範囲は 44px × 44px 以上。

## CardReactions(変更。props は変えない)

子の順(DOM = 見た目 = Tab の順):

1. `canLike === true` → `LikeButton`、それ以外 → `LikeCount`
2. `likeCount > 0 || current === 'likes'` のときだけ `LikersLink`(`current={current === 'likes'}`)
3. `CommentLink`
4. `actions`
5. (列の中のエラーは CSS で最後の行に出る)

`withTarget` が true のとき、ボタン・表示・リンクの名前に `diaryTarget(diary)` を加える(今と同じ)。

## 見た目の約束(`styles.css`)

| 対象 | 規則 |
|---|---|
| `.like-button__toggle`・`.like-count` | コメントのリンクと同じ規則を共有する(枠・背景なし、`--accent`、幅は中身、`min-width`/`min-height` 44px、ハートと件数のあいだ `0.25rem`、`white-space: nowrap`) |
| `.card-reactions .icon` | 既存の 1.25em がハートにも効く |
| `.likers-link` | `0.8125rem`、下線、`--accent`、`min-height`/`min-width` 44px、`border-block: 3px solid transparent`、`white-space: nowrap` |
| `.likers-link[aria-current='page']` | `.icon-link[aria-current='page']` と同じ規則(下の線を `--accent`) |
| `.card-reactions .like-button` | `display: contents` |
| `.card-reactions .error` | `flex-basis: 100%; order: 1` |
| 強制カラー | ボタンの無効は既存の `.icon-link:disabled { color: GrayText }`。SVG は `currentColor` |

## 取り除くもの

- `LikeLink`(`apps/web/src/features/reactions/LikeLink.tsx`)と、`.like-link`・`.like-link__count` の CSS。
- `.like-button button` の `min-width`/`min-height` の規則(`.like-button__toggle` の規則に含める)、`.like-button { margin }` の規則。
