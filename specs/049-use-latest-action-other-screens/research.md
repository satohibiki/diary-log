# Research: ほかの画面でも、遅れて届いた古い読み込みの応答で表示を上書きしない

**Feature**: 049-use-latest-action-other-screens | **Date**: 2026-12-27

Technical Context に `NEEDS CLARIFICATION` はない。新しい依存は加えない(脆弱性の確認の対象なし)。以下は、spec の申し送り(US2・US4)と、テスト・E2E の扱いの判断。

## §1 「いいね」の一覧の読み直し(`reload`)をどう扱うか(US2、FR-003・FR-010、spec Clarifications Q3)

今のコード(`LikesPanel.tsx`): 最初の読み込みと「再読み込み」は `useAction` の `load`。「いいね」の切り替えの後の読み直しは、別の `reload` で、手書きの通し番号 `latestReloadRef` で読み直し同士だけを守っている。

- **Decision**: 最初の読み込み・「再読み込み」・読み直しを **1 つの `useLatestAction` にまとめ、`latestReloadRef` を取り除く**(`reload = load.run`)。
- **Rationale**:
  - FR-001 と spec Key Entities で、最初の読み込み・操作の後の読み直し・「再読み込み」は、どれも「その画面の読み込み」で、最後に始めたものだけを反映する。最初の読み込み(と「再読み込み」)と読み直しの間の順序を判定するには、両方が **同じ通し番号** を使う必要がある(047 research の §5 前後、コメント一覧で `load` と `reloadComments` をまとめたのと同じ理由)。
  - `reload` を残したまま満たす方法は、規則を 2 箇所に持つことになる(下の Alternatives)。FR-010・憲章 VII に反する。
  - まとめると、`reload` の手書きの番号(047 research §4.2 の重複の 1 つ)がなくなり、重複が減る。動作は、読み直し同士の今の守り方(後の読み直しだけを反映する、古い読み直しの失敗は表示しない)をそのまま満たす。既存のテスト(`likes-page.test.tsx` の `keeps the latest state, count and people when the older reload arrives last`・`does not switch to the error view when the older reload fails last`)で確かめられる。
- **spec との関係**: spec の Out of Scope は「`LikesPanel` の `reload` を `useLatestAction` に置き換えること」を別の Issue としている。一方、Clarifications Q3 は「置き換えないと FR-003 を満たせない、または規則が重複すると判断した場合は、理由を記録して Spec Lead に報告する」としている。本 Feature はこれに当たるので、この節を理由の記録とし、引き継ぎで報告する。別の Issue の対象は、残りの 2 箇所(`useViewedDiary`・`UnreadProvider`)になる。
- **動作の差**: 「再読み込み」のボタン(失敗の表示のときだけ出る)は、読み直しの間も押せなくなる(`load.pending`)。応答が要求の順に届くときの表示は変わらない(FR-012)。047 のコメント一覧と同じ(047 contracts M2)。
- **Alternatives considered**:
  - **A: 最初の読み込みだけを `useLatestAction` にし、`reload` の始めで `load.supersede()` を呼ぶ**: US2-1〜US2-3 は満たせる。しかし「読み直しの後に『再読み込み』を始めた」場合、後に始めた「再読み込み」が、先に始めた読み直しの遅れた応答に上書きされる(FR-001 に反する)。これを防ぐには、`load.run` の側でも `latestReloadRef` を進める必要があり、規則を 2 箇所で持ち合うことになる(FR-010・憲章 VII に反する)。却下。
  - **B: `reload` の中で、最初の読み込みの応答を待ってから読む**: 読み直しが遅れ、`await` の連鎖で新しい手書きの順序を作ることになる。却下(憲章 VI・VII)。

## §2 検索の件数と「検索中」(US4、FR-005)

