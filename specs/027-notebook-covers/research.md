# Research: 日記帳(ノート)に表紙と裏表紙を付け、めくる操作を矢印にする

spec に [NEEDS CLARIFICATION] は残っていない。以下は、spec が計画に任せた点と、既存のコード(023 `Notebook.tsx`・`notebook-state.ts`、024 のリングとめくりの枠、025 の自分のノート)に合わせるための設計上の決定。

## §1 表紙・裏表紙の部品を1つにする

- **Decision**: `apps/web/src/features/notebook/Covers.tsx` に `FrontCover({ owner, latestDate, avatarVersion })` と `BackCover()` を作る。どちらも板(`div.cover-board`)を返し、リンク・ボタンを含まない。「みんなの日記」では `FrontCover` を `<Link className="notebook-cover">` で包み、ノートの中では `.notebook__page` の中に置く。めくりの枠の写しにも同じ部品を使う。
- **Rationale**: spec Key Entities で「一覧とノートの中の両方で同じ見た目」と決めている。見た目とラベルの構成を1箇所で定義する(憲章 VII)。部品にリンクを含めないことで、ノートの中・めくる紙の写しでは操作できない要素にできる(T8)。
- **Alternatives considered**: 一覧の表紙(`FeedPage`)とノートの表紙を別々に書く案は、同じ知識(ラベルに載せる3つの情報、見た目)の重複になるため不採用。

## §2 表紙・裏表紙の形と大きさ

- **Decision**:
  - 板: 縦横比 3:4、角の丸み 0.5rem(紙と同じ)。板の縁は 2px の濃い青(`#3d5b82`)。紙より厚く見せるため、縁の内側に 1px の明るい線(`inset` の影)を入れる。
  - 紙の束: 表紙の後ろに、`.diary-page` と同じ「右下へずれた紙2枚」の `box-shadow`(紙の色 `--page-paper` と縁 `--page-edge`)を付ける。裏表紙は束の一番下の板なので、紙の束は描かず、影だけを付ける。
  - リングと綴じ穴: `.diary-page::before` と同じ規則(024 の `notebook-ring.svg` を `space` で縦に並べる、左端から `--ring-overhang` だけ外へ出す)を `.cover-board::before` にも当てる。
  - ラベル(題箋): 板の上から 1/4 ほどの位置に、板の幅の 70%(最大 18rem)の生成りの長方形。二重の細い線の枠(`border: 3px double`)。中にプロフィール画像(既存の `AuthorIcon`)、「〇〇さんのノート」、「最新 2026年1月5日」。
  - 一覧(みんなの日記): `grid-template-columns: repeat(auto-fill, minmax(min(9.5rem, 100%), 1fr))`、各表紙の最大幅 15rem。360px では2列。ニックネームは2行まで表示し、それより長いときは `line-clamp` で省略する(DOM の文字は全体を残すため、読み上げの名前はニックネーム全体になる。spec Edge Cases)。
  - ノートの中: 表紙・裏表紙の外側の余白と最大幅を `.diary-page` と同じにする(リングの位置・ページとの重なりが合うように)。
- **Rationale**: spec Clarifications の (1)〜(4)(厚い板、同じリング、紙の束、ラベル)を、024 と同じ CSS の技法と値で作る。リングの値(`--ring-pitch` など)は `.diary-page` で定義しているため、その宣言のセレクターを `.diary-page, .cover-board` にして定義の場所を1つに保つ(憲章 VII)。縦横比 3:4 は一般的なノート(B5 は約 1:1.41)より少し横に広いが、画面の中で縦に長くなりすぎないようにした。
- **Alternatives considered**:
  - 板を画像(PNG・SVG の1枚絵)にする案: 大きさに合わせた拡大で粗くなる、ダークモードの対応が増える、配信する資源が増えるため不採用。
  - ノートの中の表紙の高さを、直前に表示していたページの高さに合わせる案: 高さを測る処理が増え、表紙の形がページごとに変わるため不採用。めくりの枠は 024 と同じく「今の紙(表紙)の矩形」で測るため、高さが違っても枠で切り取られる。

## §3 色(ライト・ダーク共通の固定の色)

