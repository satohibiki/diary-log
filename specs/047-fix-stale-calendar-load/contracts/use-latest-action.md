# Contract: `useLatestAction` と、画面の振る舞い

**Feature**: 047-fix-stale-calendar-load

サーバーの API は変えない(既存の `GET /api/v1/me/diaries?month=`、`GET/POST/DELETE /api/v1/users/:handle/diaries/:date/comments...` のまま)。ここでは、新しいフックの約束と、画面が守る振る舞いを定める。

## 1. `useLatestAction`(`apps/web/src/lib/use-action.ts`)

```ts
export function useLatestAction<A extends unknown[], T>(
  read: (...args: A) => Promise<T>,
  apply: (value: T) => void,
): {
  run: (...args: A) => Promise<void>;
  pending: boolean;
  error: unknown;
  setError: (error: unknown) => void;
  supersede: () => boolean;
};
```

| # | 約束 | 対応 |
|---|------|------|
| L1 | `run` で始めた読み込みのうち、**最後に始めたもの**が成功したときだけ `apply(value)` を呼ぶ。それより前に始めたものは、届いた順序によらず `apply` を呼ばない | FR-001 |
| L2 | 最後に始めた読み込みが失敗したときだけ `error` に入れる。それより前のものの失敗は `error` を変えない | FR-002・FR-003 |
| L3 | `pending` は最後の `run` の開始で `true`、その終わり(反映)で `false`。古い読み込みの終わりでは変えない | FR-002、spec Edge Cases |
| L4 | `run` の始めに `error` を `null` にする(`useAction` と同じ) | 既存の動作の維持 |
| L5 | フックを使う部品が画面から外れた後に終わった読み込みは、`apply` も `error` も変えない | FR-004 |
| L6 | `supersede()`: 最後の読み込みが進行中なら、それを L1・L2 の「最後でない」扱いにし、`pending` を `false` にして `true` を返す。進行中でなければ何もせず `false` | FR-006(§3) |
| L7 | `run` が返す Promise は、`read` が終わると(反映・破棄・失敗のどれでも)解決し、reject しない | 既存の `useAction` と同じ |
| L8 | 捨てた値・エラーをログ・端末に出さない。`read`・`apply` 以外のものを呼ばない | FR-010、憲章 II・III |
| L9 | 通信は止めない(`read` に `AbortSignal` を渡さない) | research.md §2 |
| L10 | `run`・`supersede` の参照は、`read`・`apply` が変わらない限り変わらない(`useEffect` の依存にできる) | 既存の `useAction` と同じ |

## 2. カレンダー(`CalendarPage`)

| # | 振る舞い | 受け入れ条件 |
|---|----------|--------------|
| C1 | 見出しの月と、日付の印(自分の日記・お気に入り・みんなの日記)は、常に同じ月の、最後に始めた読み込みの結果 | US1-1〜US1-4、FR-005 |
| C2 | 最後の読み込みが終わるまで、表(`table`)と凡例を出さない | US1-2 |
| C3 | 古い読み込みの失敗は表示しない。最後の読み込みの失敗は、今と同じ `ErrorMessage` で表示する | US1-5・US1-6 |
| C4 | 月の切り替えは、「前の月」「次の月」・戻る/進む・URL の `month` のどれでも、同じ規則に従う(`month` の変化ごとに `run`) | FR-005 |
| C5 | `month` の検証(形式・未来の月)、要求の URL、見た目は変えない | FR-010、SC-004 |

## 3. コメント一覧(`CommentsPanel`・`CommentSection`)

| # | 振る舞い | 受け入れ条件 |
|---|----------|--------------|
| M1 | 最初の読み込みと、投稿・削除の後の読み直し(`reload`)は、1つの `useLatestAction` を共有する。後に始めたものだけが一覧に反映される | US2-1、FR-006 |
| M2 | 成功なら一覧、失敗ならエラーと「再読み込み」(読み込み中は押せない)。表示は今と同じ | US2-3 |
| M3 | `CommentSection` の props に `supersedeReload?: () => boolean` を足す。`CommentsPanel` は `load.supersede` を渡す | — |
| M4 | 投稿の `POST` が成功したら `supersedeReload?.()` を呼ぶ。`true` なら、最初から読み込み直す(`await reload(); await onChanged?.()`)。`false` なら今と同じ(続きを読み、`more` に足す) | US2-2、research.md §5 |
| M5 | 既読にするのは、表示したコメントの ID だけ(`onShown` の仕組みは変えない)。捨てた応答にだけあるコメントは送らない | US2-4、011 FR-018 |
| M6 | 削除・「もっと見る」・注記・入力の動作は変えない | FR-006 |
