# Research: 手書きの古い応答の番号を一箇所の規則に寄せる

**Feature**: 050-use-latest-action-dedupe | **Date**: 2026-12-28

前提の確認(spec Assumptions): フィーチャーブランチ(origin/main の 049 の後、`f994681`)で、`DiarySubpage.tsx`・`unread.tsx`・`LikesPanel.tsx`・`use-action.ts` が spec の記述どおりであることを確かめた。`LikesPanel` は 1 つの `useLatestAction` を使い、手書きの番号はない。

## §1 `useLatestAction` を変えるか

- **Decision**: 変えない。`reload` の失敗の知らせ方は `useViewedDiary` の中で解く(§2)。
- **Rationale**: `useLatestAction` の `run` は失敗を `error` に入れ、reject しない(047 contracts L2・L7)。`reload` の失敗を呼び出し側に知らせ(FR-004)つつ `error` を共有しない(US1-5)ためには、「最後の読み込みだったか」と「その結果」を `reload` の呼び出し側が知れればよい。`read` が失敗を値に変えて返せば、`apply`(最後の読み込みのときだけ呼ばれる)でその値を受け取れる。これは 047 の `CommentsPanel`・049 の `LikesPanel` が使っている「失敗を値にして `apply` に渡す」形と同じで、新しい仕組みはいらない。FR-012 は「手を入れる場合は必要な範囲」としており、手を入れずに済むならそれが最小である。カレンダー・コメント一覧・049 の 7 画面への影響もない。
- **Alternatives considered**:
  - **A. `run` の戻り値で結果を返す**(例: `Promise<{ applied: boolean; error?: unknown }>`)。`reload` は戻り値を見て投げる。わかりやすいが、`run` の型(047 contracts L7「解決し、reject しない」の値)が変わり、既存の呼び出し(`void run()`・`await reload()`)と 047 の `use-latest-action.test.tsx` に影響を広げる。§2 で足りるため採らない。
  - **B. `run` に「失敗を投げる」設定を足す**。設定項目を増やすことになり(憲章 VI)、投げた失敗が `error` にも入るかどうかの規則が増える。採らない。
  - **C. `load` と `reload` を別々の `useLatestAction` にする**。番号が 2 つに分かれ、:handle・:date の変更の後に前の日記の読み直しの応答が反映されうる(spec Clarifications Q4・FR-002 に反する)。採らない。

## §2 `reload` の失敗を呼び出し側へ知らせる方法(受け皿)

- **Decision**: `reload` は呼び出しごとに空の受け皿(`outcome: { failed?: { error } }`)を作り、`run` の引数に入れて渡す。`read` は `reload` の失敗を `{ mode: 'reload', ok: false, error, outcome }` として返す。`apply` は、それが最後の読み込みだったときだけ呼ばれ、`outcome.failed` に書く。`reload` は `await run(...)` の後に `outcome.failed` があれば、その `error` を投げる。
- **Rationale**:
  - 最後の読み直しの失敗だけが呼び出し側に届く(FR-004)。追い越された読み直し・画面を離れた後の読み直しは `apply` が呼ばれないので、受け皿は空のまま `reload` が解決する(FR-005・US1-8。今の「追い越された成功は何も起きない」と同じ扱い)。
  - `reload` の失敗は `useLatestAction` の `error` に入らないので、ページ全体は `ErrorMessage` にならない(US1-5)。
  - 投げる値は今と同じ `api()` の失敗そのもの(`UserFacingError` など)なので、`CommentsPanel` の表示(`サーバーでエラーが発生しました` など)は変わらない(FR-008)。
  - 受け皿はその呼び出しのローカルな値で、`apply` の後に `reload` が読むだけ。状態・ref・端末に残らない(FR-010)。
- **Alternatives considered**:
  - **`reload` の失敗を `useState` の別の状態に入れて返す**: `CommentsPanel` が `reloadDiary()` の reject で失敗を受け取る今の約束(`refreshDiary` の `try/catch`)を変えることになる。`CommentsPanel` の変更は spec の対象外(2 箇所だけ)。採らない。
  - **`reload` の中で `Promise.withResolvers` を作り、`apply` で resolve/reject する**: 追い越されたときに resolve する手段が別に要る(`apply` が呼ばれないため)。受け皿の方が単純。採らない。

## §3 `load` の「前の日記を消す」の置き場所

