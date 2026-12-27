# Implementation Plan: 遅れて届いた古い読み込みの応答で、新しい表示を上書きしない(カレンダー・コメント一覧)

**Branch**: `047-fix-stale-calendar-load` | **Date**: 2026-12-27 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/047-fix-stale-calendar-load/spec.md`

## Summary

「その画面が最後に始めた読み込みの応答だけを反映する」という規則(FR-001〜FR-004)を、`apps/web/src/lib/use-action.ts` に新しいフック **`useLatestAction`** として一箇所で定義する(FR-008)。カレンダーの `load` とコメント一覧の `load`・`reloadComments` を、このフックで書き直す。

- **カレンダー**(`CalendarPage.tsx`): 月ごとの読み込みを `useLatestAction` にする。最後に始めた月の読み込みの応答(成功・失敗)だけを `dates` などとエラーに反映する。
- **コメント一覧**(`CommentsPanel.tsx`): 最初の読み込みと、投稿・削除の後の読み直し(`reloadComments`)を、**同じ1つの** `useLatestAction` で行う。どちらが後に始まったかで、反映する応答が決まる。
- **投稿の成功**(`CommentSection.tsx`): 投稿が成功した時点で一覧の読み込みが進んでいたら、その読み込みを捨て(`supersede`)、既存の「最初から読み込み直す」経路に切り替える(US2-2、FR-006)。進んでいなければ、今と同じ動作。
- **通信は途中で止めない**(research.md §2)。応答を表示に反映しないことで要件を満たす。
- ほかの画面は調べて一覧にした(research.md §4、FR-009)。直さず、別の Issue として人間に提案する。
- サーバー・`packages/shared`・`e2e/` は変えない(FR-010・FR-011)。新しい依存は加えない。

## Technical Context

**Language/Version**: TypeScript 6.0 / Node.js 26(`.nvmrc`)

**Primary Dependencies**: React 19(既存)、react-router(既存)。追加なし

**Storage**: N/A(保存するデータは変わらない。端末にも保存しない)

**Testing**: Vitest + Testing Library(`apps/web/tests/`)。応答の届く順序は、テストの中で `fetch` を差し替え、応答ごとの Promise を手で解決して制御する(research.md §3)。E2E(Playwright)は変更せず、SC-003 の確認にだけ使う

**Target Platform**: 主要なモダンブラウザ(既存のとおり)

**Project Type**: Web アプリ(`apps/web`・`apps/server`・`packages/shared` のモノレポ)。この Feature の変更は `apps/web` だけ

**Performance Goals**: 変えない(新しい通信を増やさない。US2-2 の競合のときだけ、既存の「最初から読み込み直す」の通信が1回起きる)

**Constraints**: E2E(`e2e/`)を変えない(FR-011)。サーバー・API・URL・見た目を変えない(FR-010)。既存のテストを削除・無効化・緩和しない(SC-002、憲章 V)

**Scale/Scope**: 新しいフック1つ(`use-action.ts`)、画面2つ(`CalendarPage.tsx`・`CommentsPanel.tsx`)と、その子の `CommentSection.tsx`

## 扱うデータ・想定される脅威・対策(憲章 I)

### 扱うデータ

| データ | 出どころ | 本 Feature での扱い |
|--------|----------|---------------------|
| 月の日付の一覧(自分の日記・お気に入り・閲覧を許可されたフォロー中の人の日記がある日付) | `GET /api/v1/me/diaries?month=YYYY-MM`(既存) | 応答を表示に反映するかどうかだけを変える。内容・取得先・権限は変えない |
| 日記のコメントの一覧(最初のページ・続きのページ・投稿の結果) | `GET/POST /api/v1/users/:handle/diaries/:date/comments`(既存) | 同上 |
| 読み込みの通し番号 | 画面のメモリー(`useRef`)だけ | 新しく持つが、日記の内容・個人情報ではない。端末・ログ・サーバーに出さない |

新しいデータ・個人情報は扱わない。送受信する内容、保存するデータ、外部からの入力は増えない(FR-010)。

### 想定される脅威と対策

| 脅威 | 対策 |
|------|------|
| **T1: 表示している対象と違う内容が混ざって表示される**(先月の見出しで今月の日付の印が出る。投稿前の古い一覧が投稿の結果を消す) | 最後に始めた読み込みの応答だけを反映する(FR-001・FR-002)。画面を離れた後の応答も反映しない(FR-004)。本 Feature の目的そのもの |
| **T2: 捨てた応答の内容が、ログ・エラーメッセージ・端末に残る**(憲章 II・III) | `useLatestAction` は捨てた応答の値・エラーを参照せずに破棄する。`console` に出さない、`localStorage` などに書かない(FR-010)。フックのテストで、捨てた値が `apply` にもエラーの表示にも渡らないことを確かめる |
| **T3: エラーの握りつぶし**(憲章 VIII) | 捨てるのは「最後でない読み込み」の結果だけ。最後の読み込みの失敗は、今と同じくエラーとして表示する(FR-003)。フックのテストで確かめる |
| **T4: URL の `month` の不正な値**(憲章 I、外部からの入力) | 検証(形式・未来の月は今月)は今のまま変えない。`useLatestAction` に渡すのは検証後の `month` だけ |
| **T5: 投稿・削除の結果が画面から消える**(憲章 IV) | 投稿の成功の時点で進んでいた一覧の読み込みを捨て、最初から読み込み直す(US2-2)。削除の後の読み直しは、最後に始めた読み込みとして反映される |

権限の確認・通信先・CSP・無害化は変えない。

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| 原則 | 判定 | 根拠 |
|------|------|------|
| I. セキュリティ最優先 | ✅ | 上の「扱うデータ・想定される脅威・対策」。通信先・権限・URL の検証を変えない。依存を追加しない |
| II. サーバー保存とデータの最小化 | ✅ | 端末に何も保存しない。新しいデータは画面のメモリーの通し番号だけ |
| III. プライバシー保護 | ✅ | 表示の範囲は変わらない。捨てた応答をログ・エラーに出さない(T2) |
| IV. データの保全 | ✅ | 投稿・削除の結果を、古い読み込みの応答で消さない(T5) |
| V. TDD | ✅ | tasks.md で、カレンダー(US1-1)とコメント一覧(US2-1)の再現のテストを修正の前に置き、失敗の記録を残す(FR-007)。フックのテストも実装の前に置く |
| VI. シンプルさ | ✅ | 通信を途中で止めない(research.md §2)。フックは今必要な `run`・`pending`・`error`・`supersede` だけを持つ。ほかの画面は直さない(FR-009) |
| VII. DRY | ✅(記録あり) | 規則は `useLatestAction` に一箇所で定義する(FR-008)。既に同じ規則を手書きしている `DiarySubpage.tsx`(`useViewedDiary`)・`LikesPanel.tsx`(`reload`)・`unread.tsx`(`refresh`)は、本 Feature では書き換えない。理由: 動作は正しく、書き換えは FR-009(ほかの画面は直さない)と範囲が衝突するため。解消は research.md §4 の提案の Issue に含める(憲章 VII「解消しない理由を記録」) |
| VIII. 明示的なエラー処理 | ✅ | 最後の読み込みの失敗は必ず示す(FR-003)。古い読み込みの失敗を捨てるのは、表示中の対象の結果ではないため(spec Clarifications Q4) |
| Web プラットフォーム要件 | ✅ | 見た目・操作を変えない |
| 品質ゲート | ✅ | 各タスクのコミットの前に `npm run verify`(pre-push でも実行) |
| ADR | 不要 | 技術スタック・依存・保存形式・セキュリティの設計判断・憲章からの逸脱のいずれもない |

**Phase 1 の後の再確認**: 設計(data-model.md・contracts/)の後も違反なし。Complexity Tracking は空。

## Project Structure

### Documentation (this feature)

```text
specs/047-fix-stale-calendar-load/
├── spec.md
├── plan.md              # この文書
├── research.md          # 通信を止めるか・テストの書き方・ほかの画面の調査(FR-009)
├── data-model.md        # 「読み込み」の状態と遷移
├── quickstart.md        # 確認の手順
├── contracts/
│   └── use-latest-action.md   # フックと、画面の振る舞いの約束
├── checklists/requirements.md
└── tasks.md             # /speckit-tasks の出力
```

### Source Code (repository root)

```text
apps/web/
├── src/
│   ├── lib/use-action.ts                       # 追加: useLatestAction(規則の一箇所の定義)
│   └── features/
│       ├── calendar/CalendarPage.tsx           # 変更: load を useLatestAction に
│       └── reactions/
│           ├── CommentsPanel.tsx               # 変更: load と reloadComments を1つの useLatestAction に
│           └── CommentSection.tsx              # 変更: 投稿の成功の時点で進んでいる読み込みを捨てる(props に supersedeReload を追加)
└── tests/
    ├── use-latest-action.test.tsx              # 追加: フックの単体のテスト
    ├── calendar.test.tsx                       # 追加: US1-1〜US1-6 の順序を制御したテスト
    └── comments-page.test.tsx                  # 追加: US2-1〜US2-4 の順序を制御したテスト
