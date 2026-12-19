# UI Contract: タグの付箋風の見た目と「+」ボタン(037)

API の変更はない。部品と CSS の約束だけを定める。

## §1 `tagColor`(`apps/web/src/lib/tag-color.ts`)

```ts
export const TAG_COLOR_COUNT = 6;
/** タグの付箋の色の番号(0〜5)。tagKey が等しいタグは同じ番号 */
export function tagColor(tag: string): number;
```

- 入力は表示している文字のままでよい(中で `tagKey` を通す)。
- 期待値: `誕生日`→0、`travel`→1、`読書`→2、`ごはん`→3、`旅行`→4、`散歩`→5。`Travel`・`ｔｒａｖｅｌ`・`#travel`→1。
- 例外を投げない。ログを出さない。

## §2 付箋の要素(両方の部品で共通)

付箋の要素は次を持つ。

- `class` に `sticky-note`
- `data-color="{tagColor(tag)}"`(数字だけ)
- `style` 属性を持たない
- タグの文字は子の文字列として描く

| 部品 | 付箋の要素 | 傾きを付ける要素 |
|---|---|---|
| `TagInput`(記入・検索のチップ) | `<li class="tag-chip sticky-note" data-color>`(中に文字の `<span>` と「外す」ボタン。今と同じ) | その `li`(`.tag-chips > li`) |
| `DiaryTags`(閲覧) | `<button class="sticky-note" data-color>`(中身・名前は今と同じ: `#` と文字は `aria-hidden`、`aria-label="{tag} のタグで検索"`) | 親の `li`(`.diary-tags > li`) |

名前・役割・`type="button"`・押したときの振る舞いは 022 のまま。

## §3 「+」ボタン(`TagInput`)

```tsx
<div className="tag-input__row">
  <input role="combobox" ... />            {/* 今と同じ */}
  <button type="button" className="icon-link" onClick={add} {...nameHandlers}>
    <PlusIcon />
    <span className="icon-link__name">タグを追加</span>
  </button>
</div>
{/* 候補の listbox・メッセージは今と同じく、この後ろ */}
```

- アクセシブルな名前は「タグを追加」(DOM の文字)。`aria-label`・`title` は付けない。
- `add` = `commitField()` → `inputRef.current?.focus()`。`onMouseDown` で `preventDefault` しない。
- `disabled` にしない(入力欄が空でも押せる。何も起きない。FR-012)。
- タブの順: 入力欄 → 「+」。チップの「外す」ボタンは今と同じく入力欄の前。
- 記入画面(`DiaryForm`)と検索画面(`SearchPage`)は `TagInput` を使うだけで、変更はない。

## §4 確定の約束(SC-005)

同じ `value` と入力欄の文字に対して、次の3つの結果(`onChange` に渡るタグ、示すメッセージの種類と文、入力欄に残る文字)は一致する。

1. 候補を選ばずに Enter
2. 「+」を押す
3. `handleRef.current.commit()`(保存・検索のとき)

## §5 CSS の約束(`apps/web/src/styles.css`)

| 名前 | 定義する場所 | 値 |
|---|---|---|
| `--note-0`〜`--note-5` | `:root`(明)と `@media (prefers-color-scheme: dark) { :root }`(暗)に各1回 | research.md §3 の表。`#rrggbb` で書く |
| `--note-shadow`・`--note-shadow-raised` | 同上 | research.md §4 |
| `.sticky-note` | 1つの規則 | `color: var(--fg)`、`border: 0`、`border-radius: 0`、`padding: 0.25rem 0.625rem`、`box-shadow: var(--note-shadow)`、糊の帯(`background-image` だけで書く)、`max-width: 100%`、`overflow-wrap: anywhere` |
| `.tag-chip.sticky-note` | 1つの規則 | `padding-inline-end: 0.125rem`(「外す」ボタンの分。下の詳細度の注) |
| `.sticky-note[data-color='N']` | N = 0〜5 の6つ(それ以外の番号の規則は作らない) | `background-color: var(--note-N)` |
| 傾き | `:is(.tag-chips, .diary-tags) > li:nth-child(4n+k)`(k = 1〜4) | −1.5°、1°、−0.75°、1.5°。絶対値は 2° 以下 |
| `.diary-tags .sticky-note:is(:hover, :focus-visible)` | 1つの規則 | `box-shadow: var(--note-shadow-raised)`、`translate: 0 -1px`、`text-decoration: underline` |
| `.tag-input__row` | 1つの規則 | `display: flex; align-items: center; gap: 0.25rem`。入力欄は `flex: 1; min-width: 0` |

022 の `.tag-chip` の `border`・`border-radius: 999px`・`background: var(--paper)` と、`.diary-tags li` の `color: var(--muted)` は取り除く(付箋の規則に置き換える)。`.tag-chip button` の押せる大きさ(2rem 以上)は残す。

### 詳細度と順番の注

- `.tag-chip` と `.sticky-note` はどちらも詳細度 (0,1,0) で、同じなら後に書いた規則が効く。順番に頼らないよう、`.tag-chip` には並び(`display: inline-flex`・`align-items`・`gap`)だけを残し、`padding`・`border`・`border-radius`・`background` を持たせない。付箋の余白は `.sticky-note`、チップだけの右の余白は `.tag-chip.sticky-note`((0,2,0))で書く。
- 閲覧画面の付箋は `<button>` なので、全体の `button` の規則((0,0,1): `padding`・`border`・`border-radius`・`background: var(--paper)`)がかかる。`.sticky-note`((0,1,0))の `border: 0`・`border-radius: 0`・`padding` がこれに勝つので、`.diary-tags .sticky-note` に打ち消しの規則は**作らない**。
- 付箋の規則では `background` の一括指定を使わない。色は `.sticky-note[data-color='N']`((0,2,0))の `background-color`、糊の帯は `.sticky-note` の `background-image` で書く(一括指定を使うと、より詳細度の高い規則以外で色が消える)。`button` の `background: var(--paper)` は (0,0,1) なので、どちらにも負ける。
