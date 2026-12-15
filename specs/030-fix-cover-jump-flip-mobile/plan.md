# Implementation Plan: 表紙・裏表紙へ一度にめくるときに、めくれる紙がノートの上部にしか表示されない不具合の修正

**Branch**: `030-fix-cover-jump-flip-mobile` | **Date**: 2026-12-16 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/030-fix-cover-jump-flip-mobile/spec.md`

## Summary

**原因**(research.md §1): 「表紙へ」「裏表紙へ」で端がまだ確認できていないとき(日記が 11件以上あれば、ほぼ必ず)、`jump()` は表示位置を端の**仮のページ**(「ページを読み込んでいます」)に移すと同時に、続けてめくる動きを始める。めくりの枠は動き始めの描画で「動かない層の紙」を測って大きさを決めるが、紙が見つからないので**仮のページの `<p>`(高さ約 100px)を測る**。白紙は枠いっぱい(`height: 100%`)なので、めくれる紙はどれもノートの上の約 100px にしか描かれない。さらに、端の読み込みが動きの途中で終わって表紙・裏表紙が現れても、枠は測り直されないので、表紙の下の部分が覆われずに見える。原因は画面幅によらないが、紙が縦に長いスマートフォンで目立つ。028 の e2e は日記がちょうど 10件(最初の読み込みで端が確認済み)のノートで動きの見た目を確かめていたため、この経路を通らなかった。

**修正**(research.md §2、contracts/ui.md):

- めくりの枠の大きさを「ノートのページの領域」に合わせる規則を、`Notebook.tsx` の1つの測定関数にまとめる。
  1. 動かない層に紙(日記のページ・表紙・裏表紙)があれば、その紙の外枠(今と同じ。1枚のめくりは変わらない)。
  2. 動かない層が仮のページなら、めくる操作の直前に測った**出ていく紙の外枠**。
- 動きの途中で動かない層の紙が変わったら(読み込みが終わって表紙・裏表紙が現れた)、同じ規則で**測り直す**。動き(`turn.seq`・要素の `key`)はやり直さない。
- 動きの間だけ、`.notebook__stage` の `min-height` を枠の下端に合わせ、枠がノートの領域の外にはみ出さないようにする。
- 状態の関数(`notebook-state.ts`)、CSS の動き(形・枚数・間隔・長さ)、読み込み・URL・読み上げ・データは変えない。

## Technical Context

**Language/Version**: TypeScript 6.0(strict)、CSS(既存と同じ)

**Primary Dependencies**: 既存の React 19、Vite 8(`apps/web`)。追加なし(research.md §4)

**Storage**: なし(DDL・API・保存形式・端末のストレージの変更なし)

**Testing**:
- Vitest(jsdom): `apps/web/tests/notebook.test.tsx` に 030 の `describe` を追加(`getBoundingClientRect` を要素のクラスごとに差し替え、枠の `style`・測り直し・ステージの `min-height` を確かめる)
- Playwright: `e2e/notebook-cover-jump.spec.ts` に 030 の `describe` を追加(日記 30件のノート、幅360px・768px・1280px・拡大200%、Chromium と WebKit。端の応答を `page.route` で止めて、動きの途中に届く・届かないの両方)。1枚のめくりの回帰は同じファイルに追加
- 既存の `e2e/notebook-cover-jump.spec.ts`(028)、`e2e/notebook-look.spec.ts`・`notebook-covers.spec.ts`・`notebook.spec.ts`・`my-notebook.spec.ts`(024・027・023・025)、`apps/web/tests/notebook*.test.*` は変更せず、すべて成功すること(SC-004、SC-005)

**Target Platform**: Chrome、Edge、Firefox、Safari の最新安定版。幅 360px 以上。iPhone の Safari 相当として Playwright の WebKit を幅360px で使う

**Project Type**: Web アプリ(npm workspaces)。本修正は `apps/web` だけ

**Performance Goals**: 動きの長さは 028 のまま(760ms、1秒以内)。測定は動き始めと、動きの途中で紙が変わったときだけ(1回の動きで最大 2〜3 回の `getBoundingClientRect`)

**Constraints**: 枠は矢印の行・相手の見出し・いいね・コメントの行・共通のメニュー・下部ツールバーに重ならない(024 FR-020、C24)。横スクロールを起こさない

**Scale/Scope**: 変更するファイルは `Notebook.tsx`(測定と枠・ステージの style)と、テスト2ファイル

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| 原則 | 判定 | 根拠 |
| --- | --- | --- |
| I. セキュリティ最優先 | ✅ | 外から入る値・表示する内容・CSP・依存の変更なし。下の「扱うデータ・想定される脅威・対策」を参照 |
| II. サーバー保存とデータの最小化 | ✅ | 保存・読み込むデータは変えない。紙の大きさを合わせるために、表示しない日記を読まない(spec FR-007)。ref に持つのは数値の矩形だけ |
| III. プライバシー保護 | ✅ | 外部への送信・ログ・アナリティクスなし。めくれる白紙に日記の内容を描かない(028 FR-009 のまま) |
| IV. データの保全と可搬性 | ✅ | 保存形式・入力の保護に関係しない |
| V. テスト駆動開発 | ✅ | 不具合を再現して失敗する e2e(30件・360px・Chromium/WebKit)と jsdom のテストを、実装より先に書く(tasks.md)。既存テストの削除・期待値の緩和はしない |
| VI. シンプルさ | ✅ | 状態の関数・CSS の動きは変えず、枠の測り方の規則を1つ足すだけ。`ResizeObserver`・新しい依存・設定項目は加えない(research.md §2) |
| VII. DRY | ✅ | 紙の外枠の測り方を1つの関数にし、動き始め・測り直し・出ていく紙の3か所で使う。表紙の縦横比を JS で計算し直さない(CSS の `aspect-ratio` が唯一の定義) |
| VIII. 明示的なエラー処理 | ✅ | エラーの扱いは変えない。測る対象がないときは今と同じく測らない(枠は大きさ 0 で、動きの終わりで片付く。024 のまま) |
| Web プラットフォーム要件 | ✅ | 360px〜デスクトップ、拡大200% で確かめる。キーボード・読み上げは変えない |
| 品質ゲート・ADR | ✅ | `npm run verify` を通して push する。技術スタック・依存・保存形式・セキュリティの判断がないので ADR は不要 |

Phase 1 の設計後に再確認: 違反なし。Complexity Tracking は空。

## 扱うデータ・想定される脅威・対策(憲章 I)

| 扱うデータ | 説明 |
| --- | --- |
| 画面の中の矩形 | めくりの枠・紙の外枠の位置と大きさ(数値)。保存・送信しない |
| 日記の内容 | 今と同じく、表示中の日記と、028 の「出ていく紙」「表紙・裏表紙」の写しだけ。途中の白紙には描かない。新しく読む日記はない |

| 想定される脅威 | 対策 |
| --- | --- |
| 紙の大きさを合わせるために、表示しない日記を読み込む・途中の紙に日記の内容を描く(データの最小化・閲覧範囲の逸脱) | 読み込みは変えない(`jump()`・`jumpRead()` は 028 のまま)。測るのは画面に描かれている要素の矩形だけ。白紙の要素に内容を入れない(e2e で白紙の `textContent` が空、`article`・`img` などを含まないことを 028 のテストで引き続き確かめる) |
| 枠がノートの領域の外(相手の見出し・いいね・コメントの行・下部ツールバー)に重なり、操作を隠す・誤操作を誘う | 規則 1 は 024 と同じ紙の外枠。規則 2 は出ていく紙の外枠で、ステージの `min-height` を枠の下端に合わせてステージの外に出さない。枠は `pointer-events: none`・`inert`・`aria-hidden`(024 のまま)。e2e で各要素と交わらないことを確かめる(D9) |
| 測った矩形・日記の内容が、ログ・外部へ出る | 矩形は state と ref にだけ持つ。ログ出力・外部への送信を追加しない。028 の e2e(外部への要求・CSP 違反がない)を引き続き通す |
| 依存の脆弱性 | 依存を追加しない。`npm audit` を品質ゲートで通す |

## Project Structure

### Documentation (this feature)

```text
specs/030-fix-cover-jump-flip-mobile/
├── spec.md
├── plan.md              # このファイル
├── research.md          # 原因(§1)と枠の大きさの決め方(§2)、テストの方針(§3)
├── data-model.md        # 画面の状態の変更(保存するデータの変更なし)
├── quickstart.md        # 確認手順(手動の再現手順を含む)
├── contracts/
│   └── ui.md            # めくりの枠の契約 D1〜D9
├── checklists/
│   └── requirements.md
└── tasks.md             # /speckit-tasks の出力
```

### Source Code (repository root)

```text
apps/web/
├── src/features/notebook/
│   └── Notebook.tsx              # 変更: 紙の外枠の測定関数、出ていく紙の外枠の ref、枠の測り直し、ステージの min-height
└── tests/
    └── notebook.test.tsx         # 追加: 030 の describe(jsdom)

