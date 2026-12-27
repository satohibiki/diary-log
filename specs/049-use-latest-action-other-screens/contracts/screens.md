# Contract: 7 画面の読み込みの振る舞い

**Feature**: 049-use-latest-action-other-screens

サーバーの API・URL・`packages/shared` は変えない。`useLatestAction` の約束は 047 の [contracts/use-latest-action.md](../../047-fix-stale-calendar-load/contracts/use-latest-action.md)(L1〜L10)のまま変えない。ここでは、各画面が守る振る舞いと、`DiaryList` に足す props を定める。

## §0 共通

| # | 約束 | 対応 |
|---|------|------|
| S1 | 画面の読み込みは、画面ごとに 1 つの `useLatestAction` で始める(data-model.md の表)。画面ごとに通し番号を書かない | FR-001・FR-010・SC-004 |
| S2 | `read` は状態を変えない。状態を変えるのは `apply` だけ | FR-001、research.md §5 |
| S3 | 対象の値(`path`・`fetchPage`・`notFound`・`handle`・`fetchLikes`)は、`run` を呼ぶ `useEffect` の依存に明示する | FR-002・FR-006 |
| S4 | 応答が要求の順に届くときの表示(文言・エラー・読み込み中・件数のない応答の失敗・404 の文)は変えない | FR-012 |
| S5 | 捨てた応答の内容を、ログ・Web Storage・IndexedDB・エラーの文に出さない | FR-014 |

## §1 日記の一覧(`DiaryList`、US1)

### props の追加

```ts
type Common = {
  // 既存: empty, notFound?, likes?, openLink?
  /** 049: 一覧に反映したページを知らせる(最後に始めた読み込みのページだけ)。cursor は、そのページを読んだときの続きの位置(最初のページは null) */
  onPageLoaded?: (page: ListedDiaryPage, cursor: string | null) => void;
  /** 049: 一覧の読み込み中の状態(load.pending)が変わったら知らせる */
  onPendingChange?: (pending: boolean) => void;
};
```

`FavoritesPage`・`NewReactionsPage`・`FriendsDiaries` は渡さない(変えない)。

### 振る舞い

| # | 振る舞い | 受け入れ条件 |
|---|----------|--------------|
| D1 | 最初の読み込み・「もっと見る」・`path`/`fetchPage`/`notFound` の変化による読み込みは、同じ `run`。後に始めたものだけを反映する | US1-1〜US1-3、FR-002 |
| D2 | 「いいね」の結果(`onLikeChange`)は、それより前に始めた読み込みの応答で置き換わらない | US1-1 |
| D3 | 続きのページと `cursor` は、それより前に始めた最初の読み込みの応答で消えない・戻らない | US1-2 |
| D4 | 古い読み込みの失敗・404 は、エラーも `notFound` の文も出さない | US1-4 |
| D5 | `onPageLoaded` は `apply` の最後で呼ぶ。件数のない応答・失敗・404・捨てた応答では呼ばない | FR-005 |
| D6 | `onPendingChange` は `load.pending` の値を知らせる(effect)。画面から外れた後は呼ばない | FR-005、US4-2 |

## §2 「いいね」の一覧(`LikesPanel`、US2)

| # | 振る舞い | 受け入れ条件 |
|---|----------|--------------|
| K1 | 最初の読み込み・「再読み込み」・読み直しは、1 つの `useLatestAction`(`reload = load.run`)。`latestReloadRef` は削除する | US2-1・US2-3、FR-003・FR-010、research.md §1 |
| K2 | 古い読み込みの失敗は、エラーと「再読み込み」を出さない。最後の読み込みの失敗は、今と同じエラーと「再読み込み」 | US2-2・US2-4 |
| K3 | 既読にするのは、表示した一覧の「いいね」の ID だけ(`likes` の effect のまま)。捨てた応答にだけある ID は送らない | US2-4 |
| K4 | 「再読み込み」のボタンは、`load.pending` の間は押せない(読み直しの間を含む) | research.md §1 の動作の差 |

## §3 フォロー・フォロワー(`ConnectionsPage`、US3)

| # | 振る舞い | 受け入れ条件 |
|---|----------|--------------|
| F1 | 最初の読み込みと、各操作の後の `await reload()` は同じ `run`。後に始めたものだけを反映する | US3-1・US3-2、FR-004 |
| F2 | 古い読み込みの失敗は表示しない。最後の読み込みの失敗は、今と同じ `ErrorMessage` | US3-3 |
| F3 | 操作の流れ(確認・`notice`・ボタンの `pending`)は変えない。`reload()` は捨てられても解決する(047 L7) | US3-4 |

## §4 検索(`SearchPage`、US4)

| # | 振る舞い | 受け入れ条件 |
|---|----------|--------------|
| Q1 | `fetchPage` は `POST /search` を返し、失敗を `SEARCH_RATE_LIMITED`・`SEARCH_FAILED` に変えて投げるだけ。`setSummary`・`setPending` を呼ばない | FR-005 |
| Q2 | 件数は `onPageLoaded` で更新する。足し方は今と同じ | US4-1・US4-4 |
| Q3 | 「検索中」(「検索」のボタンの `disabled`・`aria-busy`)は `onPendingChange={setPending}` で更新する | US4-2 |
| Q4 | 前の条件の応答(成功・失敗・回数制限)は、件数・「検索中」・失敗の文・一覧を変えない | US4-1〜US4-3 |
| Q5 | 条件の検証と文、URL・端末に残さないこと(022 FR-019)は変えない | FR-012・FR-014 |
| Q6 | 件数のない応答のときは、件数の文を出さず、失敗の文だけを出す | research.md §2 の動作の差 |

## §5 利用者のページ(`UserPage`、US5)

| # | 振る舞い | 受け入れ条件 |
|---|----------|--------------|
| U1 | `run(handle)` を `handle` の変化ごとに呼ぶ。見出し(`h1.visually-hidden`)とノートは、最後に始めた `handle` の結果 | US5-1、FR-006 |
| U2 | 古い `handle` の失敗は表示しない | US5-2 |
| U3 | 移った後、応答が届くまでの表示は今のまま | US5-3、spec Clarifications Q5 |

## §6 みんなの日記(`FeedPage`、US6)

| # | 振る舞い | 受け入れ条件 |
|---|----------|--------------|
| N1 | 最初の読み込みと「もっと見る」は同じ `run`。続きの表紙と `cursor` は、それより前に始めた読み込みの応答で消えない・戻らない | US6-1、FR-007 |
| N2 | 古い読み込みの失敗は表示しない | US6-2 |

## §7 セキュリティの設定(`SecuritySettings`、US7)

| # | 振る舞い | 受け入れ条件 |
|---|----------|--------------|
| P1 | 最初の読み込みと、追加・削除の後の `await reload()` は同じ `run`。後に始めたものだけを反映する | US7-1・US7-2、FR-008 |
| P2 | 古い読み込みの失敗は表示しない | US7-3 |
| P3 | 本人確認・追加・削除・案内の文は変えない | US7-4 |
