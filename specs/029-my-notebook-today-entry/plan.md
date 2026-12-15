# Implementation Plan: 自分のノートの裏表紙の前に「今日の日記」を書くページを置く

**Branch**: `029-my-notebook-today-entry` | **Date**: 2026-12-15 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/029-my-notebook-today-entry/spec.md`

## Summary

自分のノート(025)の裏表紙の直前に、今日の日記を書く・直すページ(今日のページ)を置く。今日の日記がない日は今日のページで開き、日記が0件でも表紙・今日のページ・裏表紙のノートにする。

- **位置の決め方**: `notebook-state.ts` の `NotebookState` に `todayDate`(自分のノートでだけ、開いた時点の端末の日付)を1つ加える。今日のページは「`todayDate` があり、新しい側の端を確認できた」ときだけ、`index = items.length` に現れ、裏表紙は1つ後ろへずれる。新規か編集かは、最後の日記の日付が今日かどうかで導く(保存しない)。027 の位置の読み替え・`flip`・`jump`・先読みはそのまま使う(research.md §1)。
- **開く位置と URL**: 自分のノートは、今日の日記がなければ今日のページ、あれば最新の日記のページで開く(`openIndex()`)。URL に `page=today` を加え、027 と同じく許可した値だけを受け付ける。他人のノートで `page=today` を指定されたら、要求を送らずに「このページは開けません」(research.md §2)。
- **入力・保存の規則と書きかけを1か所に**: `DiaryEditor.tsx` の入力・検証・保存・書きかけの処理を `DiaryForm` に移し、記入画面・編集画面・今日のページの3つが同じ部品を使う。書きかけのキーも同じなので、どこで開いても同じ書きかけが戻る(research.md §3)。
- **書きかけの書く時点**: 入力があるまで書かない(今日のページにめくっただけで、読み込んだ日記を端末に書かない)。部品が外れるときは未保存の入力をその場で書く(0.5秒以内にめくって離れても失わない)(research.md §4、§5)。
- **保存のあと**: ノートの画面のまま今日のページに残り「保存しました」。既存の `GET /users/<me>/notebook?date=<今日>&limit=1` で今日の日記を読み直し、今日のページの前に加える(編集なら置き換える)。新規の保存のあとは今日のページが編集に変わる(research.md §6)。
- **めくり**: めくりの枠の中の今日のページの写しは白紙(入力欄・内容を描かない)。入力欄・タブ・ボタンの上で始まったタッチはスワイプにしない(research.md §7、§8)。
- **依存・保存・サーバー**: 依存の追加なし。サーバー・API・DDL・共有の型・保存形式・エクスポートの変更なし。新しい個人情報なし。

## Technical Context

**Language/Version**: TypeScript 6.0(strict)、Node.js 26、CSS(既存と同じ)

**Primary Dependencies**:
- 既存: React 19、React Router(`useSearchParams`)、Vite 8(Web)。サーバーは変更なし
- 追加: なし(research.md §12)

**Storage**: サーバー側の変更なし(PostgreSQL・DDL・マイグレーションなし)。端末の IndexedDB の書きかけ(`diary-drafts`)は、キー・形式を変えず、書く時点だけを変える(data-model.md §2)

**Testing**:
- Vitest(Node): `apps/web/tests/notebook-state.test.ts`(`hasTodayPage`・`todayMode`・`backIndex`・`openIndex`・`todaySaved`・`sheetAt`・`canFlip`・`jump`・`jumpLoaded`・`turnLayers` の今日のページ)、`apps/web/tests/notebook-url.test.ts`(`page=today` の読み書きと不正な値)、`apps/web/tests/notebook-input.test.ts`(`startsOnTodayControl`)
- Vitest(jsdom): `apps/web/tests/diary-editor.test.tsx`(`DiaryForm` への移動で振る舞いが変わらないこと、入力前に書きかけを書かないこと、外れるときに書くこと)、`apps/web/tests/notebook-today.test.tsx`(新規。今日のページの表示・読み上げ・保存・失敗・書きかけの共有・他人のノート・URL・0件)、`apps/web/tests/notebook.test.tsx`(025 US4 の置き換え)、`apps/web/tests/covers.test.tsx`(日付のない表紙)
- Playwright(Chromium・WebKit。025 の `my-notebook.spec.ts` と同じ対象。360px と拡大200% を含む): `e2e/my-notebook-today.spec.ts`(新規。US1〜US6)。既存の E2E のうち自分のノートの開く位置・裏表紙の位置・0件の表示を前提にするものは期待値を置き換える(下の「既存テストの変更」)

**Target Platform**: Chrome、Edge、Firefox、Safari の最新安定版。幅 360px 以上

**Project Type**: Web アプリ(既存の npm workspaces: `apps/web`、`apps/server`、`packages/shared`)。本機能は `apps/web` だけ

**Performance Goals**: 今日のページで開くまでの要求は今と同じ1回(`limit=10`)。保存のあとの読み直しは1回(`limit=1`)。めくりの動きは 024・028 のまま

**Constraints**:
- CSP を変えない。外部の資源・通信なし。`style` 属性・インラインのスクリプトを増やさない(FR-025)
- 記入画面・編集画面・閲覧画面の見た目・文言・振る舞いを変えない(FR-026)。変えるのは書きかけを書く時点だけで、画面の見え方は変わらない(research.md §4、§5)
- 他人のノートの表示・振る舞い・要求を変えない(FR-020)
- 幅 360px 以上・拡大200%で横スクロールなし(SC-007)

**Scale/Scope**: Web: 新規 `DiaryForm.tsx`・`TodayPage.tsx`、変更 `DiaryEditor.tsx`・`Notebook.tsx`・`notebook-state.ts`・`notebook-url.ts`・`input.ts`・`Covers.tsx`・`UserPage.tsx`・`styles.css`。テスト: 新規 `notebook-today.test.tsx`・`e2e/my-notebook-today.spec.ts`、変更は下の表

## 扱うデータ・想定される脅威・対策(憲章 I)

### 扱うデータ

| データ | どこにあるか | 扱い |
|---|---|---|
| 今日の日記の入力内容(スタイル・天気・絵・文章・タグ) | 画面の state → 保存の操作で `POST /me/diaries` / `PUT /me/diaries/:date`(既存) | 記入画面・編集画面と同じ項目・同じ要求・同じ認可(セッションの本人だけ)。サーバーで暗号化して保存(今と同じ。FR-021) |
| 書きかけ(保存前の入力内容) | 端末の IndexedDB `diary-drafts`(既存のキー) | 記入画面・編集画面と同じものを共有する。**入力があったときだけ**書く。保存の成功時・ログアウト時に消す(FR-009、FR-022) |
| 今日の日記の保存済みの内容(編集の初期値) | `GET /users/<me>/diaries/<今日>`(既存。編集画面と同じ) → 画面の state | 端末のストレージに書かない(入力前は書きかけを作らない。research.md §4) |
| 読み直した今日の日記のページ | `GET /users/<me>/notebook?date=<今日>&limit=1`(既存) → 画面の state | 自分のノートの範囲だけ(025 で本人が読める範囲)。保存しない |
| `todayDate`(端末の今日の日付)・表示中の位置(`page=today`) | 画面の state と URL | サーバー・端末のストレージに書かない。他人へ送らない |
| 自分のノートかどうか(`own`) | `UserPage` が `useMe()`(サービスのセッション)と比べて決める | URL・保存値から決めない(025 FR-007) |

新しく保存・送信するデータ・個人情報はない(FR-021)。

### 想定される脅威と対策

| # | 脅威 | 対策 | 確認 |
|---|---|---|---|
| T1 | **他人の日記を作成・編集できる**(URL の `page=today`・送信内容の書き換え) | 保存は既存の `/me/diaries`(`:handle` を受け取らず、セッションの本人だけ。001・003 の認可)だけを使う。他人のノートには今日のページを描かず、`page=today` でも要求を送らない。サーバーを変えない | E2E(他人のノートで `?page=today` → 開けない、`notebook`・`/me/diaries` の要求なし。SC-005)、既存のサーバーのテスト |
| T2 | **書きかけ・編集中であること・今日まだ書いていないことが他人に見える** | 今日のページ・書きかけは本人の画面の中だけにあり、サービスへ送らない(保存の操作まで)。他人のノートの要求・応答は変わらない(今日のページの有無を問い合わせる要求を作らない) | E2E(B が A のノートを開いたときの応答に A の入力途中の文字列がない。US5-3、SC-004) |
| T3 | **読み込んだ日記を端末のストレージに書く**(今日のページへめくるたびに編集の書きかけを作る) | `DiaryForm` は入力があるまで書きかけを書かない(research.md §4) | `diary-editor.test.tsx`・`notebook-today.test.tsx`(開いただけでは `saveDraft` が呼ばれない)、E2E(IndexedDB に今日の書きかけがない) |
| T4 | **入力内容を失う**(0.5秒以内にめくって離れる、保存の失敗、記入画面で日付だけ変えて離れる、保存中に離れる) | 外れるときに未保存の入力を書く。日付の変更は新しい日付へ書いてから古い日付を消す。保存の失敗は入力と書きかけを残す。保存中に離れても保存は取り消さず、外れるときの書き込みを待ってから成功で消す。外れたあとの書きかけ・保存の失敗はノートに表示する(research.md §4、§5) | `diary-editor.test.tsx`、`notebook-today.test.tsx`、E2E(US3。SC-003) |
| T5 | **既存の今日の日記を新しい日記で上書きする**(別の端末で先に保存) | 新規は `POST`(サービスの 1日付1件の一意制約で `diary-exists`)。上書きしない。記入画面と同じ表示 | `notebook-today.test.tsx`(409 → 入力が残る。US3-6) |
| T6 | **日記の内容でスクリプトが動く** | 入力・保存後のページの表示は既存の部品(React の文字列、`DiaryCard`)だけ。`dangerouslySetInnerHTML` を使わない | E2E(本文に `<script>` を入れて保存 → 文字として表示、実行されない) |
| T7 | **URL の値の改ざん** | `page` は1回だけ・値 `today` だけを受け付け、`date`・`cover` との同時指定は不正(027 と同じ規則)。不正な値は開けないことを示し、内容・入力欄を出さない | `notebook-url.test.ts`、`notebook-today.test.tsx` |
| T8 | **古い応答の反映**(保存のあとの読み直しが、画面を離れた・開き直したあとに届く) | 027 の `generationRef` と、読み直しの通し番号が一致するときだけ反映する。`todaySaved()` は `todayDate` と日付が一致し、今日のページがあるときだけ反映する | `notebook-state.test.ts`、`notebook-today.test.tsx` |
| T9 | **失敗・読み込み中を今日のページ・0件のノートとして見せる** | 今日のページは新しい側の端が `end` のときだけ。0件のノートは、サービスが0件と答えたときだけ(`toItems()` の検証のまま)。読み直しの失敗は失敗として表示する(憲章 VIII) | `notebook-state.test.ts`、`notebook-today.test.tsx`、E2E(SC-008) |
| T10 | **めくりの写しに入力欄・書きかけが写る**(同じ `id` の要素・内容の写しの増加) | 今日のページの写しは白紙だけ(research.md §7)。枠は `aria-hidden`・`inert`(024) | `notebook-today.test.tsx`(枠の中に入力欄・入力文字がない)、E2E(US6-1) |
| T11 | **別の利用者の書きかけが出る**(同じ端末でログインし直し) | 書きかけのキーは handle を含み、ログアウトで全消去(既存)。`DiaryForm` は `useMe()` の handle で読む | 既存の `logout.test.ts`、E2E(Edge Cases) |
| T12 | 日記・書きかけの内容がログ・外部へ出る | ログ出力・外部への通信を加えない。エラーは既存の `ErrorMessage` の文だけ | E2E(同じ配信元以外への要求 0 件、コンソールに内容なし) |
| T13 | 新しい依存の脆弱性 | 依存を追加しない | `npm audit`(品質ゲート) |

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| 原則 | 判定 | 根拠 |
|---|---|---|
| I. セキュリティ最優先 | PASS | 上の節に扱うデータ・脅威・対策を記載。保存は既存の認可(`/me/diaries`)だけ(T1)。URL の値は許可した値だけ(T7)。CSP を変えない。依存の追加なし |
| II. サーバー保存とデータの最小化 | PASS | 保存するデータ・個人情報を増やさない。端末に置くのは保存前の入力内容だけで、読み込んだだけの日記は書かない(T3。今の編集画面の「開いただけで書く」動きもここで直す) |
| III. プライバシー保護 | PASS | 今日のページ・書きかけは本人の画面だけ。他人のノートの要求・応答は変わらない(T2)。外部への通信・ログへの出力なし |
| IV. データの保全と可搬性 | PASS | 書きかけを共有し、めくって離れる・タブを閉じる・保存に失敗しても入力を残す(T4)。削除の操作を新しい場所に加えない(取り消せない操作を増やさない)。保存形式・エクスポートは変えない |
| V. TDD | PASS | tasks.md で各実装タスクの前に失敗するテストのタスクを置く。自分のノートの開く位置・裏表紙の位置・0件の表示が変わる既存テストは、下の「既存テストの変更」に理由(029 の FR)を記録し、新しい期待値に置き換える(削除・無効化・緩和はしない) |
| VI. KISS・YAGNI | PASS | 状態に足すのは `todayDate` の1つだけ。位置・中身は導く。サーバー・API・新しいキーボードの操作・「今日のページへ」のボタンを作らない(スコープ外)。入力部品は既存のものを動かすだけ |
| VII. DRY | PASS | 入力・保存の規則と書きかけは `DiaryForm` の1か所(research.md §3)。位置の読み替え・めくり・URL の検証・読み込みの読み方は 027・028 のものを使う。件数などは読み直しでサービスから得て、画面で決め打ちしない(research.md §6) |
| VIII. 明示的なエラー処理 | PASS | 読み込みの失敗・読み直しの失敗・外れたあとの書きかけの失敗・端末の日付の遅れを、それぞれ失敗として表示する(T9、research.md §5、§6、§9)。空のノート・今日のページで失敗を隠さない |
| Web プラットフォーム要件 | PASS | キーボードだけでめくる・入力・保存・離れる(SC-006)。フォーカスを奪わない・落とさない(research.md §6)。360px・拡大200%で横スクロールなし(SC-007)。接続がないときは記入画面と同じ表示で入力を残す |
| 開発ワークフロー(ADR) | PASS(ADR 不要) | 依存・保存形式・API の変更、新しいセキュリティの判断、憲章からの逸脱はない(research.md §13) |

**再確認(Phase 1 の設計後)**: すべて PASS。違反はなく、Complexity Tracking は不要。

## 判断の記録(spec が計画に任せたこと、計画で決めたこと)

- **今日のページの入力項目の並べ方・大きさ**(spec Assumptions): 記入画面と同じ並び(タブ → 紙 → 残りの文字数 → タグ → 保存)。紙は `DiaryPage`(research.md §10)。
- **保存の操作の置き場所**: 紙の下、タグ欄の下(記入画面と同じ)。
- **保存できたことの示し方**: 今日のページの `role="status"` に「保存しました」。次の入力・今日のページを離れたときに消す(contracts/ui.md §1)。
- **URL の値**: `page=today`(research.md §2)。
- **保存のあとの日記のページ**: 既存の `date=<今日>&limit=1` で読み直す(research.md §6)。
- **めくりの写し**: 白紙(research.md §7)。
- **スワイプの例外の範囲**: 今日のページの中の操作できる要素の上だけ。日記のページは変えない(research.md §8)。
- **端末の日付の遅れ**: 入力欄を置かず理由を表示(research.md §9)。
- **書きかけの書く時点**: 入力があってから・外れるときに書く。記入画面・編集画面にも同じく当たる(画面の見え方は変わらない。research.md §4、§5)。
- **同じ日付の2枚のページ**: 回答 B のとおりで、設計上の問題はない(research.md §11)。
- **記入画面での日付の変更**(監査 H1): 書きかけを書く「入力の変更」に含め、変更後の日付へその場で書いてから変更前の日付を消す(research.md §4)。
- **保存中に今日のページを離れたとき**(監査 M1): (a) を採る。保存は取り消さず、表示中のページを変えない。失敗はノートの領域に表示する(research.md §5、§6、data-model.md §3)。

- **保存中に今日のページを離れて戻ったとき**(監査 L4。実装時の決定): 保存の要求が続いている間は、今日のページの入力欄と「保存する」を押せなくする(`fieldset disabled`。`Notebook` の `todaySaving` を `DiaryForm` の `onSavingChange` で受ける)。戻ってから入力を続けて、編集に作り直される部品が古い新規の書きかけを書く・入力が失われる、という状態を作らないため。書きかけ(離れるときに書いたもの)は戻る。保存が成功すれば編集の今日のページになり、新規の書きかけは残らない。失敗すれば入力できるようになり、ノートの領域に失敗が出る。
- **外れた直後に別の画面を開くとき**(実装時の決定): 部品が外れるときの書きかけの書き込みを、次に開く `DiaryForm` が読み込みの前に待つ(`pendingFlush`)。めくって離れた直後に記入画面・編集画面・今日のページを開いても、書いた内容を読める。

## 025 との差分の設計への反映

spec の「025 との差分」を前提に、次のとおり設計した。

| 025 の決定 | 設計 |
|---|---|
| FR-008 / 023 FR-006(最新で開く) | `openIndex()` で、自分のノートの指定なしは「最後の日記が今日なら最後の日記、そうでなければ今日のページ」 |
| FR-009(ノートのページに編集・削除を加えない) | 今日のページ(`TodayPage`)に限って `DiaryForm` を置く。日記のページ(`DiaryListItem`)は変えず、編集・削除の操作を加えない。削除は `DiaryForm` に元からない(閲覧画面にある)ため、今日のページにも出ない |
| FR-010(0件は「まだ絵日記がありません」) | 自分のノートでは `empty` を使わず、`todayDate` によって表紙・今日のページ・裏表紙を持つ。他人のノートは今のまま |
| FR-005〜007、FR-011〜015 | 変えない。`own` はセッションの本人の handle とページの handle の比較だけで決める |

## 既存仕様との関係

| 仕様 | 関係 |
|---|---|
| 001・003・008・022(記入画面・編集画面) | `DiaryEditor` の中身を `DiaryForm` に移す。画面の見た目・文言・振る舞いは変えない。書きかけを書く時点だけを変える(見え方は同じ) |
| 023(ノート) | 日記のページの並び・めくる操作の種類・読み込みとエラーは変えない。開く位置を自分のノートについて読み替える |
| 024(紙の見た目・めくりの動き) | 今日のページの紙は `DiaryPage`。めくりの動きは同じ。写しは白紙 |
| 027(表紙・裏表紙・URL) | 位置の読み替えを今日のページの分だけ広げる。`FrontCover` の日付を省けるようにする(0件の自分のノートだけ)。URL の検証の規則を `page` にも当てはめる |
| 028(表紙へ・裏表紙へ) | `jump()` の行き先・隣の判定を `backIndex()` に合わせる。0件でも今日のページがあれば動く。続けてめくる紙は白紙のまま |

## Project Structure

### Documentation (this feature)

```text
specs/029-my-notebook-today-entry/
├── spec.md              # 仕様(確定)
├── plan.md              # この計画
├── research.md          # Phase 0: 設計上の決定と根拠
├── data-model.md        # Phase 1: 保存するデータはない。画面の状態・書きかけ・URL
├── quickstart.md        # Phase 1: 動作確認の手順
├── contracts/
│   └── ui.md            # Phase 1: 今日のページ・共通の入力部品・ノート・URL の契約(API は変更なし)
├── checklists/
│   └── requirements.md  # 仕様の品質チェック(既存)
└── tasks.md             # Phase 2(/speckit-tasks で作成)
```

### Source Code (repository root)

```text
apps/web/
├── src/
│   ├── styles.css                          # 変更: .notebook__today
│   └── features/
│       ├── diary/
│       │   ├── DiaryForm.tsx               # 新規: DiaryEditor から移した入力・検証・保存・書きかけ(target・heading・onSaved・onDraftError)
│       │   └── DiaryEditor.tsx             # 変更: URL から target を作り DiaryForm を使う薄い部品に
│       ├── notebook/
│       │   ├── TodayPage.tsx               # 新規: 今日のページ(見出し・DiaryForm・保存しました・端末の日付の遅れ)
│       │   ├── Notebook.tsx                # 変更: own、todayDate、今日のページの描画・読み上げ・保存のあとの読み直し・draftError・スワイプの例外
│       │   ├── notebook-state.ts           # 変更: todayDate、hasTodayPage・todayMode・backIndex・openIndex・todaySaved、sheetAt・positionOf・canFlip・jump・jumpLoaded・Sheet
│       │   ├── notebook-url.ts             # 変更: page=today
│       │   ├── input.ts                    # 変更: startsOnTodayControl
│       │   └── Covers.tsx                  # 変更: FrontCover の latestDate を省ける
│       └── social/UserPage.tsx             # 変更: own を渡す。自分のノートの empty をなくす
└── tests/
    ├── notebook-today.test.tsx             # 新規
    ├── notebook-state.test.ts              # 変更(追加)
    ├── notebook-url.test.ts                # 変更(追加)
    ├── notebook-input.test.ts              # 変更(追加)
    ├── diary-editor.test.tsx               # 変更(追加)
    ├── covers.test.tsx                     # 変更(追加)
    └── notebook.test.tsx                   # 変更(025 US4 の置き換え)

