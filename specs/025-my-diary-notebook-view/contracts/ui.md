# UI Contract: 「自分の日記」

014 の contracts/ui.md(ツールバー)と 023 の contracts/ui.md(ノート)に対する差分だけを定める。

## ツールバー(`apps/web/src/components/Layout.tsx`)

- `<nav aria-label="ツールバー">` の `ul` の項目を、この順にする:

| # | ラベル | リンク先 | アイコン |
|---|---|---|---|
| 1 | 自分の日記 | `/users/<me.handle>` | `NotebookIcon`(新規) |
| 2 | みんなの日記 | `/feed` | `BookIcon` |
| 3 | フォロー | `/connections` | `PeopleIcon` |
| 4 | 新しい反応 | `/reactions` | `BellIcon` + 未読の件数 |

- 各リンクの読み上げ名はラベルの文字(SVG は `aria-hidden="true"`)。「自分の日記」のアクセシブルネームは「自分の日記」。
- `<me.handle>` は `useMe().handle`。URL・クエリ・端末の保存値から作らない。
- ヘッダー(`<nav aria-label="メイン">`)には「自分の日記」を加えない。
- ログイン前の画面(`publicRoutes`)にはツールバーがない(既存)。

### 現在の画面(`aria-current="page"`)

| 表示中の URL | 「自分の日記」 | 「みんなの日記」 |
|---|---|---|
| `/users/<me.handle>` | page | — |
| `/users/<me.handle>?date=2026-01-02` | page | — |
| `/users/<me.handle>/diaries/2026-01-02`(閲覧画面) | — | — |
| `/users/<他人の ID>` | — | — |
| `/users/<me.handle の大文字>` | — | — |
| `/feed` | — | page |
| `/calendar` など | — | — |

- 表示は既存の `.toolbar__link[aria-current='page']`(上端の線・太字・色)。色だけに頼らない(014 FR-013)。

### 配置

- 幅 360px・1280px、`html { font-size: 200% }` の各条件で、4項目のリンクの矩形が重ならず、各リンクが縦横 44px 以上、`document.documentElement.scrollWidth <= clientWidth`、ツールバーが下端に固定される(014 の e2e の検査と同じ)。

## 自分のノート(`apps/web/src/features/social/UserPage.tsx`)

- 表示・めくる操作・URL(`?date=`)・読み上げ・読み込み・エラーは 023・024 のノートと同じ(変更なし)。region の名前も「〇〇さんのノート」のまま。
- 0件(成功の応答で `items` が空)のとき:
  - 自分のページ(`user.handle === me.handle`): `<p>まだ絵日記がありません。<Link to="/diaries/new">絵日記を書く</Link></p>`。めくるボタンは表示されない(既存の0件の分岐でノートの region を出さない)。
  - 他人のページ: 「まだ絵日記がありません。」だけ(023 のまま)。
- 読み込みに失敗したとき(404 以外のエラー、接続なし): `ErrorMessage` を表示し、「まだ絵日記がありません。」「絵日記を書く」を表示しない。
- `Notebook` の `empty` プロパティの型は `ReactNode`(`string` から広げる)。`<p>` の中に描く。

> **029 で変更(自分のノートの今日のページ)**: 自分のノートは、日記があるかどうかにかかわらず、裏表紙の前に「今日のページ」(今日の日記を書く・直す)を持ち、今日の日記がないときは今日のページで開く。0件の自分のノートは「まだ絵日記がありません。」と「絵日記を書く」のリンクの代わりに、今日のページ・表紙・裏表紙とボタンを持つノートを表示する(029 FR-006a)。他人のページ・読み込みの失敗の扱いは変わらない。本文の決定は書き換えていない。詳細は `specs/029-my-notebook-today-entry/contracts/ui.md`。
