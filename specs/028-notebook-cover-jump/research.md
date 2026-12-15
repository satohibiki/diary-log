# Research: ノートの表紙・裏表紙へ一度にめくるボタン

spec に [NEEDS CLARIFICATION] は残っていない。以下は、spec が計画に任せた点(紙の枚数・間隔・動きの曲線・記号の形)と、既存のコード(027 の `Notebook.tsx`・`notebook-state.ts`・`notebook-url.ts`、024 のめくりの枠、サーバーの `GET /users/:handle/notebook`)に合わせるための設計上の決定。

## §1 表紙・裏表紙へ移る位置の決め方(状態の規則)

- **Decision**: `notebook-state.ts` に、副作用のない `jump(s, target, reducedMotion)` を加える。`target` は `'front' | 'back'`。027 の位置の読み替え(`index` の `-1` = 古い側の端、`items.length` = 新しい側の端。その側が `end` なら表紙・裏表紙、そうでなければ仮のページ)をそのまま使い、`index` を一度に端へ移す。

  | 条件(`target = 'front'` の場合。`'back'` は左右を入れ替える) | 結果 |
  |---|---|
  | 表紙を表示中(`frontCover(s)`) | 何もしない(ボタンは disabled。FR-004) |
  | `older === 'end'` かつ `index === 0`(表紙が隣) | `flip(s, 'prev', …)` と同じ(1枚のめくり。FR-008) |
  | `older === 'end'`(間に紙がある) | `index = -1`(表紙)。動きは続けてめくる動き(§3) |
  | `older` が `end` 以外(古い側にまだ読んでいない日記がある、または読み込み中・失敗・閲覧不可) | `index = -1`(古い側の仮のページ)、`older = 'loading'`、`jumping = 'older'`。部品が古い側の端を読む(§2)。動きは続けてめくる動き(最後の紙は白紙) |
  | すでに同じ向きを読み込み中(`jumping === 'older'` かつ `older === 'loading'`) | 何もしない(短い間に何度も押したとき。spec Edge Cases) |

- **Rationale**:
  - 表紙・裏表紙は「その側の端が `end` と確認できたときだけ」表示する(027 FR-015、research.md 027 §4)。この規則をそのまま使えば、本仕様の FR-014 も型の上で守られる。新しい位置の種類を足さない(憲章 VI)。
  - 読み込みが要るときは、027 で「前」にめくって仮のページに入ったときと同じ見せ方(仮のページの「ページを読み込んでいます」、失敗なら「再試行」)になる。読み込み中・失敗を表紙として見せない(憲章 VIII、FR-015)。
- **Alternatives considered**:
  - 今の表示のまま(日記のページを出したまま)読み込み、終わってから動かす案: 読み込み中・失敗・再試行を出す場所を新しく作る必要があり、027 の仮のページと二重になるため不採用。
  - `NotebookState` に `cover: 'front' | 'back' | null` を足す案: 027 research §4 と同じ理由(`index` との不正な組み合わせができる)で不採用。

## §2 端の側の読み込み(途中の日記を読まない)

- **Decision**: 読み込みが要るときは、**その端の側のまとまりだけ**を、027 で `?cover=front` / `?cover=back` を開くときと同じ要求で読む。
  - 表紙へ: `GET /users/:handle/notebook?start=oldest&limit=10`(027 で追加済み。`hasOlder` は常に `false`)
  - 裏表紙へ: `GET /users/:handle/notebook?limit=10`(既存。最新から。`hasNewer` は常に `false`)
  - 要求の組み立ては、開くときの `openQuery()` を使う(`openQuery({ kind: 'front' })` / `openQuery({ kind: 'back' })`)。読み方の知識を1箇所に保つ(憲章 VII)。
  - 応答で、読み込んだ範囲(`items`)を**置き換える**(`jumpLoaded()`)。今の範囲と端の範囲の間には読んでいない日記があり、つなげると日記が飛ぶため、027 で `?cover=` で開き直したときと同じ状態にする。`index` は `-1` / `items.length`、両端の状態は応答の `hasOlder` / `hasNewer` から決める(サーバーが端と返したときだけ `end`)。
  - **サーバーの変更はない**。API・DDL・応答の型は 027 のまま。
