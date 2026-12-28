# Data Model: 2 箇所の「読み込み」

**Feature**: 050-use-latest-action-dedupe

保存するデータ・API の形は変わらない(spec Key Entities)。ここでは、画面のメモリの中で「何を同じ `run` に通すか」と、`run` の引数・`apply` に渡す値を定める。

## 1. 日記のページの日記(`useViewedDiary`)

1 つの `useLatestAction<[Request], Result>` に、最初の読み込みと読み直しを通す(FR-002)。

### `Request`(`run` の引数)

| フィールド | 型 | 内容 |
|------------|----|------|
| `mode` | `'load' \| 'reload'` | `load`: :handle・:date の変化ごとの最初の読み込み(effect から)。`reload`: `CommentsPanel` からの読み直し |
| `handle` | `string` | URL の :handle(今と同じく、そのまま API の URL に入れる) |
| `date` | `string` | URL の :date(同上) |
| `outcome` | `Outcome`(`mode: 'reload'` のときだけ) | その `reload` の呼び出しだけの受け皿。`reload` が作り、`apply` が書き、`reload` が読む |

### `Outcome`

| フィールド | 型 | 内容 |
|------------|----|------|
| `failed` | `{ error: unknown } \| undefined` | 最後の読み込みだった読み直しが失敗したときだけ、`apply` が入れる。`error` は `api()` が投げた値そのもの |

### `Result`(`read` の戻り値 = `apply` の引数)

| 形 | いつ | `apply` の処理 |
|----|------|----------------|
| `{ mode: 'load', diary }` | 最初の読み込みが成功 | `setAvatarVersion(nextAvatarVersion())`、`setDiary(diary)` |
| (`read` が投げる) | 最初の読み込みが失敗 | `apply` は呼ばれない。最後の読み込みなら `useLatestAction` が `error` に入れる → `ErrorMessage` |
| `{ mode: 'reload', ok: true, diary }` | 読み直しが成功 | `setDiary(diary)`(画面を空にしない。`avatarVersion` は変えない = 今と同じ) |
| `{ mode: 'reload', ok: false, error, outcome }` | 読み直しが失敗 | `outcome.failed = { error }`(`setDiary`・`error` は変えない) |

### 状態の移り変わり(画面の表示)

| 状態 | 条件(今と同じ) | 表示 |
|------|------------------|------|
| 読み込み中 | `diary === null && error === null` | 「読み込んでいます」 |
| 失敗 | `error !== null` | `ErrorMessage` だけ |
| 表示 | `diary !== null && error === null` | 戻るリンク・見出し・日記・アイコンの列・中身 |

- `load` の開始: `setDiary(null)`(`read` の最初。research.md §3)、`error` は `run` の始めに `null`(047 contracts L4) → 読み込み中。
- `reload` の開始・終わり: `diary` は消さない。最後の読み直しの成功で `diary` が置き換わる。失敗では表示のまま、`reload` が投げる。

## 2. 未読の件数(`UnreadProvider`)

1 つの `useLatestAction<[], UnreadState>`。

| 項目 | 内容 |
|------|------|
| `run` の引数 | なし(今の `refresh()` と同じ) |
| `read` の戻り値 | 成功: `{ kind: 'count', count }`。失敗: `{ kind: 'failed' }`(`read` は投げない) |
| `apply` | `setState`(最後の確認の結果だけ) |
| 初期の状態 | `{ kind: 'unknown' }`(今と同じ。確認前は何も出さない) |
| 使わないもの | `useLatestAction` の `pending`・`error`(`read` が投げないので `error` は常に `null`) |

確認のきっかけ(初回・`pathname` の変化・`refresh()`)は今と同じ effect と `refresh`(= `run`)で起こす。
