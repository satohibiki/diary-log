# Implementation Plan: ほかの画面でも、遅れて届いた古い読み込みの応答で表示を上書きしない

**Branch**: `049-use-latest-action-other-screens` | **Date**: 2026-12-27 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/049-use-latest-action-other-screens/spec.md`

## Summary

047 で `apps/web/src/lib/use-action.ts` に定義した **`useLatestAction`**(「最後に始めた読み込みの応答だけを反映する」規則の一箇所の定義)を、7 つの画面の読み込みに当てはめる(FR-001・FR-010)。`useLatestAction` 自体は変えない。

- **画面ごとに、読み込みを 1 つの `useLatestAction` にまとめる**。最初の読み込み・「もっと見る」・操作の後の読み直し・「再読み込み」・対象(日付・利用者)が変わったときの読み込みは、同じ 1 つの `run` を通す。どれが後に始まったかだけで、反映する応答が決まる(047 のコメント一覧と同じ形。contracts/screens.md §0)。
- **`read` と `apply` を分ける**。`read` は通信と応答の検証だけを行い、状態(`setState`)を変えない。表示の状態を変えるのは `apply` だけにする。こうすると、捨てた応答は状態を一切変えない(047 contracts L1・L2)。
- **検索(US4)**: `SearchPage` の `fetchPage` から `setSummary`・`setPending` を取り除き、通信と失敗の文の変換だけにする。件数は `DiaryList` の `apply` から呼ぶ新しい props `onPageLoaded` で、「検索中」は `DiaryList` の `load.pending` を新しい props `onPendingChange` で受け取る。どちらも `DiaryList` の `useLatestAction` を通るので、前の条件の応答(画面から外れた一覧の応答)は件数にも「検索中」にも届かない(research.md §2)。
- **「いいね」の一覧(US2)**: 最初の読み込み・「再読み込み」と、「いいね」の切り替えの後の読み直し(`reload`)を、**1 つの `useLatestAction` にまとめ、`reload` の手書きの番号(`latestReloadRef`)を取り除く**。spec の Out of Scope は `reload` の置き換えを別の Issue としているが、置き換えずに FR-001・FR-003 と FR-010 を同時に満たす方法がないため(research.md §1。spec Clarifications Q3 の「置き換えが避けられない場合は理由を記録して報告」に当たる)。
- **フォロー・フォロワー(US3)**、**セキュリティの設定(US7)**: 最初の読み込みと操作の後の読み直し(`reload`)は、もともと同じ `load.run` なので、`useAction` を `useLatestAction` に替えるだけで足りる。
- **日記の一覧(US1)**、**みんなの日記(US6)**: 最初の読み込みと「もっと見る」を 1 つの `useLatestAction` にし、続きのページの連結は `apply` で行う。日記の一覧では、`path`・`fetchPage` が変わったら(その日のみんなの日記の日付の切り替え)同じ `run` で読み直す。
- **利用者のページ(US5)**: `handle` を `run` の引数にし、`handle` の変化ごとに `run(handle)` を呼ぶ。
- **通信は途中で止めない**(047 research §2 と同じ)。サーバー・`packages/shared`・`e2e/` は変えない。新しい依存は加えない。**E2E の待ち(045)は外さない**(research.md §4)。

## Technical Context

**Language/Version**: TypeScript 6.0 / Node.js 26(`.nvmrc`)

**Primary Dependencies**: React 19(既存)、react-router(既存)。追加なし

**Storage**: N/A(保存するデータは変わらない。端末にも保存しない)

**Testing**: Vitest + Testing Library(`apps/web/tests/`)。応答の届く順序は、047 で `apps/web/tests/helpers.ts` に足した `deferredFetch()` で制御する。最初の読み込みを 2 回起こすときは、047 の `comments-page.test.tsx` と同じく `<StrictMode>` で描く(research.md §3)。E2E(Playwright)は変更しない

**Target Platform**: 主要なモダンブラウザ(既存のとおり)

**Project Type**: Web アプリ(`apps/web`・`apps/server`・`packages/shared` のモノレポ)。この Feature の変更は `apps/web` だけ

**Performance Goals**: 変えない(通信の数・内容を変えない)

**Constraints**: `e2e/` を変えない(FR-013。待ち方の修正もしない)。サーバー・API・URL・見た目を変えない(FR-014)。既存のテストを削除・無効化・緩和しない(FR-012、憲章 V)。`useLatestAction`・`useAction` の動作を変えない

**Scale/Scope**: 画面のコード 8 ファイル(`DiaryList.tsx`・`SearchPage.tsx`・`LikesPanel.tsx`・`ConnectionsPage.tsx`・`UserPage.tsx`・`FeedPage.tsx`・`SecuritySettings.tsx`。`DiaryList` を使う `FavoritesPage`・`NewReactionsPage`・`FriendsDiaries` は変えない)。テスト 4 ファイル(`social.test.tsx`・`likes-page.test.tsx`・`search-page.test.tsx`・`security-settings.test.tsx`)

## 扱うデータ・想定される脅威・対策(憲章 I)

### 扱うデータ

| データ | 出どころ(既存の API) | 本 Feature での扱い |
|--------|------------------------|---------------------|
| 日記の一覧(書き手・日付・「いいね」の状態と件数・コメントの件数) | `GET` の一覧(`/me/favorites` など、`/feed?date=`)、`POST /search` | 応答を表示に反映するかどうかだけを変える。内容・取得先・権限・検証(件数のない応答を失敗にする)は変えない |
| 「いいね」した人の一覧 | `GET /users/:handle/diaries/:date/likes` | 同上。既読にするのは表示した一覧の ID だけ(今と同じ) |
| フォロー・フォロワー・ブロックの一覧 | `GET /me/following`・`/me/followers`・`/me/blocks` | 同上 |
| 検索の条件・結果・件数 | `POST /search`(条件は本文) | 同上。条件と結果は画面のメモリだけに持つ(022 FR-019)。件数は表示中の一覧の応答だけから数える |
| 利用者の概要(ハンドル・ニックネームなど) | `GET /users/:handle` | 同上。`handle` は URL から(検証・エンコードは今のまま) |
| ノートの表紙の一覧 | `GET /feed/notebooks` | 同上 |
| パスキーの一覧(名前・登録日・最終利用日) | `GET /me/passkeys` | 同上 |
| 読み込みの通し番号 | `useLatestAction` の中の `useRef`(画面のメモリだけ) | 047 のまま。新しく持つデータはない |

新しいデータ・個人情報は扱わない。保存するデータ、送受信する内容、URL、外部からの入力は増えない(FR-014)。

### 想定される脅威と対策

| 脅威 | 対策 |
|------|------|
| **T1: 表示している対象と違う内容が表示される**(違う日付の日記の一覧、URL と違う人の見出しとノート、前の条件の件数) | 各画面の読み込みを 1 つの `useLatestAction` にまとめ、最後に始めた読み込みの応答だけを反映する(FR-001)。対象(`path`・`handle`・検索の条件)の変化も同じ `run` を通す(contracts/screens.md)。本 Feature の目的そのもの |
| **T2: 利用者の操作の結果が画面から消える**(「いいね」、続きのページ、フォローの解除・ブロック、パスキーの削除)。削除したパスキーが残って見えると、削除できていないと誤解させる(憲章 I・IV) | 操作の後の読み直しは、それより前に始めた読み込みに必ず勝つ(同じ `run` の後の呼び出しになる)。「いいね」の結果と続きのページは `apply` の中で前の一覧に足す・置き換えるので、捨てた応答では変わらない |
| **T3: 捨てた応答の内容が、ログ・エラーメッセージ・端末に残る**(憲章 II・III) | `read` は状態を変えず、捨てた値・エラーは `useLatestAction` が参照せずに破棄する(047 contracts L8)。`console`・Web Storage・IndexedDB に書かない。検索では、捨てた応答の件数・失敗の文を画面全体の状態に入れない(FR-005・FR-014) |
| **T4: エラーの握りつぶし**(憲章 VIII) | 捨てるのは「最後でない読み込み」の結果だけ。最後の読み込みの失敗は今と同じ表示(`ErrorMessage`、「再読み込み」、検索の失敗・回数制限の文、`notFound` の文)で示す |
| **T5: 古い読み込みの終わりで、読み込み中の表示が終わる**(検索中なのに「検索」を押せる。US4-2) | 「検索中」を `DiaryList` の `load.pending`(047 contracts L3: 古い読み込みの終わりでは変わらない)から受け取る。`fetchPage` の `finally` の `setPending(false)` を取り除く |

権限の確認・通信先・CSP・無害化・パスキーの本人確認は変えない。

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| 原則 | 判定 | 根拠 |
|------|------|------|
| I. セキュリティ最優先 | ✅ | 上の「扱うデータ・想定される脅威・対策」。通信先・権限・URL の検証・本人確認を変えない。依存を追加しない |
| II. サーバー保存とデータの最小化 | ✅ | 端末に何も保存しない。新しいデータを持たない |
| III. プライバシー保護 | ✅ | 表示の範囲は変わらない。URL・条件と違う内容が表示される不整合をなくす。捨てた応答をログ・エラーに出さない(T3) |
| IV. データの保全 | ✅ | 操作の結果を古い応答で画面から消さない(T2) |
| V. TDD | ✅ | tasks.md で、10 件の再現のテスト(SC-001)を各画面の修正の前に置き、修正の前の失敗と修正の後の成功を記録する(FR-011)。既存のテストは変えない |
| VI. シンプルさ | ✅ | `useLatestAction` に手を加えない。新しい仕組みは、`DiaryList` の 2 つの props(`onPageLoaded`・`onPendingChange`)だけで、検索の件数と「検索中」を一覧の規則に乗せるために必要な最小のもの(research.md §2)。通信を止めない |
| VII. DRY | ✅(記録あり) | 規則は `useLatestAction` の一箇所だけ(FR-010)。7 画面のどれにも新しい通し番号を書かない(SC-004)。「いいね」の一覧の `reload` の手書きの番号は、本 Feature で取り除き、規則の重複を 1 つ減らす(research.md §1。spec Out of Scope からの逸脱で、理由を記録し報告する)。残る手書きの番号 2 箇所(`useViewedDiary`・`UnreadProvider`)は別の Issue のまま |
| VIII. 明示的なエラー処理 | ✅ | 最後の読み込みの失敗は必ず示す(T4)。古い読み込みの失敗は、表示中の対象の結果ではないため捨てる(047 Clarifications Q4) |
| Web プラットフォーム要件 | ✅ | 見た目・操作を変えない |
| 品質ゲート | ✅ | 各タスクのコミットの前に `npm run verify`(pre-push でも実行)。並列の実行で時間切れになる環境では `--maxWorkers=4`(quickstart.md §2) |
| ADR | 不要 | 技術スタック・依存・保存形式・セキュリティの設計判断・憲章からの逸脱のいずれもない |

**Phase 1 の後の再確認**: 設計(data-model.md・contracts/screens.md)の後も違反なし。Complexity Tracking は空。

## Project Structure

### Documentation (this feature)

```text
specs/049-use-latest-action-other-screens/
├── spec.md
├── plan.md              # この文書
├── research.md          # 「いいね」の一覧・検索の設計判断、テストの書き方、E2E の待ち
├── data-model.md        # 画面ごとの「読み込み」(何を同じ run に通すか)
├── quickstart.md        # 確認の手順
├── contracts/
│   └── screens.md       # 7 画面の振る舞いと、DiaryList の props の約束
├── checklists/requirements.md
└── tasks.md             # /speckit-tasks の出力
```

### Source Code (repository root)

```text
apps/web/
├── src/
│   ├── lib/use-action.ts                       # 変えない(047 の useLatestAction を使う)
│   └── features/
│       ├── social/
│       │   ├── DiaryList.tsx                   # 変更(US1): load を useLatestAction に。props に onPageLoaded・onPendingChange を追加
│       │   ├── ConnectionsPage.tsx             # 変更(US3): load を useLatestAction に
│       │   ├── UserPage.tsx                    # 変更(US5): load を useLatestAction に(handle を引数に)
│       │   └── FeedPage.tsx                    # 変更(US6): load を useLatestAction に
│       ├── reactions/LikesPanel.tsx            # 変更(US2): load と reload を 1 つの useLatestAction に(latestReloadRef を削除)
│       ├── search/SearchPage.tsx               # 変更(US4): fetchPage から setSummary・setPending を除く
│       └── auth/SecuritySettings.tsx           # 変更(US7): load を useLatestAction に
└── tests/
    ├── social.test.tsx                         # 追加: US1・US3・US5・US6 の順序を制御したテスト
    ├── likes-page.test.tsx                     # 追加: US2
    ├── search-page.test.tsx                    # 追加: US4
    └── security-settings.test.tsx              # 追加: US7