- **Rationale**: FR-009・FR-014・SC-006(表示しない途中の日記を読まない)。今の先読み(`before=`/`after=` を続ける)で端まで進むと途中の日記をすべて読むことになり、件数が多いノートでは要求の回数も増える。`start=oldest` は 027 で表紙の URL のために作った読み方で、閲覧条件・検証が同じ(027 T1、T3)ため、閲覧できる範囲を広げない(FR-020)。
- **Alternatives considered**:
  - URL を `?cover=front` に書き換えて、027 の「開き直し」をそのまま動かす案: 開き直しは今のページを消さずに待ち、失敗すると部品全体を `ErrorMessage` に置き換える(再試行がない)。また、開き直しでは動きを出さない。FR-007・FR-015 を満たせないため不採用。ただし、読む要求と応答の扱いは開くときと同じ形にする。
  - 新しい API(「端まで飛ぶ」専用の読み方)を作る案: 既存の読み方で足りるため不採用(憲章 VI)。

## §3 「ペラペラめくる」動き

- **Decision**: 024 の1枚のめくり(`notebook-turn-next` / `notebook-turn-prev`、リングの軸 `--ring-axis` を中心にした `rotateY`)を、**4枚**の紙で、**120ms 間隔**で続けて返す。
  - 1枚の時間は 024 と同じ **400ms**、曲線も同じ **`ease-in-out`**。全体の時間 = 400 + 120 × 3 = **760ms**(FR-010 の 1秒以内。読み込みを除く)。
  - 紙の構成(`Turn` に `blanks` の数を持たせ、`turnLayers()` が並びを返す。data-model.md §2):

    | 動き | 下に敷く紙(`under`) | 返る紙(返る順) | 向き |
    |---|---|---|---|
    | 表紙へ(日記のページ・裏表紙から) | 今の紙の写し(日記・裏表紙) | 白紙・白紙・白紙・表紙 | 左から返ってきて重なる(`notebook-turn-prev`) |
    | 表紙へ(古い側の端が未確認) | 今の紙の写し | 白紙・白紙・白紙・白紙 | 同上。終わった後は仮のページ(読み込み中) |
    | 裏表紙へ(日記のページ・表紙から) | なし | 今の紙(日記・表紙)・白紙・白紙・白紙 | 左へ返る(`notebook-turn-next`) |

    「裏表紙へ」で端が未確認のときも同じ並びで、返り終えた後に見えるのは動かない層の仮のページ(読み込み中)。読み込みが終われば裏表紙になる。
  - 途中の白紙の数は **3枚**(日記の件数によらない。FR-009 の「2枚以上の決まった数」)。白紙は 027 の「仮のページへ『前』にめくるときの白紙」(`.notebook__leaf--blank`。紙の色・縁・角の丸みだけ)と同じ見た目を使う。
  - 「裏表紙へ」では、最初に返る紙(今の紙)が一番上に重なり、その下に白紙が重なって、上から順に返って見えなくなる。「表紙へ」では、後に返る紙ほど上に重なる。重なりの順は DOM の順で決める(contracts/ui.md §3)。
  - 返る前の紙: 「表紙へ」の紙は `-90deg`(真横。見えない)から始まるため、待ち時間の間は見えない。「裏表紙へ」の紙は `0deg`(重なって見える)から始まる。`animation-fill-mode: both` で、待ち時間の間も始めの形を保つ。
  - 動きの終わりは、**最後に返る紙**の `animationend` で片付ける。`animationend` が来ないときの片付け(今の `LEAF_TIMEOUT_MS = 1000`)は、760ms より長いため変えない。
- **Rationale**:
  - 4枚は「何枚かがめくれている」と分かる最小に近い数(白紙2枚だと、今の紙・表紙を入れて3枚で、1枚のめくりとの違いが小さい)。枚数を増やすと間隔を詰める必要があり、紙が重なって1枚ずつ見えなくなる。
  - 間隔 120ms は、1枚の時間(400ms)の約 1/3。前の紙が真横を過ぎる(約 200ms)より前に次の紙が動き始めるため、紙が途切れずに続けて返って見える。間隔を 200ms にすると全体が 1000ms になり FR-010 の余裕がない。
  - 1枚の時間と曲線を 024 と同じにすると、1枚のめくりと同じ紙・同じ動きに見え(FR-007「024 の1枚のめくりを何枚か続けた形」)、CSS の `@keyframes` を増やさずに済む(憲章 VI、VII)。
  - 途中の紙に日記を描かないため、表示しない日記を読み込まない(FR-009、憲章 II)。枚数が件数によらないため、件数を示さない(FR-020)。
