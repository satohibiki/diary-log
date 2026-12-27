# Data Model: 遅れて届いた古い読み込みの応答で、新しい表示を上書きしない

**Feature**: 047-fix-stale-calendar-load | **Date**: 2026-12-27

保存するデータ・サーバーとの間の形式は変わらない(FR-010)。ここでは、画面のメモリーの中だけにある「読み込み」の状態を定義する。

## 読み込み(`useLatestAction` が画面ごとに1つ持つ)

| 項目 | 型 | 置き場所 | 説明 |
|------|----|----------|------|
| `latest` | 整数(0 から増えるだけ) | `useRef` | 最後に始めた(または捨てた)読み込みの通し番号。`run`・`supersede`・画面を離れたときに 1 増える |
| `pending` | 真偽 | `useState` | 最後に始めた読み込みが進行中か |
| `error` | unknown | `useState` | 最後に始めた読み込みの失敗。`run` の始めに `null` |

- 端末(`localStorage`・IndexedDB など)には書かない。捨てた応答の値・エラーは、どこにも保存しない(FR-010)。
- 画面ごと(フックを呼ぶ部品ごと)に独立する。コメント一覧では、最初の読み込みと読み直しが **同じ** 番号を共有する。

## 1回の読み込みの状態遷移

```text
            run(...args)
               │  latest += 1 、自分の番号 = latest
               │  pending = true 、error = null
               ▼
          [進行中] ──── read が終わる ────┐
               │                          │
   ほかの run / supersede /               ▼
   画面を離れる(latest += 1)   自分の番号 === latest ?
               │                   ├─ はい: 成功 → apply(value)、失敗 → error = e 、pending = false   [反映]
               ▼                   └─ いいえ: 値もエラーも捨てる。pending・error・表示は変えない  [破棄]
          [追い越された]
            (read が終わっても [破棄])
```

- `supersede()` は、最後の読み込みが [進行中] のときだけ、それを [追い越された] にし、`pending = false` にして `true` を返す。そうでなければ `false`。
- 画面を離れた後は、`latest` が進んでいるので、どの応答も [破棄] になる(FR-004)。

## 画面の状態との対応(既存の状態。形は変えない)

| 画面 | `apply` で書き換える状態 | 読み込み中の表示 |
|------|--------------------------|------------------|
| カレンダー | `dates`・`favoriteDates`・`followingDates`(1つの応答からまとめて) | `read` の始めに `dates = null`(表を出さない)。古い応答では `dates` を戻さない |
| コメント一覧 | 成功: `comments = page`・`failed = false`。失敗: `comments = null`・`failed = true` | `comments === null` で「読み込んでいます」。失敗の表示中は `pending` の間「再読み込み」を押せない |

`CommentSection` の `more`(`source === page` のときだけ有効)は変えない。古い応答で `page` が置き換わらなくなるので、投稿・「もっと見る」の結果が残る。