- **Decision**: 板 `#4f74a0`、板の縁 `#3d5b82`、ラベルの背景 `#fffdf3`、ラベルの文字 `#222222`。ライト・ダークで同じ。
- **Rationale**: WCAG のコントラスト比の計算:

  | 組み合わせ | 比 | 基準 |
  |---|---|---|
  | 板 `#4f74a0` / ライトの背景 `--bg #fbf8f1` | 4.56 | 3:1 以上(FR-007a) |
  | 板 `#4f74a0` / ダークの背景 `--bg #1d1a16` | 3.58 | 3:1 以上(FR-007a) |
  | 板 `#4f74a0` / 紙 `#e6e6e6` | 3.88 | 紙と見分けられる(FR-001) |
  | ラベルの文字 `#222222` / ラベルの背景 `#fffdf3` | 15.6 | 4.5:1 以上(FR-007a) |
  | ラベルの背景 `#fffdf3` / 板 `#4f74a0` | 4.75 | ラベルが板の上で見分けられる |

  ライトとダークの両方の背景で 3:1 を満たすには、相対輝度が約 0.133〜0.28 の中間の明るさの色が必要で、`#4f74a0` はその範囲(0.166)にある。024 で紙の色を両方のモードで固定したのと同じ考え方で、表紙の色も固定にする。
- **Alternatives considered**: テーマ色(`--accent`)を板に使う案は、ダークモードで `#f08a68` になり紙との区別・ラベルのコントラストを別々に確かめる必要が出るため不採用。濃い紺(`#2f4a6d`)はダークの背景との比が 1.9 で FR-007a を満たさないため不採用。

## §4 ノートの位置: `index` の両端を表紙・裏表紙と読み替える

- **Decision**: `NotebookState` の型は変えない(`latestDate` を除く。§7)。位置の意味を次のようにする。

  | `index` | その側の端の状態 | 表示 |
  |---|---|---|
  | `-1` | `older === 'end'` | **表紙** |
  | `-1` | `more`・`loading`・`failed`・`gone` | 仮のページ(今と同じ) |
  | `0`〜`items.length - 1` | — | 日記のページ |
  | `items.length` | `newer === 'end'` | **裏表紙** |
  | `items.length` | それ以外 | 仮のページ(今と同じ) |

  - `canFlip(s, 'prev') = s.index > -1`、`canFlip(s, 'next') = s.index < s.items.length`(本当の端の特別扱いがなくなる)。
  - `isFirst`/`isLast` を取り除き、`frontCover(s)`(`index === -1 && older === 'end'`)と `backCover(s)`(`index === items.length && newer === 'end'`)を加える。
  - `loaded(s, 'older', added, hasMore)`: 仮のページ(`index === -1`)にいて `added` が空なら `index` を `-1` のままにする(端が確認されれば表紙になる)。`added` があれば、今と同じく隣の日記(`added.length - 1`)へ。
  - `loaded(s, 'newer', added, hasMore)`: `index` は変えない(仮のページにいて `added` が空なら、そのまま裏表紙になる。`added` があれば、`index` の位置に最初の新しい日記が来る)。
  - `items.length === 0` のときは、今と同じく部品が「まだ絵日記がありません」を表示し、表紙・裏表紙を描かない(FR-019)。
- **Rationale**: 表紙・裏表紙はちょうど「仮のページ」と同じ位置(読み込んだ範囲の外側の1つ)にあり、違いは「その側にもう日記がないと確認できたか」だけである。端の状態(`Edge`)は 023 でサーバーの `hasOlder`/`hasNewer` だけから `end` になるため、`end` を条件にすれば「確認できたときだけ表示する」(FR-015、憲章 VIII)が型の上で保証される。新しい位置の種類(`kind: 'cover'` など)を足すより変更が小さい(憲章 VI)。
- **023 からの振る舞いの変更**: 今は、古い側の仮のページで読み込みが終わり古い日記がなかったとき、最初の日記のページへ戻していた。本計画では、その位置の表紙を出す。利用者は最初のページより前へめくろうとしていたため、FR-011 の結果(表紙)と一致する。新しい側も同じ。`notebook-state.test.ts` の該当テストの期待値を変える(tasks.md の記録)。
- **Alternatives considered**: `NotebookState` に `cover: 'front' | 'back' | null` を足す案は、`index` との組み合わせに不正な状態(`cover: 'front'` かつ `index = 3` など)ができるため不採用。