- **Alternatives considered**:
  - 件数に合わせて枚数を変える案: spec のスコープ外(件数を示す、動きが長くなる)。
  - 1枚の時間を短く(200ms)して順番に返す案: 024 の1枚の動きと見た目が変わり、FR-007 に合わないため不採用。
  - JavaScript(Web Animations API)で間隔を決める案: CSS の `animation-delay` で足りるため不採用。インラインの `style` を増やさないよう、遅れは順番のクラス(`notebook__leaf--order-0`〜`-3`)で付ける(CSP の `style-src` を変えない)。

## §4 動きの途中の操作・動きを減らす設定

- **Decision**:
  - 動きの途中の操作(FR-011): 今の `flip()` と同じく、`jump()` を呼んだ時点で `index` は行き先(表紙・裏表紙・仮のページ)にある。途中でめくる操作をすると、新しい `turn`(`seq` が変わる)で前の動きの枠が置き換わり、行き先から1枚めくった状態になる。特別な処理は要らない。
  - 動きを減らす設定(FR-012): `jump(s, target, true)` は `turn: null`。CSS の `@media (prefers-reduced-motion: reduce)` で `.notebook__turn` を表示しないことも今のまま。
  - 読み込みを待つ間の別の操作(FR-015 の後半、spec Edge Cases): `flip()`・反対向きの `jump()` は `jumping` を取り消す(`jumping = null`、その側が `loading` なら `more` に戻して、先読みが改めて読めるようにする)。待っていた応答は `jumpLoaded()` が `jumping` を見て捨てる。
  - 同じ側の先読みの応答(`loaded()` / `loadFailed()`)が、表紙・裏表紙へ移る読み込みの間に届いたときは捨てる(`s.jumping === side` なら `s` を返す)。今の先読み(`before=`)の結果で仮のページから隣の日記のページへ移ってしまわないようにする。
- **Rationale**: 023 FR-011、024 の「動きの途中の操作を受け付ける」の実装をそのまま使う。読み込みの取り消しを状態の関数にまとめると、単体テストで確かめられる。

## §5 ボタンの見た目・位置・名前

- **Decision**:
  - 記号: `icons.tsx` に `ArrowToStartIcon`(縦線 + 左向きの山形。`|<`)と `ArrowToEndIcon`(右向きの山形 + 縦線。`>|`)を加える。既存の `ArrowLeftIcon` と同じ形式(`viewBox="0 0 24 24"`、`stroke="currentColor"`、`aria-hidden="true"`、`focusable="false"`)。
  - ボタン: `<button type="button" class="notebook__arrow notebook__arrow--front" aria-label="表紙へ" data-notebook-flip>`、`--back` は「裏表紙へ」。枠・大きさ・使えない状態の見た目は `.notebook__arrow` をそのまま使う(縦横 2.75rem、丸い枠、使えないときは点線の枠と不透明度 0.4)。
  - 並び: `nav.notebook__controls` の中を DOM の順で「表紙へ」「前のページ」「次のページ」「裏表紙へ」にし、`.notebook__arrow--prev` に `margin-inline-end: auto` を付けて左の2つと右の2つに分ける(`justify-content: space-between` は2つのときの書き方のため外す)。包む要素を増やさない。
  - 狭い画面(幅 360px、拡大200%): 4つで 44px × 4 + 間隔 0.5rem × 2 ≒ 192px で、1行に収まる(折り返さない。`flex-wrap: nowrap` のまま)。
- **Rationale**: FR-001〜FR-003。縦線付きの山形は、一般的なページ送り(最初へ・最後へ)の記号で、山形1つの矢印と形で見分けられる(色に頼らない)。027 の矢印と同じ枠にすると、同じ行の操作として見える。`data-notebook-flip` を付けると、ボタンにフォーカスがあるときも ←/→ でめくれる(spec Edge Cases、023 FR-007)。
- **Alternatives considered**:
  - 二重の山形(`«`・`»`): 「速く進む」と読まれやすく、「端まで」が伝わりにくいため不採用。
  - 文字のボタン(「表紙」「裏表紙」): 027 の矢印が記号だけのため、行の見た目がそろわない。狭い画面で幅が足りなくなるため不採用。

