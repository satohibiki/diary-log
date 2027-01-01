# Research: 「下書き」ラベルの場所(058)

Technical Context に NEEDS CLARIFICATION はない。新しい依存は追加しない(既存の React・CSS だけで足りる。脆弱性の状況の変化もない)。

## §1 崩れの原因

- **確認したこと**: `apps/web/src/styles.css` の `.diary-page__meta` は `grid-template-columns: auto minmax(0, 1fr)`。日付欄(`.diary-page__day`)は `white-space: nowrap` で、幅が中身の幅で決まる。057 はここに `DraftLabel`(`margin-left: 0.5rem`、枠線・`padding` 付き、`nowrap`)を加え、`.diary-page__day` に `flex-wrap: wrap` を足した。
- **結果**: ラベルの分だけ日付欄の列が広がり、残りの `1fr` の天気欄が狭くなる。記入画面の天気欄は `fieldset`(`legend` が `float: left`、選択肢が `flex-wrap`)で、狭くなると選択肢が何行にも折り返す。幅 360px 前後では、Issue の画像のとおり見出し「天気」が絵の欄の入力(`.diary-page__picture-input`、絵の枠の下端に `position: absolute` で重なる)の位置に、選択肢が文章欄の位置に重なって見える。閲覧画面の天気の値(`.diary-page__weather-text`)も同じく狭くなる。
- **決定**: 日付欄からラベルを出せば、日付欄の幅は 057 の前と同じ(日付の文字だけ)に戻り、天気欄の幅も戻る。天気欄の CSS は変えない。
- **確かめ方**: E2E で、ラベルの有無で `.diary-page__day`・`.diary-page__weather` の幅と左端が同じであること(SC-003)と、天気の見出し・値・選択肢の矩形が天気欄の中にあり、絵の欄・文章欄と重ならないこと(SC-002)を確かめる。今のコードでは SC-003 の比較が必ず失敗する(日付欄がラベルの分だけ広い)。

## §2 ラベルを見出しの行に置く方法

- **決定**: 呼び出し側(`DiaryCard`・`DiaryForm`)が、`DiaryPage` に渡す `heading` の行の**最後の子**として `<DraftLabel />` を置く。`DiaryPage` は変えない。
- **根拠**: `heading` は既に「ページ(枠)の外に置く見出し」として呼び出し側が組み立てている(閲覧は日付・星・書いた人、記入は年)。ラベルも今と同じく呼び出し側が条件(`diary.draft` / `serverDraft`)で出す。置き場所が `day` から `heading` に移るだけで、条件の式は変わらない。
- **代替案**: `DiaryPage` に `draft?: boolean` や `badge?: ReactNode` の prop を加え、`DiaryPage` が見出しの行とラベルを組み立てる。閲覧と記入で見出しの中身・要素が違い、`DiaryPage` が見出しの構造を知る必要が出る。今の 2 箇所のためには過剰(憲章 VI)。不採用。

## §3 右端・上端にそろえる CSS と折り返し

- **決定**:
  - `.draft-label` の `margin-left: 0.5rem` を `margin-left: auto` にし、`align-self: flex-start` を加える。ほかの見た目(枠線・文字・背景・`forced-colors`)は変えない。
  - 閲覧の `.diary-page__heading` は既に `display: flex; flex-wrap: wrap; gap: 0 1rem; align-items: center`。ラベルは最後の子として右端に寄り、行の上端にそろう。
  - 記入の年の行は新しいクラス `.diary-page__year-row`(`display: flex; flex-wrap: wrap; align-items: flex-start; gap: 0 1rem; margin: 0 0 0.5rem`)。中の `.diary-page__year` は `margin: 0` にし、行の外側の余白を今の `.diary-page__year` の `margin-bottom: 0.5rem` と同じにする(FR-010)。
  - 057 で `.diary-page__day` に加えた `flex-wrap: wrap`・`row-gap: 0.125rem` とそのコメントを取り除く。
- **折り返し(FR-003、FR-009)**: 幅が足りないとき、flex の行はラベルを次の行に送る。`margin-left: auto` のため、送られた行でも右端に寄る。ラベルはほかの文字と同じ行に重なって置かれることがない。書いた人の名前は既存の `overflow-wrap: anywhere`(021)で折り返すため、横にはみ出さない。
- **代替案**: `position: absolute` で見出しの行の右上に重ねる。幅が狭いと年・日付・名前の文字に重なる(FR-003 違反)。不採用。ページの枠(`.diary-page__sheet`)の右上に重ねる。spec の Clarifications で退けた形(絵の欄の文字と重なる)。不採用。

## §4 記入側の年の行の要素とクラス

