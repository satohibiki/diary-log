# Research: 遅れて届いた古い読み込みの応答で、新しい表示を上書きしない

**Feature**: 047-fix-stale-calendar-load | **Date**: 2026-12-27

新しい依存は加えない。そのため、依存の脆弱性の調査はない。

## §1 規則をどこに定義するか(FR-008)

- **Decision**: `apps/web/src/lib/use-action.ts` に、新しいフック `useLatestAction(read, apply)` を追加する。`useAction` は変えない。
- **Rationale**:
  - 規則(最後に始めた読み込みの応答だけを反映する)を一箇所に置ける(憲章 VII)。カレンダーとコメント一覧は、どちらも「読む → 表示に反映する」の形で、`read`(通信)と `apply`(反映)を分けて渡せば同じフックで扱える。
  - 反映(`setState`)は `read` の後にしか起きないので、フックが番号を確かめてから `apply` を呼べば、画面の側に番号の比較を書かずに済む。
  - `useAction` 自体に規則を入れると、`useAction` を使うすべての操作(ログイン・投稿・削除・保存など、ほぼ 40 箇所)の動作が変わる。送信の操作では「後に始めたものだけ」は正しくない場合があり、FR-009(ほかの画面は直さない)にも反する。
- **Alternatives considered**:
  - **月を比べる(Issue の案)**: 応答の月と表示中の月が違えば捨てる。同じ月を2回要求したとき(US1-4、StrictMode の二重)や、コメント一覧(同じ一覧を何度も読む)を扱えない(spec Clarifications Q1)。却下。
  - **各画面で `useRef` の番号を手書きする**(`DiarySubpage.tsx`・`LikesPanel.tsx`・`unread.tsx` の今の書き方): 規則が画面の数だけ重複する(FR-008 に反する)。却下。
  - **`useAction` にオプション(`{ latestOnly: true }`)を足す**: 1つのフックが2つの意味を持ち、`apply` を分けられないため、結局 `read` の中で番号を比べることになる。却下。
  - **データ取得のライブラリ(TanStack Query など)**: 新しい実行時依存になり、ADR が必要で、2画面の不具合の修正には過大(憲章 VI)。却下。

## §2 古い通信を途中で止めるか(spec Edge Cases「通信の中断」)

- **Decision**: **止めない**。古い読み込みの応答を、表示に反映しないだけにする。
- **Rationale**:
  - spec は「止めても止めなくても、表示に反映しなければよい」としている。反映しない仕組み(通し番号)はどちらにしても必要で、止める処理は追加になる(憲章 VI)。
  - 対象の通信はすべて読むだけの `GET` で、サーバーの状態を変えない。止めても、送った要求は既にサーバーに届いていることが多く、減るのは応答の受信だけ。
  - 止めると `api()` が `AbortError` を投げる(`api-client.ts` はそれを `ApiError` に変えずにそのまま投げる)。これを「捨てた結果」として扱う分岐が、フックと画面のテストに増える。
  - StrictMode の二重の読み込みで、止めた通信が開発用の画面の通信ログに「取り消し」として残り、045 の計測と見え方が変わる。
- **Alternatives considered**: `AbortController` で、`run` のたび・画面を離れるときに前の通信を止める(`RequireAuth.tsx`・`CoverEditorPage.tsx` の書き方)。通信量がわずかに減るが、上の理由で採らない。通信量が問題になったら、`useLatestAction` の中だけで足せる(画面の変更は不要)。

## §3 再現のテストの書き方(spec Clarifications Q5、FR-007)

- **Decision**: 既存の `apps/web/tests/calendar.test.tsx`・`comments-page.test.tsx` と同じ層(Testing Library で画面を描く)で書く。`fetch` を `vi.stubGlobal` で差し替え、URL ごとに **呼ばれた順に Promise を並べ、テストが好きな順で解決する**。
  - 応答の Promise は、`Promise.withResolvers<Response>()`(ES2024。`apps/web/tsconfig.json` の `lib` は `ES2024`)で作る。新しいテストの補助関数(例: `deferredFetch()`)は、2つのテストファイルで使うので `apps/web/tests/helpers.ts` に置く。既存の `mockFetch` は変えない。
  - カレンダーは、既存のテストと同じく `vi.setSystemTime` で今日を決める(spec の例に合わせて 2026年12月にする)。
  - 「前の月」の押下は `userEvent.click`、応答の解決は `act(async () => { resolve(...) })` の中で行い、React の更新を待ってから表示を確かめる。
  - 「反映されない」ことは、`findBy` で待てないので、最後に解決した応答の表示を `findBy` で待った後に、古い内容がないことを `queryBy` で確かめる。「読み込み中は表を出さない」は `queryByRole('table')` が `null` であることで確かめる。
