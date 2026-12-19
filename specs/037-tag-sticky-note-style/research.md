# Research: タグの付箋風の見た目と「+」ボタン(037)

## §1 色を DOM に渡す方法

- **Decision**: 部品は色の番号(0〜5)を `data-color` 属性に出し、色は `styles.css` の `.sticky-note[data-color='N'] { background-color: var(--note-N); }` で付ける。
- **Rationale**: CSP は `style-src 'self'`(`apps/server/src/platform/security.ts`)で、`style` 属性は効かない。属性セレクターなら CSP を変えずに済み、色の値は CSS の1か所に集まる。番号だけを属性に出すので、タグの文字が属性・CSS に入らない(plan.md T1)。
- **Alternatives considered**:
  - `style={{ background }}`: CSP の緩和(`'unsafe-inline'`)が必要。却下(憲章 I)。
  - クラス名 `sticky-note--yellow`: 同等だが、番号と色の対応がクラス名と CSS の2か所になる。`data-color` の方がテストで扱いやすい。

## §2 タグの文字から色を決める方法

- **Decision**: `tagColor(tag) = fnv1a32(tagKey(tag)) % TAG_COLOR_COUNT`。FNV-1a は 32bit、UTF-16 のコード単位ごとに `h ^= code; h = Math.imul(h, 0x01000193) >>> 0`(初期値 `0x811c9dc5`)。`TAG_COLOR_COUNT = 6`。
- **Rationale**:
  - `tagKey`(022、NFKC → 先頭の「#」を除く → 小文字)を入力にすることで、同じタグと判定されるものは必ず同じ色になる(FR-005)。正規化の知識を重複させない(憲章 VII)。
  - 数行で書け、依存が不要(憲章 VI)。1万件の試しで各色 1630〜1703 件と偏りが小さい。
  - 期待値(テストに使う): `誕生日`=0、`travel`=1、`読書`=2、`ごはん`=3、`旅行`=4、`散歩`=5。`Travel`・`ｔｒａｖｅｌ`・`#travel` も 1。6色すべてが出ることをこの6つで確かめられる(SC-002)。
- **Alternatives considered**:
  - 文字コードの合計: 並べ替えた文字が同じ色になり、短い日本語のタグで偏る。
  - `crypto.subtle.digest`: 非同期で描画が複雑になる。暗号強度は不要。
  - 付けた順・位置で色を決める: 同じタグが日記ごとに違う色になる(FR-005 に反する)。

## §3 配色(明暗とコントラスト)

- **Decision**: 6色。文字は既存の `--fg`。

| 番号 | 色 | 明るい配色 | 文字との比 | 暗い配色 | 文字との比 |
|---|---|---|---|---|---|
| 0 | 黄 | `#fff1a6` | 13.12 | `#5a4f1c` | 6.59 |
| 1 | 桃 | `#ffd5df` | 11.30 | `#5c2c3a` | 9.03 |
| 2 | 青 | `#cfe6fb` | 11.68 | `#21405b` | 8.69 |
| 3 | 緑 | `#d6efc7` | 12.16 | `#2c4d2d` | 7.68 |
| 4 | 橙 | `#ffdcbc` | 11.58 | `#5e3a1c` | 8.08 |
| 5 | 紫 | `#e5dbfa` | 11.31 | `#41345c` | 9.06 |

  文字は明るい配色 `--fg: #2b2620`、暗い配色 `--fg: #eee6d8`(既存)。どれも 4.5:1 を大きく超える(FR-004、SC-003)。付箋の中の「外す」ボタンのフォーカスの枠(`--accent`)と付箋の地の比は 3.32:1 以上(WCAG 2.4.11 相当の 3:1 を満たす)。
- **Rationale**: 明るい配色は実物の付箋に近い淡い色、暗い配色は同じ色相の暗い色にし、画面全体の暗さになじませつつ色の違いを残す。6色は「色とりどり」と見分けやすさの釣り合い(色が多いほど隣どうしが似る)。
- **Alternatives considered**:
  - 暗い配色でも淡い付箋に暗い文字: 暗い画面で付箋だけ眩しく浮く。036 の方針(暗い配色になじませる)に合わない。
  - 付箋専用の文字色の変数: `--fg` で両方とも満たすため不要(憲章 VI)。
- 付箋と背景の比は低い(1.1〜1.9)が、付箋の地は装飾で情報を持たない(FR-006)。境目は影で示す。

## §4 付箋らしさ(形・影・傾き)と幅

- **Decision**:
  - 形: `border-radius: 0`、`padding: 0.25rem 0.625rem`、`min-height: 2rem`。上端に糊の帯 `background-image: linear-gradient(rgb(0 0 0 / 0.06) 0 0.3rem, transparent 0.3rem)`。
  - 影: `--note-shadow`(明 `0 1px 1px rgb(0 0 0 / 0.15), 0 4px 6px -3px rgb(0 0 0 / 0.3)` / 暗 `0 1px 1px rgb(0 0 0 / 0.5), 0 4px 8px -3px rgb(0 0 0 / 0.7)`)。閲覧画面のホバー・フォーカスは `--note-shadow-raised`(明 `0 2px 2px rgb(0 0 0 / 0.15), 0 8px 12px -4px rgb(0 0 0 / 0.35)` / 暗 `0 2px 2px rgb(0 0 0 / 0.5), 0 8px 14px -4px rgb(0 0 0 / 0.75)`)。
  - 傾き: `:is(.tag-chips, .diary-tags) > li:nth-child(4n+1) { rotate: -1.5deg }`、`4n+2` は `1deg`、`4n+3` は `-0.75deg`、`4n+4` は `1.5deg`。
  - 並び: `.tag-chips, .diary-tags` は `gap: 0.625rem 0.5rem`、`padding: 0.25rem`。付箋は `max-width: 100%`、`overflow-wrap: anywhere`。
- **Rationale**:
  - 傾きは最大 1.5°。幅 320px の付箋でも角のずれは約 4px で、行の間隔 10px と影の範囲に収まり、隣の付箋・本文に重ならない(FR-003)。
  - `rotate` で広がる外接の箱(約 1px)を一覧の `padding` で吸収し、360px で横スクロールを生じさせない(FR-007)。
  - 傾きを位置で決めると CSS だけで済み、色(§2)と別の関数を作らずに済む(憲章 VI)。
  - 傾き・影は動きを伴わないため、「視差効果を減らす」設定でも変えない(spec の Assumptions)。ホバーの変化もアニメーションにしない(`transition` を付けない)。
- **Alternatives considered**:
  - 傾きもタグの文字から決める: 番号を2つ扱うことになり、得るものが少ない。
  - 紙の質感の画像: 外部の資源・ファイルの追加が要り、文字の比の検証が難しくなる。

## §5 「+」ボタンの配置と名前

- **Decision**: 入力欄と「+」を `<div className="tag-input__row">`(`display: flex; align-items: center; gap: 0.25rem`)に入れ、入力欄を `flex: 1`、「+」を右端に置く。「+」は 032 の `button.icon-link`(44px×44px、`color: var(--muted)`)で、中に `PlusIcon`(14 の線画の枠、`M12 5v14M5 12h14`)と `<span className="icon-link__name">タグを追加</span>`。`useDismissibleNames()` のハンドラーをボタンに付ける。`type="button"`。
- **Rationale**:
  - 032 と同じ仕組みで、名前は読み上げ(DOM の文字)・ホバー・フォーカスの吹き出しで分かり、Esc で吹き出しを消せる(FR-014、WCAG 1.4.13)。`title`・`aria-label` を新しく使わない。
  - 右端にあるので、吹き出しの既定(右端そろえ)のまま 360px で画面からはみ出さない。
  - 候補の一覧(`.tag-suggestions`、`position: absolute`、`top` なし)は行の後ろに置くので、行の下に出る。
- **Alternatives considered**:
  - 入力欄の中に重ねる: 入力欄の幅・文字と重なり、文字を大きくしたときに崩れやすい。
  - 文字「追加」のボタン: 依頼は「+アイコン」。

## §6 確定の規則の共通化と IME

- **Decision**: `TagInput` の中に `const commitField = () => commitTokens(splitTagInput(text), value);` を置き、(1) Enter で候補を選んでいないとき、(2) 「+」の `onClick`、(3) `handleRef.commit()` の3か所から呼ぶ。「+」の `onClick` は `commitField()` の後に `inputRef.current?.focus()`。`onMouseDown` で `preventDefault` しない。
- **Rationale**:
  - 3つの経路が同じ関数なので、結果(加わるタグ・メッセージ・入力欄に残る文字)が必ず一致する(FR-010、SC-005、憲章 VII)。`commitTokens` は候補を閉じる(`setOpen(false)`)ので、候補が開いていても入力欄の文字を確定する(US2-8)。
  - マウスで押すと入力欄のフォーカスが外れ、ブラウザーが変換を確定して `change` を送ってから `click` が来る。`mousedown` を止めると、変換途中の文字が入力欄に残ったまま確定され、後で変換の確定が二重に入るおそれがある(spec の Edge Cases)。
  - 入力欄のフォーカスが外れると既存の `onBlur` で候補が閉じるが、確定は `click` で行うので影響しない。
  - 空(または空白だけ)のときは `splitTagInput` が `[]` を返し、タグは増えず、エラーも出ない(FR-012。Enter と同じ)。
  - 「+」の後の `onChange` で、記入画面は 022 の 422 のエラー(`tagError`)を消す(既存の `onChange` の処理。spec の Edge Cases)。
- **Alternatives considered**:
  - 「+」の中で Enter のキーイベントを作って流す: 不自然で、テストしにくい。

## §7 閲覧画面の「#」

- **Decision**: 残す(`<span aria-hidden="true">#</span>`)。
- **Rationale**: spec は置き換えてよいとしているが、置き換える必要はない。残すと、022 の単体(`'#旅行'` の文字・`#` の `aria-hidden`)と E2E(`toHaveText(['#旅行'])` が5か所)の期待値を変えずに済む(憲章 V、SC-007)。押すと検索へ移る付箋であることの手がかりにもなる。付箋の見た目は記入画面と同じ `.sticky-note` で、FR-001 を満たす。
- **Alternatives considered**: 「#」を消す: 022 のテスト6か所の変更が要り、得るものが少ない。

## §8 依存・サーバー・ADR

- **Decision**: 依存の追加なし。サーバー・API・DDL・`packages/shared`・保存形式・エクスポート・マイグレーションの変更なし。ADR なし。
- **Rationale**: 見た目(CSS)と画面の中の操作(確定)だけの変更で、憲章のワークフローが ADR を求める判断(技術スタック・依存・保存形式・セキュリティの設計判断・逸脱)に当たらない。