- **Decision**: 今と同じく、`load` の読み込みの開始で `setDiary(null)` する。置き場所は `read` の `mode: 'load'` の分岐の最初(`await` の前)。
- **Rationale**: 前の日記を消すのは「応答」ではなく「読み込みを始めた」ことへの処理で、後で追い越されても取り消すべきものではない(013 FR-011: :handle・:date が変わったら前の日記を残さない)。今のコードも `useAction` の action の最初で消している。049 の「`read` は状態を変えない」は捨てる応答で状態が変わらないための方針で、ここは応答の前の同期の処理なので、その方針に反しない(捨てる応答による状態の変化は起きない)。
- **Alternatives considered**:
  - **`useEffect` の中で `setDiary(null)` してから `run` を呼ぶ**: effect の中の直接の `setState` は `@eslint-react` の推奨の規則で指摘されうる。今の書き方(action の中)と同じ位置に置く方が、lint・動作の両方で差が出ない。採らない。
  - **`key` で部品を作り直す**: `DiarySubpage` の構成を変えることになり、範囲を超える。採らない。

## §4 テストの置き場と書き方

- **Decision**:
  - US1-6〜US1-8 と Clarifications Q3・Q5 の点は、新しいファイル `apps/web/tests/use-viewed-diary.test.tsx` で、`renderHook(({ handle, date }) => useViewedDiary(handle, date), { initialProps })` と `deferredFetch()`(047 の `helpers.ts`)で試す。`reload` を `act` の中で直接呼び、その Promise が解決したか・reject したかと、`result.current` の `diary`・`error`・`loading` を見る。
  - US2-5 の「前の確認の失敗が後から届く」は、`app-shell.test.tsx` の既存の `ignores the response of an older request that arrives late` の隣に足す(同じ書き方)。
  - 既存のテスト(`diary-subpage.test.tsx`・`comments-page.test.tsx`・`app-shell.test.tsx`)は変えない。US1-1〜US1-5・US2-1〜US2-4・US2-5 の成功の場合は、既存のテストで確かめられている(tasks.md の対応表)。
- **Rationale**: コメントのページを通して読み直しを 2 回続けて起こすのは、投稿のボタンが送信中は押せないため難しい。`reload` はフックの戻り値なので、フックを直接試すのが最も単純で、届く順序を正確に制御できる。ページの表示(`ErrorMessage` を出すか)は `error`・`loading` から決まるので、フックの値で確かめれば足りる。
- **Alternatives considered**: `comments-page.test.tsx` に `<StrictMode>` と `deferredFetch` で足す。読み直しの 2 回の重なりを作れないため、US1-6 を確かめられない。採らない。

## §5 重複の検索の方法(FR-009)

- **Decision**: 次の検索を、置き換えの前と後に実行し、結果を tasks.md に記録する。

  ```bash
  git grep -nE 'useRef\(0\)|\+\+[A-Za-z]+Ref\.current|[A-Za-z]+Ref\.current \+= 1' -- apps/web/src
  ```

  置き換えの前に見つかるもの(2026-12-28 に確認):

  | 場所 | 役割 | 扱い |
  |------|------|------|
  | `lib/use-action.ts` の `latest` | 規則の一箇所の定義 | 残す(定義そのもの) |
  | `features/diary/DiarySubpage.tsx` の `latestRef` | 古い応答を捨てる手書きの番号 | **本 Feature で取り除く** |
  | `features/reactions/unread.tsx` の `latestRef` | 古い応答を捨てる手書きの番号 | **本 Feature で取り除く** |
  | `features/notebook/Notebook.tsx` の `generationRef`・`jumpTokenRef` | 開く・先読み・表紙への移動をまとめて無効にする世代 | 除く(spec Clarifications Q2) |
  | `features/share/ShareDialog.tsx` の `generationRef` | 閉じた・選び直した後に完成した共有の画像を使わない世代(読み込みではなく画像の作成。Object URL の解放と組) | 除く(役割が違う。047 research §4.2 の「別の仕組み」に当たる) |
  | `features/search/SearchPage.tsx` の `lastIdRef` | 検索の条件ごとの ID(`DiaryList` の `key` にして一覧を作り直す)。応答と比べない | 除く(古い応答を捨てる番号ではない。049 で `DiaryList` の `useLatestAction` に任せ済み) |

  置き換えの後に期待する結果: `DiarySubpage.tsx`・`unread.tsx`・`LikesPanel.tsx` の行が出ない。出るのは `use-action.ts` と、上の表で除いた 3 ファイルだけ。
- **Rationale**: 手書きの番号は「`useRef(0)` を作り、読み込みの開始で増やし、応答で比べる」形をとる。この検索は 047 research §4.2 の 3 箇所と、ほかの番号をすべて見つける(置き換えの前に 2 箇所が見つかることで、検索の方法が正しいことを確かめられる。spec Clarifications Q6)。除くものは、比べる対象が「最後に始めた 1 つの読み込み」ではない(複数の操作の世代、または一覧の作り直しの ID)ので、規則の重複ではない(憲章 VII「偶然似ているだけで変更理由が異なるコードは共通化しない」)。

## §6 依存・脆弱性

新しい依存は加えない。`npm audit` は品質ゲート(`npm run verify`)で確かめる。
