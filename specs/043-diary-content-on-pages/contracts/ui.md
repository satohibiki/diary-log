# UI Contract: 各ページの日記の表示(043)

042 の `specs/042-diary-icon-pages/contracts/ui.md` のうち、各ページの「並び」の部分をこの文書で置き換える。それ以外(見出しの文言・列のアイコン・今のページの示し方・中身・失敗の表示)は 042 のまま。

## 部品

### `DiaryCard`(移動のみ、`features/diary/DiaryCard.tsx`)

- `DiaryView.tsx` から中身を変えずに移す。props は今と同じ `{ diary: Diary; avatarVersion: number }`。
- 利用者: `DiaryWithIcons`、`DiaryListItem`、`Notebook`。

### `DiaryWithIcons`(新規、`features/diary/DiaryWithIcons.tsx`)

```ts
function DiaryWithIcons(props: {
  diary: ListedDiary;
  avatarVersion: number;
  onLikeChange: (state: LikeState) => void;
  onFavoriteChange: (favorite: boolean) => void;
  /** 今いるページ。'likes'・'comments' は CardReactions へ、'friends' は OwnDiaryIcons へ渡す。閲覧画面では渡さない */
  current?: DiaryPageKind;
}): JSX.Element;
```

- 描くもの(この順。DOM・見た目・キーボードの順は同じ):
  1. `<DiaryCard diary={diary} avatarVersion={avatarVersion} />`
  2. `<div className="diary-view__icons">` の中に `CardReactions`(`withTarget={false}`)。本人の日記(`diary.author.handle === me.handle`)なら `actions` に `OwnDiaryIcons`(`visibility={me.visibility}`、削除後は `navigate('/calendar', { replace: true })`)。
- 日記の内容は React のテキストとしてだけ描く(`DiaryCard` の既存の実装)。`dangerouslySetInnerHTML` を使わない。
- 状態を持たない。`diary` の更新は呼び出し側(`useViewedDiary`)が行う。

## 画面ごとの並び

### 閲覧画面 `DiaryView`(見た目の変更なし)

- 日記あり: `DiaryWithIcons`(`current` なし)。今の `DiaryCard` + `.diary-view__icons` と同じ DOM。
- 404 の本人の日付・失敗の表示: 変更なし。

### 「いいね」・コメントのページ `DiarySubpage`

- 上から: 戻るリンク「日記に戻る」→ `<h1>`(042 のまま)→ **`DiaryWithIcons current={kind}`** → 中身(`children`)。
- 読み込み中: 「読み込んでいます」だけ(変更なし)。
- 失敗(404・500・閲覧不可): `ErrorMessage` だけ。日記・見出し・列・中身を出さない(変更なし)。
- 本人の日記・他人の日記のどちらにも適用する(他人の日記は列が2つ)。

### みんなの日記のページ `DayFriendsPage`

- 本人の日記あり: 戻るリンク「日記に戻る」→ `<h1>{日付}のみんなの日記</h1>` → **`DiaryWithIcons current="friends"`** → `FriendsDiaries`。
- 本人の日記なし(404): 変更なし(戻るリンク「この日の画面に戻る」→ `<h1>` →(今日以前なら)「この日の日記を書く」→ `FriendsDiariesLink current` だけの列 → `FriendsDiaries`)。日記の欄・「日記がありません」は出さない(FR-005)。
- 他人の URL・不正な日付: 要求を出さず「見つかりません」だけ(変更なし)。

## 受け入れの対応

| spec | 契約 |
|---|---|
| FR-001・FR-003 | 「いいね」・コメント・みんなの日記のページの並び |
| FR-002・FR-007・FR-010 | `DiaryCard` だけで描く |
| FR-004 | `DiaryWithIcons` は状態を持たず、`useViewedDiary` の更新をそのまま描く |
| FR-005 | `DayFriendsPage` の 404 の並びは変えない |
| FR-006 | 失敗のときは `DiaryWithIcons` を描かない |
| FR-008・FR-009 | API・保存の変更なし(data-model.md) |
