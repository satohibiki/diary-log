# Data Model: 閲覧画面の「お気に入り」「編集」「削除」「共有」をアイコンにして横一列に並べる

## §1 保存するデータ

**変更なし**。サーバー(PostgreSQL)・API・共有の型(`packages/shared`)・端末のストレージ(IndexedDB の書きかけ)・エクスポートの形式に、項目を加えない・変えない(FR-017、憲章 II)。

本機能が読むだけの既存のデータ:

| データ | 出どころ | 使い方 |
|---|---|---|
| 日記(`Diary`) | `GET /users/:handle/diaries/:date`(既存) | `diary.author.handle === me.handle` のときだけ操作の列を出す(FR-013)。`diary.favorite` で星の形を決める |
| お気に入りの状態(`FavoriteState`、真偽1つ) | `PUT /me/diaries/:date/favorite` の応答(010、既存) | 成功の応答を受けてから星の形を変える(FR-011。010 FR-015) |
| 本人の公開設定(`me.visibility`) | `useMe()`(既存) | `public` のときだけ注記を出す(FR-012) |

## §2 画面の状態(保存しない)

| 状態 | 置き場所 | 値 | 変わるとき |
|---|---|---|---|
| お気に入りの送信中 | `DiaryActions` の `useAction` の `pending`(010 のまま) | 真偽 | 押してから応答まで。真の間は星のボタンを `disabled` |
| 送信後のフォーカスの戻し | `DiaryActions` の `pressedRef`(010 のまま) | 真偽 | 押したら真、送信が終わって星へフォーカスを戻したら偽 |
| 削除の送信中 | `DiaryView` の `remove.pending`(001 のまま) | 真偽 | 真の間はごみ箱のボタンを `disabled` |
| 共有のダイアログ | `DiaryView` の `sharing`(006 のまま) | 真偽 | 閉じたら共有のボタンへフォーカスを戻す |
| 名前の吹き出しを Esc で消した | 操作の要素の属性 `data-name-dismissed`(014 のまま) | 有無 | Esc で付き、ホバー・フォーカスが外れると消える |
| ホバー中の操作 | `useDismissibleNames()` の `hoveredRef`(014 のまま) | 要素または null | `mouseover`・`mouseout`(research.md §3.1) |

いずれも画面を離れると消え、サーバー・端末のストレージに書かない(FR-017)。

## §3 お気に入りの星の表示

| `favorite` | 星の形 | `aria-pressed` | 名前 |
|---|---|---|---|
| `false` | 線だけ(`StarIcon`、`filled` なし) | `"false"` | 「お気に入り」 |
| `true` | 塗りつぶし(`StarIcon filled`) | `"true"` | 「お気に入り」 |

名前は状態によって変えない(FR-008、010)。