- **再現の確認(FR-007)**: US1-1 と US2-1 のテストを、修正の前のコードで実行して失敗することを確かめ、その出力の要点(失敗したテスト名と理由)を tasks.md の該当タスクに記録する。
- **Rationale**: E2E は対象外(FR-011)で、順序を確実に制御できない。単体の画面のテストなら、応答の届く順序を決定的に作れる。
- **Alternatives considered**: `setTimeout` で応答を遅らせる(時間に依存し、不安定)。却下。MSW の導入(新しい依存)。却下。

## §4 ほかの画面の調査(FR-009)

`apps/web/src` で、表示の内容をサービスから読み込む箇所(`api(` を `useEffect` や読み直しから呼ぶもの)をすべて調べた。候補は 045 `measurements.md` §2「読み込みの二重」の画面を含む。「起こる条件」の「二重」は、開発用の画面の StrictMode で、最初の読み込みが2回行われること(`main.tsx`)。

### 4.1 同じ種類の問題が起こりうる画面(本 Feature では直さない。別の Issue として提案する)

| # | 画面(コード) | 起こる条件 | 起こること | 045 の関連 |
|---|----------------|------------|------------|------------|
| 1 | 日記の一覧 `DiaryList`(`features/social/DiaryList.tsx` の `load`)。使う画面: お気に入り・新しい反応・検索・その日のみんなの日記 | (a) 二重の最初の読み込みの片方が、利用者の「いいね」の後に届く。(b) 「もっと見る」の後に、古い最初の読み込みが届く。(c) その日のみんなの日記で、日付が変わる(`path` が変わる)と、前の日付の応答が後から届く | (a) 「いいね」の状態・件数が古い一覧に戻る。(b) 続きのページが消え、カーソルが戻る。(c) 違う日付の日記の一覧が表示される | `diary-card-reactions:128`、`calendar-friends:118`・`:199`(045 では E2E の待ちで対処) |
| 2 | 検索 `SearchPage`(`features/search/SearchPage.tsx` の `fetchPage`) | 前の検索の読み込み中に、別の条件で検索し直す(一覧は `key` で作り直されるが、`setSummary`・`setPending` は画面全体の状態) | 件数の表示(`summary`)と「検索中」の表示が、前の条件の結果で上書きされる | — |
| 3 | 「いいね」の一覧 `LikesPanel`(`features/reactions/LikesPanel.tsx` の `load`) | 二重の最初の読み込みの片方が、「いいね」の切り替えの後の読み直し(`reload`)より後に届く。`reload` 同士は番号で守られているが、最初の `load` は守られていない | 自分の「いいね」の切り替えが一覧に反映されない(古い一覧に戻る) | `list-likes`、`diary-reactions` |
| 4 | フォロー・フォロワー `ConnectionsPage`(`features/social/ConnectionsPage.tsx` の `load`) | 承認・解除・ブロックなどを続けて行い、操作ごとの読み直し(`reload`)の応答が逆の順で届く。または二重の最初の読み込みが、操作の後の読み直しより後に届く | 操作の前の一覧に戻る(解除した人が残って見える) | — |
| 5 | 利用者のページ `UserPage`(`features/social/UserPage.tsx` の `load`) | 同じ画面のまま `/users/:handle` の `handle` が変わり(戻る・進むなど)、前の人の応答が後から届く | 見出し(読み上げ用)に、表示しているノートと違う人のニックネームが入る | `notebook`(ノート自体は `Notebook.tsx` が番号で守っている) |
| 6 | セキュリティの設定 `SecuritySettings`(`features/auth/SecuritySettings.tsx` の `load`) | 二重の最初の読み込みの片方が、パスキーの追加・削除の後の読み直しより後に届く(本人確認のダイアログを挟むため、起こりにくい) | 追加・削除したパスキーが一覧に反映されない | — |
| 7 | みんなの日記 `FeedPage`(`features/social/FeedPage.tsx` の `load`) | 「もっと見る」の後に、二重の最初の読み込みの片方が届く | 続きのページが消え、カーソルが戻る | — |