e2e/
└── notebook-cover-jump.spec.ts   # 追加: 030 の describe(30件のノート、360px ほか、Chromium・WebKit)
```

変更しないもの: `notebook-state.ts`、`styles.css`(動きの定義・白紙の見た目)、サーバー、`packages/shared`。

**Structure Decision**: 既存の `apps/web` の構成のまま。不具合は `Notebook.tsx` の枠の測定にあり、状態の関数と CSS は正しく動いているため、修正を `Notebook.tsx` に閉じる。

## 実装の要点(tasks.md の前提)

1. **測定関数**: `measurePaper(stage)` のような関数を `Notebook.tsx` に置く。対象は `.notebook__page .diary-page, .notebook__page .cover-board`、なければ `null` を返す(仮のページの測定は呼び出し側の最後の手段として別に行う)。値はステージからの相対の `{ top, left, width, height }`。
2. **出ていく紙**: `turn()`・`jumpTo()` で `update`/`setState` を呼ぶ直前に `measurePaper()` を `outgoingBoxRef` に入れる(左右の矢印キー・スワイプも `turn()` を通る)。
3. **枠の測定**: 今の `useLayoutEffect` を、依存に「動かない層の紙の識別子」(表示中の紙の `key`。仮のページなら `'placeholder'`)を加えたものにする。`turn` がある間に、`measurePaper() ?? outgoingBoxRef.current ?? 仮のページの外枠` を `frame` に入れる。`seq` が同じなら枠の `key` は変わらない。
4. **ステージ**: `state.turn` があり `frame.seq === state.turn.seq` のとき、`.notebook__stage` に `style={{ minHeight: top + height }}` を付ける。
5. **CSS**: 変更しない(白紙はすでに `height: 100%`、下に敷く紙は `inset: 0`)。

## Complexity Tracking

違反なし。