```

変えないもの: `apps/server/`、`packages/shared/`、`e2e/`、`playwright.config.ts`、`apps/web/src/main.tsx`(StrictMode はそのまま)、`use-action.ts`、`FavoritesPage.tsx`・`NewReactionsPage.tsx`・`FriendsDiaries.tsx`・`DiaryListItem.tsx`、`apps/web/tests/helpers.ts`(`deferredFetch` は 047 のまま使う)。

**Structure Decision**: 既存の構成のまま。テストは、その画面の既存のテストファイルに足す(`DiaryList`・`ConnectionsPage`・`UserPage`・`FeedPage` は今 `social.test.tsx` で試験している)。

## 修正の方針

共通の形(contracts/screens.md §0):

```ts
const load = useLatestAction(read, apply); // read: 通信と検証だけ。apply: 状態の変更だけ
const { run } = load;
useEffect(() => { void run(/* 対象 */); }, [run, /* 対象の値 */]);
```

`useLatestAction` の `run`・`supersede` は `read`・`apply` が変わっても同じ参照なので(047 contracts L10)、**対象の値(`path`・`fetchPage`・`handle`・`fetchLikes` など)を `useEffect` の依存に明示する**(今は `useCallback` の依存で `run` が作り直されることで読み直している)。

### US1: 日記の一覧(`DiaryList.tsx`)

- `read(next)`: 一覧を読む(`fetchPage` または `path`。URL の組み立ては今のまま)。件数のない応答は `UserFacingError(LOAD_FAILED)` を投げる(今のまま)。`notFound` があり 404 のときは `{ hidden: true }` を返す。それ以外は `{ next, page }` を返す。
- `apply`: `hidden` なら `setHidden(true)`。それ以外は `nextAvatarVersion()` を採り(今と同じく 1 ページに 1 つ)、`setItems((prev) => (next && prev ? [...prev, ...loaded] : loaded))`・`setCursor(page.nextCursor)`、最後に `onPageLoaded?.(page, next)`。
- `useEffect(() => { void run(null); }, [run, path, fetchPage, notFound])`。日付の切り替え(`FriendsDiaries` の `path` の変化)は、この effect で同じ `run` を通る(US1-3)。
- `onPendingChange` が渡されたときは、`useEffect(() => { onPendingChange?.(load.pending); }, [load.pending, onPendingChange])` で知らせる。
- 「いいね」の結果(`onLikeChange` の `setItems`)は変えない。後から届いた古い応答は `apply` に来ないので、「いいね」の結果は残る(US1-1)。
- 「もっと見る」(`run(cursor)`)は最初の読み込みの後に始まるので、古い最初の読み込みは捨てられる(US1-2)。

### US2: 「いいね」の一覧(`LikesPanel.tsx`)

- 最初の読み込み・「再読み込み」・読み直しを **1 つの** `useLatestAction` にまとめる。`read` は `fetchLikes()` の失敗を `{ ok: false }` に変えて返し、`apply` で成功なら `setLikes(list)`・`setFailed(false)`、失敗なら `setLikes(null)`・`setFailed(true)`(047 の `CommentsPanel` と同じ形。失敗の表示は今の `guarded` と同じ)。
- `const { run: reload } = load;`。`useEffect(() => { void reload(); }, [reload, fetchLikes])`。列の「いいね」の状態が変わったときの effect は、今のまま `reload()` を呼ぶ。「再読み込み」のボタンも `reload()` を呼ぶ。
- `guarded`・`latestReloadRef`・今の `reload` の `Promise.allSettled` を削除する。既存の「古い読み直しが最後に届く」テスト(`likes-page.test.tsx` の `keeps the latest state, count and people when the older reload arrives last` など)は、同じ規則で通る。
- 既読の送信(`report`)は、`likes` の変化の effect のまま。`likes` は `apply` でしか変わらないので、捨てた応答の ID は送らない(US2-4)。
- 動作の差(記録): 「再読み込み」のボタンは、今は最初の読み込み・「再読み込み」の間だけ押せない。まとめた後は、読み直しの間も押せない(`load.pending` が読み直しでも `true` になる)。読み込み中は押せないという今の規則を、すべての読み込みに当てはめた結果で、047 のコメント一覧(contracts M2)と同じ。応答が要求の順に届くときの表示(FR-012)は変わらない。

### US3: フォロー・フォロワー(`ConnectionsPage.tsx`)

- `useLatestAction(() => Promise.all([...]).then(([following, followers, blocks]) => ({ following, followers, blocks })), setLists)`。`const { run: reload } = load;` と effect は今のまま。
- 操作の後の `await reload()` は、捨てられた場合も解決する(047 contracts L7)ので、操作の流れ(`notice` の表示、ボタンの `pending`)は変わらない。
- 1 つの一覧の中のボタンは、操作と読み直しが終わるまで押せない(`UserList` の `act.pending`)。そのため、続けての操作は別の一覧の間で起こる(research.md §3。US3-1 のテストは「フォロー中」の「解除」と「申請中」の「取り消し」で書く)。

### US4: 検索(`SearchPage.tsx`)

- `fetchPage(cursor)`: `api('/search', ...)` を返し、失敗を `SEARCH_RATE_LIMITED`・`SEARCH_FAILED` の `UserFacingError` に変えて投げるだけにする。`setSummary`・`setPending`・`finally` を削除する。
- 件数: `<DiaryList ... onPageLoaded={(page, cursor) => { setSummary((previous) => ({ count: (cursor !== null && previous ? previous.count : 0) + page.items.length, more: page.nextCursor !== null })); }} />`。足し方は今と同じ(US4-4)。`DiaryList` の `apply` からだけ呼ばれるので、前の条件の一覧(`key` が変わって画面から外れた一覧)の応答では呼ばれない(047 contracts L5)。
- 「検索中」: `<DiaryList ... onPendingChange={setPending} />`。`setPending` は参照が変わらないので、effect の依存にしてよい。前の条件の一覧は画面から外れているので知らせない。今の一覧の `load.pending` は古い読み込みの終わりでは変わらない(US4-2)。
- `start` の `setSummary(null)` は今のまま。`start` では `setPending` を呼ばない(新しい一覧の最初の `run` が `true` を知らせる)。
- 動作の差(記録): 件数のない応答(020 FR-012 で失敗にする応答)のとき、今は件数の文と失敗の文が両方出るが、修正の後は失敗の文だけになる。件数は `DiaryList` が受け入れたページからだけ数えるため(research.md §2)。失敗として扱う応答の件数を示さないのは、憲章 VIII と 020 FR-012 に沿う。応答が要求の順に届く通常の成功・失敗・回数制限の表示は変わらない。

### US5: 利用者のページ(`UserPage.tsx`)

- `useLatestAction((target: string) => api<UserSummary>(`/users/${target}`), setUser)`。`useEffect(() => { void run(handle); }, [run, handle])`。
- 別の人に移った後、応答が届くまでの表示は今のまま(前の人の表示が残る。spec Clarifications Q5)。`Notebook` の `key={user.handle}` も今のまま。

### US6: みんなの日記(`FeedPage.tsx`)

- `read(next)`: `api<NotebookCoverPage>(...)` の結果を `{ next, page }` で返す。`apply`: `nextAvatarVersion()` を採り、`setCovers`(連結は今と同じ)・`setCursor`。`useEffect(() => { void run(null); }, [run])`。

### US7: セキュリティの設定(`SecuritySettings.tsx`)

- `useLatestAction(() => api<Passkey[]>('/me/passkeys'), setPasskeys)`。`const { run: reload } = load;` と effect、追加・削除の `await reload()` は今のまま。

### E2E(FR-013)

045 で足した待ち(`diary-card-reactions.spec.ts:143`・`calendar-friends.spec.ts:74`・`list-likes.spec.ts:115`・`diary-reactions.spec.ts:28`・`:216` など)は **外さない**。`e2e/` は変えない(research.md §4)。

## Complexity Tracking

> 違反はない。記録だけ。

| 項目 | 内容 |
|------|------|
| spec Out of Scope からの逸脱 | 「いいね」の一覧の `reload` の手書きの番号を、本 Feature で `useLatestAction` に置き換える(research.md §1)。spec Clarifications Q3 の条件(置き換えないと FR-003・FR-010 を満たせない)に当たるため、理由を記録し、引き継ぎで Spec Lead に報告する |