今のコード(`SearchPage.tsx`): `DiaryList` は `key={query.id}` で条件ごとに作り直される。しかし、`fetchPage` が通信の途中で `setPending(true)`、成功で `setSummary(...)`、`finally` で `setPending(false)` を、画面全体の状態に直接書く。`fetchPage` は `DiaryList` の読み込み(`read`)の中で呼ばれるので、`DiaryList` の規則で応答を捨てても、`fetchPage` の中の書き込みは止められない。

- **Decision**: `fetchPage` を **通信と失敗の文の変換だけ** にし、件数と「検索中」は `DiaryList` から受け取る。
  - `DiaryList` に props `onPageLoaded?: (page: ListedDiaryPage, cursor: string | null) => void` を足し、`apply` の最後で呼ぶ(反映するページのときだけ)。`SearchPage` は今の足し方で `setSummary` する。
  - `DiaryList` に props `onPendingChange?: (pending: boolean) => void` を足し、`load.pending` の変化を effect で知らせる。`SearchPage` は `setPending` を渡す。
- **Rationale**:
  - 件数と「検索中」が、一覧と同じ 1 つの `useLatestAction` に従う。前の条件の一覧は画面から外れているので、その応答は `apply` に来ず(047 contracts L5)、`load.pending` の知らせも来ない。今の一覧の中でも、古い読み込みの終わりで `pending` は変わらない(047 contracts L3)。新しい通し番号を書かずに FR-005 を満たす(FR-010)。
  - 「検索中」は、今も最初のページと「もっと見る」の両方で `true` になる。`DiaryList` の `load.pending` も同じ範囲なので、表示は変わらない。
- **動作の差**: 件数のない応答(020 FR-012 で失敗にする)のとき、今は「N 件見つかりました」と「一覧を読み込めませんでした」が両方出る(`setSummary` が `DiaryList` の検証より先に走るため)。修正の後は、`DiaryList` が受け入れたページだけを数えるので、失敗の文だけになる。失敗として扱う応答の件数を示さないことは、憲章 VIII・020 FR-012 に沿うと判断した。既存のテストにこの場合を確かめるものはない。
- **Alternatives considered**:
  - **`fetchPage` の中で、`query.id` と最新の条件の番号を比べて書き込む**: 画面に新しい通し番号を書くことになる(FR-010・SC-004 に反する)。却下。
  - **`SearchPage` が自分の `useLatestAction` で検索を持ち、`DiaryList` には結果を渡す**: `DiaryList` の読み込み・「もっと見る」・件数の検証・404 の扱いを、検索のために 2 つに分けることになり、変更が大きい。却下(憲章 VI)。
  - **件数を、`DiaryList` の検証より前に知らせる**(今の表示を完全に保つ): `read` の中から知らせることになり、捨てる応答でも件数が変わる(FR-005 に反する)。却下。

## §3 再現のテストの書き方(FR-011、spec Clarifications Q7)

- **Decision**: 047 と同じ層・同じ道具で書く。`apps/web/tests/helpers.ts` の `deferredFetch()`(047)で応答を保留し、テストが好きな順で解決する。「反映されない」ことは、最後に解決した応答の表示を `findBy` で待った後に、古い内容がないことを `queryBy` で確かめる(047 research §3)。テスト名に spec のシナリオ番号(`US1-1` など)と `(049)` を含める。
- **最初の読み込みを 2 回起こす**(US1-1・US1-2・US6-1・US7-1): 047 の `comments-page.test.tsx` と同じく `<StrictMode>` で描く(effect が 2 回走り、同じ要求が 2 回出る)。`useLatestAction` は StrictMode の作り直しで最初の読み込みを捨てる(047 plan)が、今の `useAction` は捨てないので、修正の前に失敗する。
- **画面ごとの作り方**:
  - US1-3: `FriendsDiaries` を描き、`rerender` で `date` を変える(`DayFriendsPage` の中でも `DiaryList` は作り直されず、`path` が変わる)。
  - US3-1: 1 つの一覧の中のボタンは、操作と読み直しが終わるまで押せない(`UserList` の `act.pending`)。そのため、続けての操作は **別の一覧** で行う。「フォロー中」の X さんの「解除」と、「申請中」の Y さんの「取り消し」(どちらも `DELETE /users/:handle/follow`)で書く。spec の US3-1 の「X さんの解除・Y さんの解除」を、画面で実際に続けて行える 2 つの解除で表したもので、要求は変えない。
  - US4-1・US4-2: 「検索」のボタンは検索中は押せず、入力欄での Enter による送信も既定のボタンが押せないと起きない。そのため、条件 A の結果を表示し、「もっと見る」(A の続きの読み込み)を保留したまま、結果の日記のタグのボタン(既存のテスト `exposes the tag buttons of the results as buttons that search again` と同じ操作)で条件 B の検索を始める。US4-1 は B → A の続きの順、US4-2 は A の続き → B の順に解決する。
  - US5-1: `renderRoutes` で `/users/:handle` を開き、`router.navigate` で別の `handle` に移る(同じ `UserPage` のまま `handle` が変わる)。`Notebook` の読み込みは、見出しの確かめに必要な範囲で解決する。