- **決定**: `DiaryForm` の `heading` を `<div className="diary-page__year-row"><p className="diary-page__year">{年}年</p>{serverDraft && <DraftLabel />}</div>` にする。ラベルがないときも同じ `div` で包む。
- **根拠**: ラベルの有無で DOM の形を分けない(条件はラベルの1箇所だけ)。包む `div` は flex の行で、ラベルがないとき中身は年の `p` だけのため、見た目は今と同じ(年の文字の位置・行の下の余白 0.5rem)。
- **閲覧の `.diary-page__heading` を使わない理由**: `.diary-page__heading` は閲覧の見出し(`header`、日付の `h2`・星・書いた人)を指すクラスで、021・057 の単体テスト(`header.diary-page__heading` の子の並び)、E2E(`diary-author-icon.spec.ts`・`notebook-look.spec.ts`・`notebook-covers.spec.ts`)、CSS(`h2`・`p` の規則)がこの意味で使っている。記入の年の行に付けると、これらの対象に記入画面が入り、`.diary-page__heading p { margin: 0 }` などの規則も効く。中身と変更理由が違うため共通化しない(憲章 VII の「偶然似ているだけのもの」)。
- **代替案**: 年の `p` を flex にしてラベルを中に入れる。`p` の中に年とラベルが入り、読み上げで「2027年下書き」と 1 つの段落になる。行の要素としての意味が変わる。不採用。

## §5 057 の文書の改め方

- **決定**: 058 の `contracts/ui.md` を、ラベルの場所についての正とする。057 の次の箇所の本文は残し、直後(または行末)に「058 で場所を改めた。場所は `specs/058-fix-draft-label-position/contracts/ui.md` による」旨の注記を加える。
  - `specs/057-diary-drafts/spec.md`: 概要の「日付の横に『下書き』ラベル」、FR-016、SC-003
  - `specs/057-diary-drafts/contracts/ui.md`: §1 の「日付の横に『下書き』ラベルを出す」、§2 の「置く場所」
  - `specs/057-diary-drafts/research.md`: §9
  - `specs/057-diary-drafts/quickstart.md`: 40 行目・47 行目の「日付の横に『下書き』」
- **根拠**: 057 は完了した機能の記録で、書き換えると「なぜ日付の横だったのか」「なぜ移したのか」が追えなくなる。注記で、どちらが今の正かは一意になる。画面の一覧・出す条件・見た目・読み上げは 057 のままで、058 は場所だけを定める(二重に定義しない。憲章 VII)。
- **代替案**: 057 の本文を 058 の内容に書き換える。経緯が消え、058 の spec が参照する「057 FR-016 の場所」が何だったか分からなくなる。不採用。
- **コードのコメント**: `DraftLabel.tsx` の「日付の横に置く」、`DiaryForm.tsx` の「日付の横に示す(FR-016)」を、058 の場所と番号(058 FR-001)に改める。

## §6 テストの方針

- **jsdom(Vitest)**: レイアウトを計算しないため、DOM 上の場所と順だけを確かめる。ラベルが見出しの行の最後の子であること、`.diary-page__day` の中にないこと、日付欄の文字が日付だけであること、`aria-hidden` の祖先がないこと、公開済み・新規で出ないこと。
- **Playwright**: 実際の配置を確かめる。幅 360・768・1280px のそれぞれで、
  - ラベルの右端が見出しの行の右端にそろう(差 1px 以内)。ラベルの上端が、ラベルのある行の上端にそろう
  - ラベルの矩形が、同じ行のほかの子(年、日付・星・書いた人)の矩形と交わらない
  - 天気の見出し(`legend` / `.diary-page__label`)・値・各選択肢(`label`)の矩形が `.diary-page__weather` の矩形の中にあり、`.diary-page__picture`(記入画面では `.diary-page__picture-input` を含む)・`.diary-page__body` と交わらない
  - `.diary-page__day`・`.diary-page__weather` の幅と左端が、同じ日付・同じ内容の下書きと公開済みで一致する(差 1px 以内)
  - `document.documentElement.scrollWidth <= clientWidth`
- **比べ方(SC-003)**: 日付の文字の幅が変わらないよう、**同じ日付**の下書きを測ってから公開し、同じ画面を測り直す(記入は「下書きの続き」の `/diaries/new?date=D` と公開後の `/diaries/D/edit`、閲覧は公開の前後の `/users/:handle/diaries/D`)。
- **Issue の再現の形**: Issue の画像は絵日記の記入画面で、絵がまだない(「ファイル未選択」)状態。E2E の準備はこれに合わせ、画面の操作で絵日記の下書きを絵なしで「下書き保存」してから開き直す。天気は文字の長い「くもり」を選ぶ。

## §7 依存・セキュリティ

- 新しい依存なし。`npm audit` の結果は変わらない。
- CSP・外部通信・ログに触れない(plan.md T3・T4)。