### 4.2 既に古い応答を捨てている画面(個別の実装。動作は正しい)

| 画面(コード) | 今の仕組み |
|----------------|------------|
| 日記のページの日記 `useViewedDiary`(`features/diary/DiarySubpage.tsx`) | `latestRef` の通し番号(`load` と `reload` で共有) |
| 「いいね」の一覧の読み直し `LikesPanel` の `reload` | `latestReloadRef` の通し番号(最初の `load` は対象外。4.1 #3) |
| 未読の件数 `UnreadProvider`(`features/reactions/unread.tsx`) | `latestRef` の通し番号 |
| ノート `Notebook`(`features/notebook/Notebook.tsx`) | `generationRef`・`coverEpochRef` の世代の番号 |
| 本人のタグ `useOwnTags`(`lib/own-tags.ts`) | effect の後片付けで `guard.active = false` |
| 表紙の編集 `CoverEditorPage`、ログインの確認 `RequireAuth` | `AbortController` と `cancelled` の印 |

### 4.3 対象外と判断したもの

- 送信の操作(`LikeButton` の切り替え、投稿・削除・保存など): 送信中はボタンを押せない(`pending`)ため、同じ操作が重ならない。読み込みの競合ではない。
- 既読の送信(`use-mark-reactions-read.ts`): 表示を読み込まない。

### 4.4 人間への提案(別の Issue)

- 4.1 の #1〜#7 を、`useLatestAction` を使って直す。優先は、利用者の操作の結果が消える #1・#3・#4(045 の E2E の不安定さの原因の一部でもある)。
- 4.2 の手書きの番号(`useViewedDiary`・`LikesPanel` の `reload`・`UnreadProvider`)を `useLatestAction` に寄せ、規則の重複をなくす(憲章 VII。本 Feature で解消しない理由は plan.md の Constitution Check)。
- この提案は、実装の後の引き継ぎで、Spec Lead から人間に伝える(本 Feature の担当は Issue を作らない)。

## §5 コメント一覧の、投稿と読み込みの重なり(US2-2、FR-006)

- **Decision**: 投稿の成功の時点で、一覧の読み込み(最後に始めたもの)が進んでいたら、それを捨て(`supersede`)、既存の「最初から読み込み直す」経路(`await reload(); await onChanged?.()`)に進む。進んでいなければ、今と同じ。
- **Rationale**:
  - `CommentSection` は、投稿したコメントを `more`(`source === page` のときだけ有効)に足して表示する。投稿の後に、投稿の前に始めた一覧の読み込みが届くと、`page` が置き換わって `more` が消える。この読み込みは「最後に始めた読み込み」なので、§1 の規則だけでは捨てられない。
  - 単に捨てるだけだと、削除の後の読み直しを捨てることになり、削除したコメントが画面に戻る(憲章 IV に反する見え方)。最初から読み込み直せば、削除と投稿の両方の結果が表示される。
  - 「最初から読み込み直す」は、011 / 042 で「続きのページを読めなかったとき」に既に使っている経路で、新しい動作を作らない。
- **既知の制約**: コメントが1ページより多いとき、最初から読み込み直すと、投稿したコメント(投稿順で最後)は「もっと見る」の先に入る。既存の「続きを読めなかったとき」の経路と同じ扱いで、投稿は失われない。US2-2 はコードを読んで起こりうると判断した条件で、実際の報告はない(spec Assumptions)。
- **Alternatives considered**:
  - 投稿の間は一覧の読み込みを待つ(進んでいる読み込みが終わってから続きを読む): 投稿の処理が、描画の時点の `page` ではなく最新の一覧を参照する必要があり、`CommentSection` と `CommentsPanel` の間の受け渡しが大きく変わる。却下(憲章 VI)。
  - 一覧の読み込み中は投稿を押せなくする: US2-2 の Given(読み込み中に投稿する)を変える、操作の変更になる(FR-006「投稿の動作は変えない」)。却下。