## §5 めくる動き(024 の枠を表紙・裏表紙に広げる)

- **Decision**: `Turn` の `from`・`leaf` の型を `Sheet = NotebookItem | 'front' | 'back' | 'blank'` にする。
  - `sheetAt(s, index)`: 日記・`'front'`(表紙)・`'back'`(裏表紙)・`null`(仮のページ)。
  - `flip()`: 出ていく紙 `from = sheetAt(s, s.index)` が `null`(仮のページ)なら、今と同じく動きを作らない。「次」は `leaf = from`。「前」は `leaf = sheetAt(新しい index) ?? 'blank'`。
  - `turnLayers()`: 「次」は `{ under: null, leaf }`、「前」は `{ under: from, leaf }`(今と同じ規則。型だけが広がる)。

  | めくり | 動かない層(下に見えるもの) | `under` | `leaf`(回る紙) | 回り方 |
  |---|---|---|---|---|
  | 最初のページ → 表紙(前) | 表紙 | 最初のページ | 表紙 | 左から返ってきて重なる(`-90deg → 0`) |
  | 表紙 → 最初のページ(次) | 最初のページ | — | 表紙 | 左へ返る(`0 → -90deg`) |
  | 最後のページ → 裏表紙(次) | 裏表紙 | — | 最後のページ | 左へ返る |
  | 裏表紙 → 最後のページ(前) | 最後のページ | 裏表紙 | 最後のページ | 左から返ってきて重なる |

  - めくりの枠の大きさは、024 と同じくめくり始めに「今の紙」を測る。測る対象のセレクターに `.notebook__page .cover-board` を加える。
  - 枠の中の表紙・裏表紙の写しには、リング(`::before`)と紙の束(`box-shadow`)を付けない(024 の `.notebook__turn .diary-page` と同じ規則を `.cover-board` にも当てる)。回転の軸は `--ring-axis`(表紙もリングの値を共有するため同じ)。
  - 動きを減らす設定では、今と同じく紙を作らない(`flip(…, reducedMotion)`)。CSS でも `.notebook__turn` を表示しない。
- **Rationale**: spec FR-016 が 024 と同じ形の動きを求めている。024 の `turnLayers()` の規則(「次」は出ていく紙を回す、「前」は出ていく紙を下に敷き入ってくる紙を回して重ねる)は、紙を表紙・裏表紙に置き換えても FR-016 の4つの動きにそのまま一致する。
- **Alternatives considered**: 表紙を開く・閉じる専用の動き(板全体が回る)を作る案は、spec のスコープ外(表紙から開くときの動き)で、FR-016 の「024 と同じ形」に反するため不採用。

## §6 URL の形

- **Decision**: `/users/:handle?cover=front`(表紙)、`/users/:handle?cover=back`(裏表紙)。日記のページは今と同じ `?date=YYYY-MM-DD`、指定なしは最新のページ。
  - 解釈は `notebook-url.ts` の `parseNotebookLocation(params: URLSearchParams)` に置く。戻り値は `{ kind: 'latest' } | { kind: 'date'; date } | { kind: 'front' } | { kind: 'back' } | { kind: 'invalid' }`。
  - `invalid`: `cover` が `front`/`back` 以外、`cover` が2つ以上、`cover` と `date` の両方、`date` が2つ以上、`date` が `diaryDateSchema` を満たさない。`invalid` のときは API を呼ばず、今の「このページは開けません。日記がないか、閲覧できません。」と「最新のページを開く」を表示する(023 FR-017)。
  - 書き出しは `locationQuery(position)`: 日記 → `{ date }`、表紙 → `{ cover: 'front' }`、裏表紙 → `{ cover: 'back' }`、仮のページ → 書かない。今と同じく `replace: true`(めくるたびに履歴を増やさない)。
  - 026 の「自分が書いた URL の反映か、外からの変更か」の判定(`consumeOwnWrite`)は、`date` の文字列の代わりに `locationQuery` を文字列にしたもの(`date=2026-01-01`、`cover=front`)で行う。
  - 開くとき:

    | URL | 要求 | 開いた直後の位置 |
    |---|---|---|
    | 指定なし | `?limit=10`(今と同じ) | 最新のページ |
    | `date=D` | `?date=D&limit=10`(今と同じ) | D のページ |
    | `cover=front` | `?start=oldest&limit=10`(追加) | 表紙(`index = -1`。応答の `hasOlder` は常に `false`) |
    | `cover=back` | `?limit=10` | 裏表紙(`index = items.length`。指定なしの応答の `hasNewer` は常に `false`) |

    いずれも日記が0件なら、今と同じ「まだ絵日記がありません」(FR-019)。所有者を閲覧できなければ今と同じ 404 の文。
