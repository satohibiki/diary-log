# Research: 下部ツールバーの「自分の日記」から、自分のノートをめくって読む

Technical Context に NEEDS CLARIFICATION はない。spec が計画に任せた論点(URL、現在の画面、0件の操作、アイコン、4項目の配置)と、既存実装の確認結果を記録する。

## §1 「自分の日記」の持ち主の決め方と URL(FR-005、FR-007)

- **Decision**: 新しいルートを作らない。ツールバーの項目のリンク先を `/users/${me.handle}` とし、`me` は `useMe()`(`RequireAuth` がサーバーの `GET /api/v1/me` で得た本人)から取る。表示するのは既存の `UserPage` + `Notebook`(023)。
- **Rationale**:
  - `GET /me` はサーバーがセッションの `userId` から本人を返す。リンク先の ID は URL・クエリ・保存値など外から入る値に由来しない(FR-007、憲章 I)。
  - ノートの API(`GET /users/:handle/notebook`)はサーバーで所有者と閲覧条件を判定する(§3)。ブラウザ側のリンク先が何であれ、返るのはその ID の持ち主の、閲覧者が読める日記だけ。
  - spec Clarifications は「自分の ID の相手のページのノートと同じもの」を求めている。同じ URL にすれば、表示・めくる操作・位置の保持(`?date=`)・「最新のページを開く」のリンク(`Notebook` 内で `/users/${handle}`)が自動的に一致する(憲章 VI・VII)。
  - `me.handle` は変更できない値(`PATCH /me` はニックネームと公開設定だけ)で、ツールバーのリンク先が途中で古くなることはない。
- **Alternatives considered**:
  - 専用ルート `/notebook`(または `/me/notebook`)で `UserPage` を `me.handle` で描く: 同じノートが2つの URL を持ち、`Notebook` 内の「最新のページを開く」リンク・現在の画面の判定・e2e を二重にする。却下。
  - サーバーに `GET /me/notebook` を追加し、パスに ID を含めない: 所有者の決め方はより直接的になるが、既存の `/users/:handle/notebook` も本人には同じ結果を返すため新しい API は重複になる(憲章 VII)。ID をパスに含めることで新たに漏れる情報もない(本人の ID は本人の画面にすでに表示している)。却下。

## §2 現在の画面の判定(FR-003)

- **Decision**: `<NavLink to={`/users/${me.handle}`} end caseSensitive>`。react-router の `NavLink` は一致したときに `aria-current="page"` を付け、既存の CSS(`.toolbar__link[aria-current='page']`: 上端の線・太字・色)と読み上げで示される。
- **Rationale**:
  - 「自分の日記」から開いた場合も、自分の ID の相手のページを直接開いた場合もパス名は同じなので、両方で示される。`?date=` はパス名の一致に影響しない。
  - `end`: 自分の日記の閲覧画面 `/users/<me>/diaries/:date` はノートではないため示さない(FR-003「自分のノートを表示している画面」)。
  - `caseSensitive`: ID は `^[a-z0-9_]{3,20}$`(`handleSchema`)で、`/users/ALICE` はサーバーで 404 になる別の URL。既定の大文字・小文字を区別しない一致では、読めない画面に「自分の日記」を示してしまう。
  - 他人の ID、`/feed` は一致しない(FR-003)。
- **Alternatives considered**: `useMatch` と `useParams` で `UserPage` から状態を上げる — 状態の受け渡しが増えるだけで、`NavLink` の一致と同じ結果。却下。

## §3 既存の閲覧条件とノートの API の確認(FR-006、FR-007)

確認したコード(ブランチ `025-my-diary-notebook-view` の時点):

- `apps/server/src/social/view-policy.ts` の `viewableOwnerCondition(viewerId)` は `users.id = viewerId or (公開 and 承認済みのフォロー and ブロックなし)`。本人の分岐は公開設定を見ないため、非公開の本人も自分の日記をすべて読める。
- `apps/server/src/social/notebook.ts` の `GET /users/:handle/notebook` は `resolveVisibleUser` → `canViewDiaries` → `where = and(eq(users.id, owner.id), viewableOwnerCondition(userId))` で読む。所有者は1人に限られ、フォロー中の人の日記は含まれない。
- 既存の結合テスト `apps/server/tests/integration/notebook-pages.test.ts` には「shows my own notebook without likes (canLike false)」がある。本人が非公開の場合と、フォロー中の人が同じ日付に書いている場合のテストはない。

- **Decision**: サーバーのコードは変えない。上の2つの場合の結合テストを追加し、FR-006・SC-005 を自動テストで固定する(テストは既存の振る舞いを確かめるもので、最初から成功しうる。失敗した場合は不具合として扱い、修正のタスクを追加する)。

## §4 日記が0件のときの「書く」操作(FR-010)

