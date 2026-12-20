# UI Contracts: 039-notebook-page-actions

サーバーの API は変えない。ここでは Web の部品・関数の約束(props、DOM、名前、振る舞い)を定める。テストはこの約束を確かめる。

## §1 `CommentLink`(`apps/web/src/features/reactions/CommentLink.tsx`)

```ts
CommentLink({ handle, date, count, target }: { handle: string; date: string; count: number; target: string })
```

- 役割: リンク。`href` は `/users/${handle}/diaries/${date}`(変えない)。
- 名前: `aria-label` = `コメントを見る ${count}件(${target})`(変えない。FR-023)。
- `class`: `icon-link comment-link`。
- 子の順: 吹き出しの `svg`(`CommentIcon`。装飾)→ `<span class="icon-link__name">コメントを見る</span>` → `<span class="comment-link__count">N</span>`(実装で改めた: 名前の吹き出しが見えるときの文字の順を名前と同じにして、axe の `label-content-name-mismatch` を避ける。research.md §12)。
- 見える文字(吹き出しの名前を除く `textContent` の見える部分)は件数だけ。テストでは `link.textContent` から `.icon-link__name` の文字を除いて `'N'`、または `link.querySelector('.icon-link__name')?.textContent === 'コメントを見る'` と、件数の要素の文字を確かめる。
- 押せる範囲: 縦横 44px 以上(FR-025)。
- 名前の吹き出し: マウスを重ねる・キーボードで選ぶと `.icon-link__name` が見え、Esc で `data-name-dismissed` が付いて消える(FR-024。`useDismissibleNames` は §2 の行に付ける)。

## §2 `CardReactions`(`apps/web/src/features/reactions/CardReactions.tsx`)

```ts
export const diaryTarget: (diary: CountedDiary) => string // 「〇〇さんの〇月〇日の日記」。export する(039)
CardReactions({ diary, onLikeChange, actions }: { ...; actions?: ReactNode })
```

- 行 `<div class="card-reactions">` に `useDismissibleNames()` のハンドラーを付ける。
- 子の順: 「いいね」(ボタンまたは件数)→ `CommentLink` → `actions`(あれば)。
- `actions` がなければ、今と同じ2つだけを描く(全一覧。FR-019)。

## §3 `DiaryListItem`(`apps/web/src/features/social/DiaryListItem.tsx`)

```ts
DiaryListItem({ item, likes, openLink, onLikeChange, actions }: { ...; actions?: ReactNode })
```

- `actions` をそのまま `CardReactions` に渡す。ほかは変えない。

## §4 `DiaryActions`(`apps/web/src/features/diary/DiaryActions.tsx`)

```ts
DiaryActions({ date, favorite, visibility, onFavoriteChange, target, children }: { ...; target?: string })
```

- `target` があるとき、お気に入りのボタンの中で `.icon-link__name` の後ろに `<span class="visually-hidden">({target})</span>` を置く。名前は `お気に入り(${target})`。
- `target` がないとき(閲覧画面)は今と同じ(名前「お気に入り」)。
- ほか(`aria-pressed`、注記と `aria-describedby`、送信中の無効化とフォーカスの戻し、失敗の表示)は変えない。

## §5 `OwnDiaryActions`(新規。`apps/web/src/features/diary/OwnDiaryActions.tsx`)

```ts
OwnDiaryActions({
  diary,             // Diary(ListedDiary も可)
  visibility,        // Visibility
  target,            // string | undefined。読み上げ用の対象の日記
  onFavoriteChange,  // (favorite: boolean) => void。成功の応答の後だけ呼ぶ
  onDeleted,         // () => void | Promise<void>。DELETE の成功の後だけ呼ぶ
})
```

描くもの(この順):