## §6 フォーカス・読み上げ・URL

- **Decision**:
  - フォーカス(FR-017): 今の `pressedRef`(直前にボタンで押した向き)の型を `'prev' | 'next' | 'front' | 'back'` に広げる。押したボタンが使えない状態になったら、`front`・`prev` は「次のページ」へ、`back`・`next` は「前のページ」へフォーカスを移す(今の監査 L1 の処理の一般化)。読み込みが要るときは、表紙・裏表紙が表示されてボタンが使えなくなった時点で移す。
  - 読み上げ(FR-013): 今の `aria-live` の文(027 の表紙・裏表紙の文)のまま。`jump()` で `index` が行き先に変わったときに1回だけ変わる。途中の白紙・写しは `aria-hidden`・`inert` の枠の中(024 のまま)。読み込みが要るときは「ページを読み込んでいます」の後に表紙・裏表紙の文になる(027 の仮のページと同じ)。
  - URL(FR-016): `jump()` で `interactedRef` を立てれば、今の「表示中の位置を URL に書く(`replace`)」効果がそのまま `?cover=front` / `?cover=back` を書く。履歴の扱いは1枚ずつのめくりと同じ(履歴を増やさない)。URL に新しい値はない。
- **Rationale**: 既存の仕組みを広げるだけで FR-013、FR-016、FR-017 を満たせる(憲章 VI)。

## §7 依存

- **Decision**: 依存を追加しない。
- **Rationale**: 状態は React の state と副作用のない関数、動きは CSS の `@keyframes`(024)と `animation-delay`、記号は既存の SVG のアイコンの形式で足りる。

## §8 ADR

- **Decision**: ADR は作らない。
- **Rationale**: 技術スタック・実行時依存の選定、保存形式・データ構造の決定、セキュリティに関わる新しい判断、憲章からの逸脱のいずれもない。API も変えない。

## §9 既存テストへの影響の洗い出し

本仕様で矢印の行のボタンが4つになるため、期待値を置き換えるテスト(緩めない。理由は tasks.md の「既存テストの変更の記録」とテストのコメント・コミットメッセージに書く):

| ファイル | 対象 | 変わる理由 |
|---|---|---|
| `apps/web/tests/notebook.test.tsx` | 「puts the page-flip navigation before the stage with only the previous and next buttons, in that order (US4-1、FR-020)」の、ボタンの名前の並び `['前のページ', '次のページ']` と数 2 | 本仕様 FR-001(行のボタンは「表紙へ」「前のページ」「次のページ」「裏表紙へ」の4つ) |
| `e2e/notebook-covers.spec.ts` | 「places a single row of arrows between the header and the page, previous at the left and next at the right (US4-1、FR-022、FR-023)」の、「前のページ」が行の左端・「次のページ」が行の右端であることの確認 | FR-001(左端は「表紙へ」、右端は「裏表紙へ」。「前のページ」は「表紙へ」の右、「次のページ」は「裏表紙へ」の左) |
| `e2e/notebook-covers.spec.ts` | 「shows the same arrows, front cover and back cover in my own notebook from the toolbar (US4-5、FR-024)」の `.notebook__controls .notebook__arrow` が 2 件 | FR-001、FR-006(自分のノートでも4つ) |

次は、そのまま通る想定(実装で失敗した場合は不具合として扱う):

- `e2e/toolbar.spec.ts` の `.notebook__controls button` の最初のボタンがページの紙より上にあることの確認(最初のボタンが「表紙へ」になるが、同じ行にあるため性質は同じ)。
- `e2e/notebook-look.spec.ts` の `.notebook__controls button` の最初のボタンにフォーカスして ←/→ でめくる確認(「表紙へ」にも `data-notebook-flip` を付けるため)。
- ボタンを名前(`getByRole('button', { name: '前のページ' })` など)で探しているテスト(`notebook.spec.ts`・`my-notebook.spec.ts`・`accessibility.spec.ts`・`performance.spec.ts`)。