```

変えないもの: `apps/server/`、`packages/shared/`、`e2e/`、`playwright.config.ts`、`apps/web/src/main.tsx`(StrictMode はそのまま)、`useAction`・`useTrackedAction`・`useActionTracker` の動作。

**Structure Decision**: 既存のモノレポの `apps/web` の構成に合わせる。フックは、同じ種類の `useAction` がある `apps/web/src/lib/use-action.ts` に置く。

## 修正の方針

### 共通: `useLatestAction`(`apps/web/src/lib/use-action.ts`)

詳しい約束は [contracts/use-latest-action.md](./contracts/use-latest-action.md)、状態は [data-model.md](./data-model.md)。

```ts
export function useLatestAction<A extends unknown[], T>(
  read: (...args: A) => Promise<T>,
  apply: (value: T) => void,
): { run: (...args: A) => Promise<void>; pending: boolean; error: unknown; setError: (e: unknown) => void; supersede: () => boolean };
```

- `run` のたびに通し番号を1つ進め、その番号を覚えてから `read` を呼ぶ。`read` が終わった時点で番号が最新のときだけ、成功なら `apply(value)`、失敗なら `error` に入れる。最新でなければ、値もエラーも捨てる(FR-001〜FR-003)。
- `pending` は、最後の `run` が始まってから終わるまで `true`。古い `run` の終わりでは変えない(spec Edge Cases「読み込み中の表示」)。
- `error` は `useAction` と同じく、`run` の始めに `null` に戻す。
- 画面を離れたら(フックの effect の後片付け)番号を進め、進行中の応答をすべて捨てる(FR-004)。StrictMode の作り直しでも、作り直した後の `run` は新しい番号を取るので壊れない。
- `supersede()`: 最後の `run` が進行中なら、番号を進めてそれを捨て、`pending` を `false` にして `true` を返す。進行中でなければ何もせず `false` を返す。
- `run` が返す Promise は、捨てられた場合も含めて `read` が終わると解決する(`await reload()` している呼び出し側を止めない)。失敗で reject しない(`useAction` と同じ)。
- `useAction` は変えない(ログインの送信など、ほかの用途の動作を変えないため。research.md §1)。

### カレンダー(`CalendarPage.tsx` の `load`)

- `useAction` を `useLatestAction` に替える。`read` は `(target) => { setDates(null); return api<CalendarMonth>(...) }` とし、読み込みを始めた時点で表を消す今の動作を保つ。`apply` で `favoriteDates`・`followingDates`・`dates` をまとめて反映する。
- `useEffect(() => { void run(month) }, [run, month])` は今のまま。月の切り替え(ボタン・戻る/進む・URL の `month`)はすべて `month` の変化として `run` に来るので、FR-005 は一箇所で満たされる。
- エラーの表示(`<ErrorMessage error={load.error} />`)は今のまま。最後の月の失敗だけが出る(US1-5・US1-6)。
- これにより、遅れた今月の応答で先月の表示が上書きされなくなり(US1-1・US1-2)、逆順(US1-3)・同じ月への戻り(US1-4)も、後に始めた読み込みだけが反映される。

### コメント一覧(`CommentsPanel.tsx` の `load` / `reloadComments`)

- 最初の読み込みと `reloadComments` を、**1つの** `useLatestAction` にまとめる。`reloadComments` は `load.run` そのものにする(同じ通し番号を共有しないと、読み直しが古い最初の読み込みを追い越したことを判定できないため)。
- 今の `guarded`(失敗したら `comments` を `null` にして `failed` を `true`、成功したら `failed` を `false`)の表示の動作を保つため、`read` は失敗を値に変えて返す: `read = () => fetchComments().then((page) => ({ ok: true, page }), () => ({ ok: false }))`、`apply` で `ok` に応じて `setComments`・`setFailed` を呼ぶ。こうすると、失敗の表示・「再読み込み」が押せない間(`load.pending`)の動作は今と同じで、古い読み込みの失敗は `apply` に届かない(US2-3)。
  - `guarded` は使われなくなるので削除する。
- StrictMode の二重の読み込み(US2-1)は、後に始めた読み込みだけが反映される。先に始めた読み込みが先に届いても、表示は「読み込んでいます」のまま。
- 既読(US2-4・011 FR-018)は、`CommentSection` が表示した `items` の ID を `onShown` で送る今の仕組みのまま。捨てた応答は `comments` に入らないので、その中だけのコメントは既読にならない。

### 投稿の成功(`CommentSection.tsx`)

- 新しい props `supersedeReload?: () => boolean` を追加し、`CommentsPanel` が `load.supersede` を渡す。
- `post` で、`POST` が成功して `setBody('')` した直後に `supersedeReload?.()` を呼ぶ。`true`(一覧の読み込みが進んでいた。例: 削除の後の読み直し)なら、今ある「続きを読めなかったとき」の経路と同じく `await reload(); await onChanged?.(); return;` に進む。読み込み中の古い一覧に投稿を足すと、削除の結果が画面に戻ってしまうため、最初から読み込み直す(US2-2、憲章 IV)。
- `false` のときは、今と同じ(続きのページを読み、投稿したコメントを `more` に足す)。US2-1 の状況(古い方の読み込みだけが残っている)では、その読み込みは既に最新ではないので `false` になり、今と同じ動作で投稿が表示され、遅れた古い応答は捨てられる。
- 削除(`remove`)・「もっと見る」(`loadMore`)は変えない。

## Complexity Tracking

> 違反なし。記入なし。