1. `DiaryActions`(`date = diary.date`、`favorite = diary.favorite`、`target`)。その `children` として:
   - リンク「編集する」: `class="icon-link"`、`href = /diaries/${diary.date}/edit`、`PenIcon`、`.icon-link__name` 「編集する」+(`target` があれば)`.visually-hidden` 「(target)」
   - ボタン「削除する」: `TrashIcon`。押すと `window.confirm(\`${formatJapaneseDate(date)}の絵日記を削除しますか? 削除すると元に戻せません。\`)`。拒めば何もしない。受け入れれば `DELETE /me/diaries/${date}` → 成功で `onDeleted()`。送信中は `disabled`
   - ボタン「共有する」: `ShareIcon`。押すと `ShareDialog` を開く
2. `ShareDialog`(開いているときだけ)。閉じたら「共有する」のボタンにフォーカスを戻す。
3. 削除の失敗の `ErrorMessage`(`role="alert"`)。

名前(`target` があるとき): 「お気に入り(T)」「編集する(T)」「削除する(T)」「共有する(T)」。`target` がないときは 032 のまま。

## §6 `DiaryView`(`apps/web/src/features/diary/DiaryView.tsx`)

- `diary.author.handle === me.handle` のとき `OwnDiaryActions` を描く。`target` は渡さない。`onDeleted = () => navigate('/calendar', { replace: true })`、`onFavoriteChange = (favorite) => setDiary({ ...diary, favorite })`。
- 描かれる DOM・名前・振る舞いは今と同じ(`diary-view.test.tsx` を変えずに通す)。

## §7 `Notebook`(`apps/web/src/features/notebook/Notebook.tsx`)

```ts
Notebook({ handle, owner, notFound, empty, own, visibility }: { ...; visibility: Visibility })
```

- `UserPage` が `visibility={me.visibility}` を渡す。
- 表示中の紙が日記(`NotebookItem`)で `own` のとき、`DiaryListItem` に次を `actions` として渡す:
  ```tsx
  <OwnDiaryActions diary={sheet} visibility={visibility} target={diaryTarget(sheet)}
    onFavoriteChange={favoriteFor(sheet.date)} onDeleted={removedFor(sheet.date)} />
  ```
  - `favoriteFor(date) = (favorite) => update((s) => favoriteChanged(s, date, favorite))`
  - `removedFor(date) = () => { interactedRef.current = true; update((s) => diaryRemoved(s, date)); regionRef.current?.focus(); }`
- `own` でないとき、表紙・裏表紙・今日のページ・仮のページでは渡さない(FR-006、FR-016)。めくりの紙(`SheetCopy`)には操作を描かない(今のまま)。
- ノートの領域(`section.notebook`)に `tabIndex={-1}` を付ける(削除の後のフォーカスの置き場。research.md §6)。
- `onPointerDown`: `startsInDialog(event.target)` なら、スワイプを始めない(research.md §10)。

## §8 `notebook-state.ts`

```ts
export function favoriteChanged(s: NotebookState, date: string, favorite: boolean): NotebookState
export function diaryRemoved(s: NotebookState, date: string): NotebookState
```

規則は data-model.md §2。

## §9 `input.ts`

```ts
export function startsInDialog(target: EventTarget | null): boolean
// target が Element で、closest('dialog') が null でないとき true
```

## §10 CSS(`apps/web/src/styles.css`)

| セレクター | 内容 |
|---|---|
| `.comment-link` | `width: auto; min-width: 44px; gap: 0.25rem; padding-inline: 0.25rem; color: var(--accent);` |
| `.comment-link:is(:hover, :focus-visible):not([data-name-dismissed]) .icon-link__name` | `inset-inline-start: 0; inset-inline-end: auto;`(吹き出しを左端にそろえる) |
| `.card-reactions .diary-actions` | `display: contents;` |
| `.card-reactions .diary-actions__row` | `gap: 0.25rem;`(`flex-wrap: nowrap` は既存) |
| `.card-reactions .diary-actions__note`、`.card-reactions > .error`、`.card-reactions .diary-actions .error` | `flex-basis: 100%;` |

`style` 属性・外部の資源は使わない。