- **再現の確認(FR-011・SC-001)**: 10 件の再現のテストを、それぞれの画面の修正の前に実行して失敗を確かめ、失敗したテスト名と理由の要点を tasks.md の該当タスクの下に記録する。修正の後の成功も記録する。
- **Alternatives considered**: `setTimeout` で遅らせる(不安定)、MSW の導入(新しい依存)。047 と同じ理由で却下。

## §4 E2E の待ち(045)を外すか(FR-013、spec Clarifications Q6)

- **Decision**: **外さない**。`e2e/` は変えない。
- **Rationale**:
  - FR-013 で待ち方の修正は必須ではない。待ちは「読み込みが終わってから操作する」もので、修正の後も正しく、害がない。
  - 外したことの確認には、E2E を実際の環境(開発サーバー・PostgreSQL・メールサーバー・秘密の環境変数)で繰り返し実行する必要がある。047 の T012 では、その環境を用意できず E2E を実行できなかった。確かめられない変更を加えない。
  - 待ちのいくつか(`diary-reactions.spec.ts:28`・`:216`、`list-likes.spec.ts:115`、`diary-content-on-pages.spec.ts:65`)は、047 で直したコメント一覧のためのもので、本 Feature の範囲と重なる部分がある。外すなら、E2E を実行できる環境で、どの待ちが不要になったかをまとめて確かめるのがよい。
- **人間への提案**: 本 Feature のマージの後、E2E を実行できる環境で、045 の待ち(`diary-card-reactions.spec.ts:143`・`calendar-friends.spec.ts:74`・`list-likes.spec.ts:115`・`diary-reactions.spec.ts:28`・`:216`・`diary-content-on-pages.spec.ts:65`)を外して安定するかを確かめる Issue を検討する(引き継ぎで Spec Lead に伝える)。

## §5 `read` と `apply` の分け方(FR-001、FR-014)

- **Decision**: どの画面も、`read` は通信と応答の検証(件数のない応答の失敗、404 の判定、失敗の文の変換)だけを行い、`setState` を呼ばない。表示の状態の変更(連結・置き換え・`hidden`・`avatarVersion` の採番・件数の通知)はすべて `apply` で行う。
- **Rationale**: `useLatestAction` が捨てるのは `apply` と `error` だけで、`read` の中の書き込みは止められない(検索の不具合の原因そのもの。§2)。`read` に書き込みを残さないことで、捨てた応答が状態を一切変えないことを、画面ごとの注意ではなく形で保証する。
- `nextAvatarVersion()` は、今は通信の後・反映の前に呼んでいる。`apply` に移しても、反映するページごとに 1 つ採る動作(021)は変わらない。捨てるページは番号を採らなくなるが、番号は画像の URL の区別にだけ使うので、表示は変わらない。