e2e/
├── my-notebook-today.spec.ts               # 新規: 029 の受け入れ条件
├── my-notebook.spec.ts                     # 変更: 開く位置・裏表紙・0件(下の表)
├── notebook-covers.spec.ts                 # 変更: 自分のノートの2件
├── notebook-cover-jump.spec.ts             # 変更: 自分のノートの2件
├── toolbar.spec.ts                         # 変更: 自分のノートの1件
├── list-likes.spec.ts                      # 変更: 本人が自分のページを開く手順の1件
└── diary-card-reactions.spec.ts            # 変更: 本人が自分のページを開く回の1件
```

**Structure Decision**: 既存の npm workspaces の構成のまま。変更は `apps/web` だけ。サーバー・共有の型・DDL・マイグレーションは変えない。

## 既存テストの変更(憲章 V)

spec の申し送りどおり、自分のノートについて(本人が自分のページ `/users/<本人>` を開く手順を含む)「開いたときに最新の日記のページ」「最後の日記の次が裏表紙」「0件は『まだ絵日記がありません』」を前提とするテストを洗い出した(research.md §14)。E2E の seed の日記はテストを実行する日の日付ではないため、自分のノートは今日のページで開くようになる。次の既存テストは**期待値を新しい振る舞いに置き換える(削除・無効化・緩和はしない)**。各テストのコメントとコミットメッセージに「029 FR-xxx による仕様変更」と理由を書く。他人のノートで確かめるテストは変えない。

| # | 既存のテスト | 変える内容 | 理由(029) |
|---|---|---|---|
| E1 | `e2e/my-notebook.spec.ts`「has four items in order, opens the latest page, and marks the current screen (US1-1〜US1-4、SC-001)」 | 「自分の日記」と直接 URL で開くと今日のページ(「今日の日記を書く」)が表示され、「前のページ」で 1月3日。ノートの見た目(024)は 1月3日のページで確かめる。ツールバーの印・他人のページの確認は残す | FR-019 |
| E2 | 同「can be chosen and opened with the keyboard only (SC-003)」 | 開くと今日のページ。キーボードだけで開けることの確認は残す | FR-019 |
| E3 | 同「opens the notebook of the user who signed in again, never the previous one (Edge Cases)」 | 開くと今日のページで、「前のページ」で C の 1月7日。A の日記がないことの確認は残す | FR-019 |
| E4 | 同「flips with the buttons, arrow keys and swipes… (US2-1〜US2-4、US2-6)」 | 開くと今日のページ。「前のページ」で 1月3日になってから、今の手順を続ける | FR-019、FR-014 |
| E5 | 同「shows the turning leaf by default (US2-1)」 | 開くと今日のページ。「前のページ」でめくりの枠が出て 1月3日 | FR-019 |
| E6 | 同「keeps the page on reload and when going back (US2-5)」 | 「前のページ」1回で 1月3日(`?date=2026-01-03`)、もう1回で 1月2日。再読み込み・「戻る」の確認は残す | FR-019 |
| E7 | 同「reads every page even when the owner is private (US2-6)」 | 開くと今日のページ。「前のページ」1回のあと 3→2→1 | FR-019 |
| E8 | 同「goes front cover, the diary, back cover for a notebook of one diary (Edge Cases)」 | 1件のノートは 表紙 ⇄ 1月5日 ⇄ 今日のページ ⇄ 裏表紙。開くと今日のページ | FR-014、FR-019 |
| E9 | 同「shows only my pages and no other diary in the responses (US3-1〜US3-3、SC-005、FR-013)」 | 開くと今日のページ。「前のページ」で 1月4日(スクリプトの文字列の表示と非実行の確認)。以降の手順と応答の確認は残す | FR-019 |
| E10 | 同「offers to write when there are no diaries, and opens the entry screen with the keyboard (US4-1、US4-2、SC-003)」 | 0件の自分のノートは今日のページで開き、4つのボタンがあり、「まだ絵日記がありません」「絵日記を書く」はない。キーボードだけで今日のページの文章欄へ移って入力できる | FR-006a(025 FR-010 の置き換え) |
| E11 | 同「shows a failure, not the empty sentence, when the notebook cannot be read (FR-010)」 | 失敗の表示・空の文がないことは残し、今日のページ・表紙がないことの確認を足す(強める) | FR-006a、SC-008 |
| E12 | 同「opens the view screen with edit and delete… (US5-1〜US5-3、FR-009)」 | 開くと今日のページ。1月2日へは「前のページ」2回。削除のあと「自分の日記」→ 今日のページ →「前のページ」で 1月3日 → 1月1日 | FR-019 |
| E13 | 同「has no serious accessibility violations on a page and on the empty notebook, with no sideways scroll at 360px (FR-004、SC-004)」 | 自分のノートは今日のページで開く(今日のページでも axe と横スクロールを確かめる)。0件のノートは今日のページで確かめ、空の文の確認を今日のページの確認に置き換える | FR-019、FR-006a |
| E14 | 同「leaves no diary content or date in the device storage and sends no request to another origin (FR-011〜FR-013)」 | 開くと今日のページ。1月1日へは「前のページ」3回。端末のストレージ・外部への要求の確認は残す | FR-019 |
| E15 | `e2e/notebook-covers.spec.ts`「works the same in my own notebook (FR-024)」 | 開くと今日のページ。「前のページ」で 1月4日、表紙、…。1月4日から「次のページ」で今日のページ、もう1回で裏表紙 | FR-014、FR-019 |
| E16 | 同「shows the same arrows, front cover and back cover in my own notebook from the toolbar (US4-5、FR-024)」 | 開くと今日のページ。ボタンが4つであることは残す。表紙・裏表紙の確認は今日のページを通る手順にする | FR-014、FR-019 |
| E17 | `e2e/notebook-cover-jump.spec.ts`「works in my own notebook opened from the toolbar (US4-1、FR-006)」 | 開くと今日のページ。「表紙へ」→ 表紙、「裏表紙へ」→ 裏表紙(今日のページを越える)の確認にする | FR-016、FR-019 |
| E18 | 同「has no buttons in a notebook with no diaries (US4-3、FR-005)」 | 自分の0件のノートには4つのボタンがあり、今日のページで開く。他人の0件のノートにボタンがないこと(028 FR-005 の他人の部分)は、他人の0件のノートを開く形に置き換えて残す | FR-006a(028 FR-005 の自分のノートの部分の置き換え) |
| E19 | `e2e/toolbar.spec.ts`「never covers the last controls of a long page (US1-3、FR-005、SC-007)」 | 自分のノートは今日のページで開く。今日のページの「保存する」が最後までスクロールしてツールバーに隠れないことを確かめ、「前のページ」で 10月22日の「コメントを見る」も確かめる | FR-019 |
| E20 | `e2e/list-likes.spec.ts`「a list like marks new reactions for the owner, and only the view screen clears it (US1-5、FR-006)」(本人が `/users/<owner>` を開く手順) | 本人の自分のノートは今日のページで開く。「前のページ」で seed の日付のページにしてから、`いちらんで みる にっき`・「いいね」のボタンがないこと・「コメントを見る」の確認を続ける。未読の印・閲覧画面での既読化の確認は残す | FR-019(監査 H2) |
| E21 | `e2e/diary-card-reactions.spec.ts`「shows a non-interactive like count before the link on the user page, favorites and new reactions (US3-1〜5)」(`/users/<owner>` の回) | `/users/<owner>` の回だけ、開いたあと「前のページ」で seed の日付のページにしてから、件数・「コメントを見る 1」・ボタンがないこと・並びの確認を続ける。お気に入り・新しい反応の回は変えない | FR-019(監査 H2) |
| E22 | `e2e/diary-author-icon.spec.ts`「shows the changed and the deleted avatar on the user page without reloading the document (US2-1〜3)」(`user page` の組。`view screen` の組は変えない) | `/users/<自分>` を開いたあと「前のページ」で seed の日付(`DATE`、2026-11-25)の日記のページへ移り、URL が `?date=2026-11-25` になったことを待ってから、今の確認(見出しのアイコンの色・変更・削除、文書を読み直さないこと)を続ける。プロフィール画面から「戻る」で帰る先は `?date=2026-11-25`(めくりで URL を `replace` で書き換えるため)なので、戻ったあとの手順は変えない | FR-019(実装中に Implementer が発見。Spec Lead の判断で追加) |
| U1 | `apps/web/tests/notebook.test.tsx`「shows the sentence and a link to write, with no flipping buttons (US4-1, FR-010)」 | 0件の自分のノートは、ノートの領域・4つのボタン・今日のページ(「今日の日記を書く」)を表示し、空の文と「絵日記を書く」がない | FR-006a |
| U2 | 同「moves to the entry screen when the link is chosen (US4-2)」 | リンクはなくなるため、0件の自分のノートの今日のページで保存すると、表紙・今日の日記のページ・今日のページ(編集)・裏表紙になることを確かめる(US4-5) | FR-006a、FR-010 |
| U3 | 同「shows the error, not the empty sentence or the write link, when reading fails (FR-010、憲章 VIII)」 | 確認は残し、今日のページの見出しがないことを足す(強める) | FR-006a |

- `apps/web/tests/diary-editor.test.tsx` の既存のテストは、`DiaryForm` への移動のあとも**変えずに**通ることを確かめる。入力前に書きかけを書かない変更で既存の期待値が変わるテストが見つかった場合は、実装を止めて plan に追記してから進める(緩めない)。
- `notebook-state.test.ts`・`notebook-url.test.ts`・`covers.test.tsx`・`notebook-covers.test.tsx`・`social.test.tsx` の既存のテストは、他人のノート・引数を省いた呼び出しのため変わらない。

### 実装中に見つかった、一覧にない既存テストの失敗(Implementer の報告)

- `e2e/diary-author-icon.spec.ts` の「US2: one’s own icon follows the profile」の `user page` の組(行 186)が、029 FR-019(今日の日記がない日は今日のページで開く)により失敗した。E20・E21 と同じ種類の漏れ(本人が自分のページを開き、seed の日記のページを前提にする)。
- **対応**: 上の一覧に **E22** として加えた(Spec Lead の判断、Solution Architect が追記)。期待値は緩めず、「前のページ」で seed の日付へ移す手順を足すだけにする。一覧は 25件。
- 洗い出しの見直し: `e2e/` で `/users/<…>` を開く箇所を改めて洗い、本人が自分のページを開くものは E1〜E22 で全部であることを確かめた(ほかは閲覧者として他人のページを開く)。ただし Chromium 以外のプロジェクト(WebKit・Firefox・mobile-360)だけで動くテストは未実行のため、残りの e2e で一覧にない失敗が出た場合は、今回と同じく止めて報告する。

## Complexity Tracking

違反なし。