- **Decision**: `UserPage` で `user.handle === me.handle` のとき、`Notebook` の `empty` に「まだ絵日記がありません。」と `<Link to="/diaries/new">絵日記を書く</Link>` を渡す。他人のページは今の文字列のまま。`Notebook` の `empty` の型を `ReactNode` に広げる。
- **Rationale**:
  - `Notebook` は、成功の応答で `items.length === 0` のときだけ `empty` を表示し、失敗は `ErrorMessage`、404 は `notFound`・ページを開けない文を表示する(既存)。0件の表示が失敗を隠すことはない(憲章 VIII)。
  - `?date=` 付きで0件の利用者が開いた場合は 404 → 「このページは開けません」(023 FR-017。spec Edge Cases のとおり)。
  - 「自分のノートか」を `Notebook` に持たせず `UserPage` で決めるのは、`Notebook` が持ち主を知らなくてよい部品のままにするため(023 の設計)。
  - 記入画面は `/diaries/new`(ヘッダーの「書く」と同じ行き先。今日の日付で開く既存の振る舞い)。
- **Alternatives considered**: `Notebook` に `isOwn` を渡す — 部品の責務が増える。カレンダーへ誘導する — 書くまでの操作が1回増える(憲章 VI)。却下。

## §5 アイコン(FR-002)

- **Decision**: `icons.tsx` に `NotebookIcon` を追加する。既存の `Icon`(24×24、`stroke="currentColor"`、インライン SVG)を使い、縦長の表紙の矩形と、左端に並ぶ3つ程度のリングの輪で描く。読み上げ名はラベルの文字「自分の日記」から作られる(既存の項目と同じ。SVG は `aria-hidden`)。
- **Rationale**: 開いた本(`BookIcon`)と輪郭で見分けられる。リングは 024 のリングノートの見た目と揃う。同じ配信元(バンドル内)から提供される(014 FR-016、憲章 III)。
- **Alternatives considered**: 人のアイコン(`PersonIcon`)の流用 — ヘッダーの「プロフィール」と同じ絵柄になり紛らわしい。却下。

## §6 4項目の配置(FR-004、SC-004)

既存の CSS(`apps/web/src/styles.css` の `.toolbar`):左右の余白 `1rem`、`ul` は `display: flex; max-width: 30rem`、`li` は `flex: 1; min-width: 0`、リンクは `min-width: 44px; min-height: 56px`、ラベルは `font-size: 0.75rem; overflow-wrap: anywhere`。

| 条件 | 1項目の幅 | ラベル | 判定 |
|---|---|---|---|
| 幅 360px、文字 100% | (360 − 32) / 4 = 82px | 12px × 5〜6文字 = 60〜72px、1行に収まる | 44px 以上、重ならない |
| 幅 360px、文字 200%(e2e の方法: `html { font-size: 200% }`) | (360 − 64) / 4 = 74px | 24px/文字で1行3文字、「自分の日記」「新しい反応」「みんなの日記」は2行 | 44px 以上、折り返しで重ならない。ツールバーは高くなるが sticky で本文を隠さない(014 の既存の検査) |
| 幅 1280px | 最大 30rem / 4 = 120px | 1行 | 重ならない |

- **Decision**: CSS は変えない。014 の e2e(`e2e/toolbar.spec.ts`)の `ITEMS` に「自分の日記」を加え、既存の 360px・1280px・200% の検査(重なり、横スクロール、44px、下端の固定)を4項目で通す。失敗した場合に限り、見た目のみの調整(例: `.toolbar` の左右の余白を `rem` から `px` にする)を行い、理由を CSS のコメントに残す。
- **Rationale**: 計算上はどの条件も満たす。見た目のみの調整は TDD の対象外(憲章 V)だが、e2e が判定する。

## §7 依存・ADR

- 依存の追加: なし(npm の脆弱性の状況に変化なし)。
- ADR: 不要と判断。技術スタック・依存・保存形式・データ構造の変更がなく、セキュリティに関わる仕組み(認証・閲覧条件・API)も変えない。所有者の決め方は既存の `GET /me` と閲覧条件をそのまま使う(ADR-0022 の範囲内)。

## §8 テストの影響(憲章 V)

- 014 の jsdom テスト `apps/web/tests/app-shell.test.tsx` の「has exactly the feed, the connections and the new reactions, in this order」と「always has the link as the third item of the toolbar」、`aria-current` の配列は、本仕様 FR-001(014 FR-001 の置き換え)により期待値を4項目に更新する。テストの意図(順序と位置の固定)は保ち、コメントに「025 FR-001 で4項目に変更」と記録する。
- `Layout` と `UserPage` が `useMe()` を使うため、jsdom のテストでは `RequireAuth`(`/api/v1/me` を mock)の内側で描く。既存の `helpers.ts` の `me` を使う。テストの期待値は変えない。
- e2e の `toolbar.spec.ts` の `ITEMS` に追加する。