- **Rationale**: 値を `front`/`back` の2つに限るため検証が単純で(憲章 I)、`date` と別のキーにすることで「日付か表紙か」を型で区別できる。日本語の値・数値の位置(`page=0` など)は、日記の数が変わると意味が変わるため避けた。
- **Alternatives considered**: `?date=cover` のように `date` に特別な値を入れる案は、日付の検証と混ざるため不採用。パス(`/users/:handle/cover`)にする案は、ルートの追加と 026 の URL の書き戻しの変更が大きくなるため不採用。

## §7 API: `start=oldest` と `latestDate`

- **Decision**: `GET /api/v1/users/:handle/notebook` に次を加える(contracts/api.md)。
  - クエリ `start`: 値は `oldest` だけ(`z.literal('oldest')`)。最も古い日記から `limit` 件を古い順に返す。`hasOlder` は `false`、`hasNewer` は返した最後の日記より新しい閲覧できる日記があるか。`date`・`before`・`after` との同時指定と複数指定は 422(`assertSinglePointer` の対象に `start` を加える)。
  - 応答 `latestDate: string | null`: 閲覧者が閲覧できるその人の日記のうち最新の `diary_date`。0件なら `null`。すべての読み方の応答に付ける。同じトランザクション(`repeatable read`)の中で、`readSlice` と同じ `where` で `max(diary_date)` を読む。
- **Rationale**:
  - `?cover=front` で開くには、最も古い側のまとまりが必要。今の `after=D` は「D より新しい」なので、最も古い日記を含められない。架空の日付(`after=0001-01-01`)を使う案は、日付の検証の範囲に依存するため避けた。
  - 表紙のラベルの「最新の日記の日付」は、`?date=` や `?cover=front` で開いたときには読み込んだ範囲に入っていないことがある。応答に毎回付けると、画面は最後に受け取った値を使えばよく、追加の要求・読み込み中の表示が要らない(憲章 VI)。
  - 閲覧できる範囲(FR-026): `latestDate` は「みんなの日記」の表紙(023 `GET /feed/notebooks` の `latestDate`)ですでに閲覧者に見える値で、同じ閲覧条件(`viewableOwnerCondition`)で読むため、新しく分かることはない。本人のノートでは、本人のすべての日記の最新になる(本人は自分の日記をすべて閲覧できる)。
  - 性能: `diaries` の `(user_id, diary_date)` の一意制約の索引で `max()` を読めるため、1回の索引の読み取りで済む。
- **Alternatives considered**:
  - 表紙を表示するときだけ `?limit=1` で最新の日記を別に読む案: 表紙のラベルに読み込み中・失敗の表示が要り(憲章 VIII)、要求も増えるため不採用。
  - `UserPage` が `GET /feed/notebooks` から最新の日付を探す案: 一覧は本人・閲覧できない人を含まず、ページ送りもあるため不採用。
  - `latestDate` を `start` を使ったときだけ返す案: `?date=` で開いたときに不足するため不採用。

## §8 矢印のボタン

- **Decision**:
  - `Notebook` の中で、`nav.notebook__controls`(`aria-label="ページをめくる"`)を `.notebook__stage` の**前**に置く。`UserPage` では、相手の見出し(`header.user-header`)の次がノートなので、ボタンの行は「見出しとページの間」になる(FR-023)。
  - 行は `display: flex; justify-content: space-between`。左端に「前のページ」、右端に「次のページ」。間に何も置かない(「最初のページです」などの文字を取り除く)。
  - ボタン: `<button type="button" aria-label="前のページ" data-notebook-flip>`、中は `icons.tsx` の `ArrowLeftIcon`/`ArrowRightIcon`(`aria-hidden="true"`・`focusable="false"` の SVG、`currentColor`)。大きさ 2.75rem(44px)以上、丸い枠(`border: 2px solid currentColor`)。
  - 使えない状態: `disabled` 属性(読み上げで「使用不可」)、見た目は枠を点線にして(`border-style: dashed`)、不透明度 0.4。色だけに頼らない(FR-021)。
  - フォーカス: 既存の `:focus-visible` の輪郭(`outline: 3px solid var(--accent)`)。
  - ボタンの行はページの紙・表紙・裏表紙の外にあるため、めくりの枠(`.notebook__stage` の中)と重ならない(FR-022)。
  - 押したボタンが使えない状態になったときに反対側のボタンへフォーカスを移す処理(023 監査 L1)は残す。
