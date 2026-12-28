# Implementation Plan: 手書きの古い応答の番号を一箇所の規則に寄せ、規則の重複をなくす

**Branch**: `050-use-latest-action-dedupe` | **Date**: 2026-12-28 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/050-use-latest-action-dedupe/spec.md`

## Summary

日記のページの日記(`useViewedDiary`)と未読の件数(`UnreadProvider`)の手書きの通し番号を取り除き、047 の **`useLatestAction`**(`apps/web/src/lib/use-action.ts`)に任せる(FR-001)。**`useLatestAction` 自体は変えない**(FR-012。research.md §1)。

- **日記のページ(US1)**: 最初の読み込み(`load`)と読み直し(`reload`)を **1 つの `useLatestAction` の `run`** に通す(FR-002)。`run` の引数で「どちらの読み込みか」(`mode`)と対象(`handle`・`date`)を渡す。
  - `load` の失敗は `read` から投げ、`useLatestAction` の `error` に入れる → 今と同じく `ErrorMessage` だけを出す(FR-003)。
  - `reload` の失敗は `read` の中で値(`{ ok: false, error }`)に変えて返し、`error` には入れない → ページ全体をエラーにしない(US1-5)。`apply` は、その値を**その呼び出しだけの受け皿**(`outcome`)に入れる。`reload` は `run` の終わりに受け皿を見て、失敗があれば投げる → `CommentsPanel` に今と同じく知らせる(FR-004)。
  - 追い越された読み込みは `apply` が呼ばれないので、受け皿は空のままで、`reload` は解決する(FR-005)。追い越された `load` の失敗も `error` に入らない(Clarifications Q3)。
  - `load` の「前の日記を消す」(`setDiary(null)`)は、今と同じく読み込みの開始に行う(research.md §3)。`reload` は消さない。
- **未読の件数(US2)**: `read` で件数の確認の失敗を `{ kind: 'failed' }` に変えて返し、`apply` を `setState` にする(049 の `LikesPanel`・047 の `CommentsPanel` と同じ形)。`refresh` は `run` そのもの。`refresh()` は今と同じく reject しない(FR-006。047 contracts L7)。
- **「いいね」の一覧(#2)**: 変えない(FR-007)。検索で確かめるだけ。
- 置き換えの前に、守る動作と変わる点(Clarifications Q3・Q5)のテストを先に足す(FR-011)。既存のテストは変えない(FR-008)。サーバー・`packages/shared`・`e2e/` は変えない。新しい依存は加えない。

## Technical Context

**Language/Version**: TypeScript 6.0 / Node.js 26(`.nvmrc`)

**Primary Dependencies**: React 19(既存)、react-router(既存)。追加なし

**Storage**: N/A(保存するデータは変わらない。端末にも保存しない)

**Testing**: Vitest + Testing Library(`apps/web/tests/`)。応答の届く順序は、047 の `apps/web/tests/helpers.ts` の `deferredFetch()` で制御する。`useViewedDiary` の順序のテストは、`renderHook` でフックを直接試す新しいファイル `apps/web/tests/use-viewed-diary.test.tsx` に置く(research.md §4)。E2E は変更しない

**Target Platform**: 主要なモダンブラウザ(既存のとおり)

**Project Type**: Web アプリ(`apps/web`・`apps/server`・`packages/shared` のモノレポ)。この Feature の変更は `apps/web` だけ

**Performance Goals**: 変えない(通信の数・内容を変えない)

**Constraints**: `useLatestAction`・`useAction` の動作と型を変えない(FR-012)。既存のテストを削除・無効化・緩和しない(FR-008、憲章 V)。`DiarySubpage`・`useViewedDiary` の戻り値の形(`diary`・`setDiary`・`avatarVersion`・`error`・`loading`・`reload`・`likeChanged`)と、`reloadDiary: () => Promise<void>` の約束を変えない

**Scale/Scope**: 画面のコード 2 ファイル(`apps/web/src/features/diary/DiarySubpage.tsx`・`apps/web/src/features/reactions/unread.tsx`)。テスト 2 ファイル(新規 `use-viewed-diary.test.tsx`、追加 `app-shell.test.tsx`)

## 扱うデータ・想定される脅威・対策(憲章 I)

### 扱うデータ

| データ | 出どころ(既存の API) | 本 Feature での扱い |
|--------|------------------------|---------------------|
| 日記 1 件(書き手・日付・本文・タグ・「いいね」とコメントの件数・状態) | `GET /users/:handle/diaries/:date` | 応答を表示に反映するかどうかの判断の置き場所だけを変える。取得先・権限・内容は変えない。`handle`・`date` は URL から(扱いは今のまま) |
| 未読の反応の件数 | `GET /me/reactions/unread-count` | 同上。結果はメモリだけ(014 FR-012) |
| 読み込みの失敗(エラーの値) | 上の API の失敗 | `load` は `error` に、`reload` はその呼び出しの受け皿に、最後の読み込みのものだけを入れる。受け皿は `reload` の呼び出しの中だけで使い、どこにも残さない |
| 読み込みの通し番号 | `useLatestAction` の中の `useRef`(画面のメモリだけ) | 047 のまま。新しく持つデータはない |

新しいデータ・個人情報は扱わない。保存するデータ、送受信する内容、URL、外部からの入力は増えない(FR-010)。

### 想定される脅威と対策

| 脅威 | 対策 |
|------|------|
| **T1: URL と違う日記が表示される**(:handle・:date の変更の後に、前の日記の応答が届く。013 FR-011・憲章 III) | `load` と `reload` を同じ `run` に通すので、後に始めた方だけが反映される(FR-002)。`load` の開始で前の日記を消す(今と同じ)。US1-3・US1-7 のテストで確かめる |
| **T2: コメントの投稿・削除の後の件数が、古い値に戻る**(憲章 IV) | 読み直しは、それより前に始めた読み込み・読み直しに必ず勝つ(US1-6・US1-7)。 |
| **T3: 読み直しの失敗が隠れる、または古い件数を正しいものとして扱う**(憲章 VIII、042) | 最後の読み直しの失敗は、受け皿を通して `reload` から投げ、`CommentsPanel` が今と同じエラーを示す(FR-004)。捨てるのは追い越された読み直しの結果だけ(その件数は後の読み込みの結果で決まる。FR-005) |
| **T4: 読み直しの失敗でページ全体が `ErrorMessage` になる**(US1-5) | `reload` の失敗は `read` の中で値にするので、`useLatestAction` の `error` に入らない |
| **T5: 捨てた応答の内容がログ・エラーメッセージ・端末に残る**(憲章 II・III、FR-010) | 捨てた値・エラーは `useLatestAction` が参照せずに破棄する(047 contracts L8)。受け皿は `reload` の呼び出しのローカル変数で、`apply` が呼ばれたときだけ書く。`console`・Web Storage・IndexedDB に書かない |
| **T6: 未読の件数の失敗が 0 件や前の件数で隠れる**(014 FR-011、憲章 VIII) | `read` で失敗を `{ kind: 'failed' }` に変え、最後の確認の結果として `apply` する(今と同じ)。前の件数は残さない |

権限の確認・通信先・CSP・無害化は変えない。

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| 原則 | 判定 | 根拠 |
|------|------|------|
| I. セキュリティ最優先 | ✅ | 上の「扱うデータ・想定される脅威・対策」。通信先・権限・URL の扱いを変えない。依存を追加しない |
| II. サーバー保存とデータの最小化 | ✅ | 端末に何も保存しない。新しいデータを持たない |
| III. プライバシー保護 | ✅ | 表示の範囲は変わらない。前の日記を表示しないこと(T1)を保つ。捨てた応答をログ・エラーに出さない(T5) |
| IV. データの保全 | ✅ | 投稿・削除の後の件数が古い値に戻らない(T2) |
| V. TDD | ✅ | tasks.md で、守る動作のテスト(置き換えの前も後も通る)と、変わる点のテスト(置き換えの前に失敗する。Clarifications Q3・Q5)を、各置き換えの前に置く(FR-011)。既存のテストは変えない(FR-008) |
| VI. シンプルさ | ✅ | `useLatestAction` を変えない。新しい部品・フック・設定を作らない。`mode` と受け皿は `useViewedDiary` の中だけの型(research.md §1・§2) |
| VII. DRY | ✅ | 規則の定義は `useLatestAction` の一箇所だけになる(SC-001)。残る `useRef(0)` の番号(ノート・共有・検索)は役割が違うため除き、理由を記録する(research.md §5) |
| VIII. 明示的なエラー処理 | ✅ | 最後の読み込みの失敗は必ず示す(`load` は `ErrorMessage`、`reload` は呼び出し側へ投げる、未読は失敗の印)。捨てるのは最後でない読み込みの結果だけ(047 Clarifications Q4・本 spec Q3) |
| Web プラットフォーム要件 | ✅ | 見た目・操作を変えない |
| 品質ゲート | ✅ | 各タスクのコミットの前に `npm run verify`(pre-push でも実行) |
| ADR | 不要 | 技術スタック・依存・保存形式・セキュリティの設計判断・憲章からの逸脱のいずれもない |

**Phase 1 の後の再確認**: 設計(data-model.md・contracts/viewed-diary.md)の後も違反なし。Complexity Tracking は空。

## Project Structure

### Documentation (this feature)

```text
specs/050-use-latest-action-dedupe/
├── spec.md
├── plan.md              # この文書
├── research.md          # 寄せ方の判断(useLatestAction を変えない・受け皿・前の日記を消す場所・テストの置き場・検索の方法)
├── data-model.md        # 2 箇所の「読み込み」(何を同じ run に通すか、run の引数と apply の値)
├── quickstart.md        # 確認の手順
├── contracts/
│   └── viewed-diary.md  # useViewedDiary・UnreadProvider の振る舞いの約束
├── checklists/requirements.md
└── tasks.md             # /speckit-tasks の出力
```

### Source Code (repository root)

```text
apps/web/
├── src/
│   ├── lib/use-action.ts                       # 変えない
│   └── features/
│       ├── diary/DiarySubpage.tsx              # 変更(US1): useViewedDiary の latestRef と useAction を 1 つの useLatestAction に
│       └── reactions/
│           ├── unread.tsx                      # 変更(US2): UnreadProvider の latestRef を useLatestAction に
│           ├── LikesPanel.tsx                  # 変えない(FR-007)
│           └── CommentsPanel.tsx               # 変えない(reloadDiary の約束は同じ)
└── tests/
    ├── use-viewed-diary.test.tsx               # 新規: US1-6〜US1-8、Clarifications Q3・Q5
    ├── app-shell.test.tsx                      # 追加: US2-5 の「前の確認の失敗が後から届く」
    ├── diary-subpage.test.tsx                  # 変えない(FR-008)
    └── comments-page.test.tsx                  # 変えない(FR-008)
