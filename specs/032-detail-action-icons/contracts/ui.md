# UI Contract: 閲覧画面の操作の列

API は変更なし。画面の部品の約束だけを書く。

## 1. DiaryActions(`apps/web/src/features/diary/DiaryActions.tsx`、新規。`FavoriteToggle.tsx` を置き換える)

### 引数

| 引数 | 型 | 説明 |
|---|---|---|
| `date` | `string` | 日記の日付。`PUT /me/diaries/<date>/favorite` に使う(010 のまま) |
| `favorite` | `boolean` | お気に入りの状態 |
| `visibility` | `Visibility` | 本人の公開設定。`public` のときだけ注記を出す |
| `onFavoriteChange` | `(favorite: boolean) => void` | 切り替えの成功の応答を受けてから呼ぶ(010 FR-015) |
| `children` | `ReactNode` | 星の後ろに同じ列で並べる操作(閲覧画面では編集・削除・共有) |

### 描く構造

```html
<div class="diary-actions">
  <div class="diary-actions__row">  <!-- mouseover・mouseout・blur を受ける(research.md §3.1) -->
    <button type="button" class="icon-link" aria-pressed="false|true"
            aria-describedby="<注記の id>(公開中だけ)" disabled(送信中)>
      <svg aria-hidden="true" focusable="false">星(線だけ|塗りつぶし)</svg>
      <span class="icon-link__name">お気に入り</span>
    </button>
    {children}
  </div>
  <p id="<注記の id>" class="diary-actions__note">公開中は、承認済みのフォロワーにもお気に入りの星マークが表示されます。</p>  <!-- 公開中だけ -->
  <p role="alert" class="error">…</p>  <!-- 切り替えの失敗のときだけ -->
</div>
```

- 星のボタンの名前は「お気に入り」で、状態によらず変えない。`title`・`aria-label` を付けない(FR-008)。
- 送信中は `disabled`。送信が終わったら、押したのが星のボタンならフォーカスを戻す(010 SC-007 のまま)。
- 失敗では星の形・`aria-pressed` を変えず、失敗を `role="alert"` で示す(010 FR-015、憲章 VIII)。

## 2. DiaryView の操作の列(`apps/web/src/features/diary/DiaryView.tsx`、変更)

本人の日記(`diary.author.handle === me.handle`)のときだけ描く(FR-013)。今の `<FavoriteToggle>` と `<p class="diary-actions">` を、次の1つに置き換える。

```tsx
<DiaryActions date={date} favorite={diary.favorite} visibility={me.visibility} onFavoriteChange={…}>
  <Link to={`/diaries/${date}/edit`} className="icon-link"><PenIcon /><span className="icon-link__name">編集する</span></Link>
  <button type="button" className="icon-link" disabled={remove.pending} onClick={…}><TrashIcon /><span className="icon-link__name">削除する</span></button>
  <button ref={shareButtonRef} type="button" className="icon-link" onClick={…}><ShareIcon /><span className="icon-link__name">共有する</span></button>
</DiaryActions>
```

| 順 | 操作 | 役割 | 名前 | アイコン | 振る舞い(変えない) |
|---|---|---|---|---|---|
| 1 | お気に入り | ボタン(`aria-pressed`) | お気に入り | 星(線だけ / 塗りつぶし) | 010: 確認なしで切り替え |
| 2 | 編集 | リンク | 編集する | ペン(`PenIcon`) | 001: `/diaries/<date>/edit` へ移る |
| 3 | 削除 | ボタン | 削除する | ごみ箱(`TrashIcon`) | 001: `window.confirm` の確認 → `DELETE /me/diaries/<date>` → `/calendar` へ(`replace`)。送信中は `disabled`。失敗は今の位置の `ErrorMessage` |
| 4 | 共有 | ボタン | 共有する | 共有(`ShareIcon`) | 006: `ShareDialog` を開き、閉じたらこのボタンへフォーカスを戻す |

- 削除の確認の文言・削除の失敗の表示の位置・共有のダイアログは変えない(FR-014)。
- 他人の日記・読み込みの失敗・日記がない日には、列を描かない(FR-013。今のまま)。

## 3. アイコン(`apps/web/src/components/icons.tsx`、変更)

| 部品 | 変更 | 図形 |
|---|---|---|
| `Icon`(内部) | 引数 `filled?: boolean` を加え、`fill={filled ? 'currentColor' : 'none'}` | — |
| `StarIcon` | 引数 `{ filled?: boolean }` を加え、`Icon` へ渡す。既定は線だけ(ヘッダーは変わらない) | 今の五角の星 |
| `PenIcon` | 変更なし | 今のペン |
| `TrashIcon` | 新規 | ふた・取っ手・本体・縦線2本 |
| `ShareIcon` | 新規 | 上が開いた箱 + 上向きの矢印 |

すべて `aria-hidden="true"`・`focusable="false"`・`stroke="currentColor"`・`style` 属性なし(FR-016)。

## 4. 名前の吹き出しと Esc(`apps/web/src/components/use-dismissible-names.ts`、新規。`Layout.tsx` から移す)

```ts
export function useDismissibleNames(): {
  onMouseOver: (event: MouseEvent) => void;   // 最も近い .icon-link をホバー中として記録
  onMouseOut: (event: MouseEvent) => void;    // .icon-link の外へ出たら記録を消し、data-name-dismissed を外す
  onBlur: (event: FocusEvent) => void;        // フォーカスが外れた .icon-link から data-name-dismissed を外す
};
```

- `document` の `keydown` で Esc を受け、ホバー中と `document.activeElement` の `.icon-link` に `data-name-dismissed` を付ける(014 のまま)。フォーカスは移さない。
- 1つの要素に付けても、`.icon-link` を含む入れ物に付けても動く(イベントの委譲)。`Layout` のヘッダーと `DiaryActions` の列が使う。

## 5. 見た目(`apps/web/src/styles.css`、変更)

| セレクター | 規則 |
|---|---|
| `.diary-actions` | 列・注記・失敗を縦に積む入れ物。上下の余白は今の `.favorite-toggle` と同じ程度(`margin: 0.5rem 0`) |
| `.diary-actions__row` | `display: flex; flex-wrap: nowrap; gap: 0.5rem; align-items: center; justify-content: flex-start` |
| `button.icon-link` | 既存の `button` の `padding`・`border-inline`・`border-radius`・`background` を打ち消す(`.icon-link` の上下の透明な線は残す) |
| `.diary-actions .icon-link:not(:last-child):is(:hover, :focus-visible):not([data-name-dismissed]) .icon-link__name` | 最後(共有)以外の吹き出しを左端にそろえる(`inset-inline-start: 0; inset-inline-end: auto`)。最後のアイコンは既存の右端そろえのまま(左端そろえだと、文字 200%・360px 幅で右へ 6px はみ出すため。research.md §4)。表示の規則(`.icon-link:is(:hover, :focus-visible):not([data-name-dismissed]) .icon-link__name`、詳細度 (0,4,0))より高い詳細度にして確実に上書きする |
| `.diary-actions__note` | 今の `.favorite-toggle__note` と同じ(`font-size: 0.875rem; margin: 0`) |
| `@media (forced-colors: active)` の `.icon-link:disabled` | `color: GrayText` |
| `.favorite-toggle`・`.favorite-toggle__note`・旧 `.diary-actions`(`gap: 1rem`) | 削除(使われなくなる) |