- **Rationale**: 人間の回答 Q1(A)と FR-020〜FR-023。`aria-label` は WCAG 2.5.3(見えている文字がないボタンなので、名前は自由に付けられる)と 1.1.1 を満たす。SVG にすると、書体によって矢印の大きさ・位置が変わらない。
- **Alternatives considered**: 文字の「←」「→」を使う案は、手書き風の書体(Klee One)や端末の書体で形・幅が変わるため不採用。

## §9 依存

- **Decision**: 依存を追加しない。
- **Rationale**: 表紙は CSS と既存の SVG、状態は既存の React の state、URL は既存の React Router、API は既存の Hono・Drizzle・Zod で足りる。

## §10 ADR

- **Decision**: ADR は作らない。
- **Rationale**: 憲章の ADR の対象(技術スタック・実行時依存の選定、保存形式・データ構造の決定、セキュリティに関わる設計判断、憲章からの逸脱)に当たらない。API のクエリ `start` と応答 `latestDate` は、ADR-0022(ノートのページの API)が決めた「同じ閲覧条件・同じ検証・同じトランザクション」の範囲で読み方を1つ加えるだけで、保存形式は変わらない。

## §11 既存テストへの影響の洗い出し

本仕様で振る舞いが変わるため、期待値を置き換えるテスト(緩めない。理由は tasks.md の「既存テストの変更の記録」とテストのコメント・コミットメッセージに書く):

| ファイル | 対象 | 変わる理由 |
|---|---|---|
| `apps/web/tests/notebook-state.test.ts` | `isFirst`/`isLast` のテスト、`loaded` で仮のページから端が確認されたときに隣のページへ戻るテスト、`canFlip` の端 | FR-011〜FR-014(端は表紙・裏表紙)、research.md §4 |
| `apps/web/tests/notebook.test.tsx` | 端でボタンが使えないこと・「最初のページです」「最後のページです」(023 US2-3・US2-4、FR-009)、1件のノートで両方使えないこと、読み上げの「最初のページです」、端で押したボタンのフォーカスの移動(監査 L1)、ボタンの名前の取得(文字 → `aria-label`) | FR-011〜FR-014、FR-018、FR-020 |
| `apps/web/tests/notebook-covers.test.tsx` | 表紙の構成(リンクの文字は変えない) | FR-001、FR-003(ラベルの中に移る) |
| `apps/server/tests/integration/notebook-pages.test.ts` | 応答を `toEqual({ items, hasOlder, hasNewer })` で比べるもの | 応答に `latestDate` が加わる(contracts/api.md) |
| `e2e/notebook.spec.ts` | US2-1〜US2-6 の端の確認、仮のページの失敗の確認の「最初のページです」 | FR-011〜FR-014、FR-020 |
| `e2e/my-notebook.spec.ts` | 025 US2-2・US2-3 の端、1件のノートで両方のボタンが使えないこと | 同上(FR-024) |
| `e2e/notebook-look.spec.ts` | (C12) 表紙にリングが付かない | FR-001(024 FR-009 の置き換え) |
| `e2e/toolbar.spec.ts` | 相手のページで「ページの末尾の『前のページ』」がツールバーに隠れないことの確認(014) | FR-023 でボタンがページの上へ移り、ページの末尾の操作ではなくなる。末尾の操作(いいね・「コメントを見る」の行)で同じ性質を確かめる形に置き換える |

`apps/server/tests/perf/notebook.perf.test.ts`・`e2e/accessibility.spec.ts`・`e2e/performance.spec.ts` は、ボタンを名前(`getByRole('button', { name: '次のページ' })`)で探している箇所がそのまま通る想定。`aria-label` で同じ名前を保つため、変更は不要の見込み(実装で失敗した場合は不具合として扱う)。