```

**Structure Decision**: 既存の構成のまま。`useViewedDiary` は `DiarySubpage.tsx` から export 済みなので、フックのテストは新しいファイルで直接試す(research.md §4)。

## 修正の方針

### US1: 日記のページの日記(`useViewedDiary`)

詳細は [contracts/viewed-diary.md](./contracts/viewed-diary.md) と [data-model.md](./data-model.md)。形は次のとおり(実装の参考。最終の書き方は実装の担当に任せる)。

```ts
type Target = { handle: string; date: string };
type Outcome = { failed?: { error: unknown } };     // reload の呼び出しごとの受け皿
type Request = ({ mode: 'load' } | { mode: 'reload'; outcome: Outcome }) & Target;
type Result =
  | { mode: 'load'; diary: ListedDiary }
  | { mode: 'reload'; ok: true; diary: ListedDiary }
  | { mode: 'reload'; ok: false; error: unknown; outcome: Outcome };

const load = useLatestAction(
  async (request: Request): Promise<Result> => {
    if (request.mode === 'load') {
      setDiary(null);                                 // 開始の処理(応答によらない。research.md §3)
      return { mode: 'load', diary: await fetchDiary(request) };   // 失敗は投げる → error(FR-003)
    }
    try { return { mode: 'reload', ok: true, diary: await fetchDiary(request) }; }
    catch (error) { return { mode: 'reload', ok: false, error, outcome: request.outcome }; } // error に入れない(US1-5)
  },
  (result) => {                                       // 最後の読み込みのときだけ呼ばれる
    if (result.mode === 'load') { setAvatarVersion(nextAvatarVersion()); setDiary(result.diary); }
    else if (result.ok) setDiary(result.diary);
    else result.outcome.failed = { error: result.error };
  },
);
const { run } = load;
useEffect(() => { void run({ mode: 'load', handle, date }); }, [run, handle, date]);
const reload = useCallback(async () => {
  const outcome: Outcome = {};
  await run({ mode: 'reload', handle, date, outcome });
  if (outcome.failed) throw outcome.failed.error;   // 最後の読み直しの失敗だけ(FR-004・FR-005)
}, [run, handle, date]);
```

- `latestRef`・`useAction` の import・`useRef` の import(ほかで使わなければ)を削除する。`useLatestAction` を import する。
- 戻り値は今と同じ: `error: load.error`、`loading: diary === null && load.error === null`。
- `handle`・`date` は `run` の引数で渡し、`useEffect` の依存に明示する(`run` の参照は変わらないため。047 contracts L10。049 plan「修正の方針」と同じ)。
- `run` の始めに `error` が `null` になる(047 contracts L4)。`reload` の開始でも `error` は `null` になるが、`reload` は日記を表示しているとき(`error === null`)にしか呼ばれないので、見える違いはない。

### US2: 未読の件数(`UnreadProvider`)

```ts
const { run: refresh } = useLatestAction(
  (): Promise<UnreadState> =>
    api<UnreadCount>('/me/reactions/unread-count').then(
      ({ count }) => ({ kind: 'count', count }),
      () => ({ kind: 'failed' }),             // 件数 0 や前の件数で隠さない(014 FR-011)
    ),
  setState,
);
useEffect(() => { void refresh(); }, [refresh, pathname]);
```

- `latestRef`・`useRef` の import を削除する。`useMemo` の `value` は今のまま(`refresh` の参照は変わらない)。
- 失敗の値への変換は今の `catch` と同じ。`useLatestAction` の `error`・`pending` は使わない(状態は `UnreadState` の 3 つだけ。今と同じ)。
- 画面から外れた後(ログアウトなど)の応答は反映しない(047 contracts L5)。今は外れた後に `setState` を呼ぶが、見えない部品なので利用者に見える違いはない。

### 「いいね」の一覧(#2)

変更しない(FR-007)。quickstart.md §3 の検索の対象に含める。

## Complexity Tracking

> 違反はない。記録だけ。

| 項目 | 内容 |
|------|------|
| 利用者に見える動作の差(spec Clarifications Q3・Q5 で決定済み) | 応答の順が入れ替わったときだけ: 追い越された `load` の失敗でページを `ErrorMessage` にしない。追い越された `reload`・画面を離れた後の `reload` の失敗を呼び出し側に知らせない。応答が要求の順に届くときの動作は変わらない(FR-008) |
