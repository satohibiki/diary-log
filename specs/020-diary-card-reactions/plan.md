# Implementation Plan: 日記カードの「いいね」とコメントへの導線の表示変更

**Branch**: `020-diary-card-reactions` | **Date**: 2026-12-08 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/020-diary-card-reactions/spec.md`

## Summary

日記カード(みんなの日記の一覧・ユーザーページ・カレンダーの「みんなの日記」・お気に入り一覧・新しい反応の一覧)の「いいね」ボタンを、アイコン(♡ / ♥)と件数だけの表示に変える。「この日記を開く」リンクは、吹き出しのアイコン・「コメントを見る」・コメントの件数を表示するリンクにし、「いいね」ボタンの横に置く。自分の日記のカードでは、押せない「♡ 件数」の表示を「コメントを見る」の前に置く。閲覧画面の「いいね」ボタンも、アイコンと件数だけの表示にする。

設計の中心は次の4点である(Requirements Analyst・Spec Lead の申し送り)。

1. **件数は保存せず、一覧の応答のたびにサーバーで数える。** 日記カードを返す4つのエンドポイント(`GET /feed`、`GET /users/:handle/diaries`、`GET /me/favorites`、`GET /me/reactions/unread`)の各項目に、`likeCount`・`commentCount` の2つの整数を加える。数え方は、閲覧画面の `GET …/likes`・`GET …/comments` が項目を選ぶ規則と**同じ1つの関数**にする: 日記の「いいね」・コメントを復号し、(a) 閲覧者が本人でなければブロックの関係にある書き手(011 FR-008c、ADR-0013 決定6)、(b) 存在しない書き手、を除いて数える(research.md §1〜§2)。
2. **閲覧の権限の確認は、一覧の既存の条件をそのまま使う。** 件数を求めるのは、一覧の取得で `viewableOwnerCondition`(または本人の日記だけを走査する `pageOwnDiaries`)を通った、その応答に含める日記の ID だけである。日記 ID を外から受け取る入力を作らない。一覧と件数は同じ読み取り専用トランザクション(`repeatable read`)で読み、同じ時点を見る(research.md §3)。
3. **「いいね」の操作は、成功の応答に含めた件数で表示を変える。** `PUT /users/:handle/diaries/:date/like` の応答を `{ liked, likeCount }` に拡張する。`likeCount` は書き込みの後に、閲覧画面と同じ規則で数えた値である。画面は応答を受けてから「いいね」済みの状態と件数を変え、失敗したら何も変えない(FR-009。research.md §4)。
4. **画面は `DiaryList` の1箇所で、すべての日記カードの表示を定める。** 「いいね」ボタン(`LikeButton`)・押せない「いいね」の件数(`LikeCount`)・「コメントを見る」リンク(`CommentLink`)を1行に並べる `CardReactions` を作り、`DiaryList` から使う。吹き出しのアイコンは既存の `apps/web/src/components/icons.tsx`(014。リポジトリで描いた SVG の線画)に `CommentIcon` として加え、外部から読み込まない(憲章 III。research.md §6)。

保存形式・テーブル・マイグレーション・依存関係の変更はない。一覧の正規の応答から得られる情報の範囲を広げる(件数)ため、ADR-0019 を作成した(research.md §8)。

## Technical Context

**Language/Version**: TypeScript 6.0(strict)、Node.js 26(既存と同じ)

**Primary Dependencies**:
- 既存: React 19、react-router、Vite(Web)、Hono、drizzle-orm、Zod 4
- 追加: なし(research.md §9)

**Storage**: PostgreSQL(既存)。**DDL・保存形式の変更なし**。011 の `diary_likes`・`diary_comments` を読むだけ。件数をサーバーにも端末にも保存しない(画面のメモリだけ)

**Testing**:
- Vitest(サーバーの結合): 件数の値(0、他人の分を含む、本人の返信を含む)、ブロックの関係の除外(両方の向き)、本人の日記は総数、閲覧画面の `GET …/likes` の件数・`GET …/comments` の全ページの件数との一致、4つの一覧と `?date=` と続きのページ、閲覧できない日記の件数が出ないこと、項目のキーの集合、改ざんした行で 500、`PUT …/like` の `likeCount`、既読化しないこと、件数をログに出さないこと
- Vitest(jsdom): `LikeButton`(件数・名前・成功後の更新・失敗時の不変)、`LikeCount`、`CommentLink`、`CardReactions`(並び順・本人のカード)、`DiaryList`(全画面の表示・「もっと見る」・失敗時の表示)、`ReactionsPanel`(閲覧画面のボタン)、`PrivacyPage`(文言)
- Playwright(Chromium、Firefox、WebKit、mobile-360 と 320px): 一覧で付け外しして件数が変わる、「コメントを見る」から閲覧画面、自分の日記カード、閲覧画面のボタン、ブロックの除外、横スクロールなし、axe、キーボード操作

**Target Platform**: Chrome、Edge、Firefox、Safari の最新安定版。幅 320px 以上(spec の US2-8、SC-006)

**Project Type**: Web アプリ(既存の npm workspaces: `apps/web`、`apps/server`、`packages/shared`)

**Performance Goals**: 一覧の1ページ(最大50件)あたり、追加の DB 問い合わせは最大4回(「いいね」・コメント・ブロック・書き手の存在)。復号はそのページの日記に付いた反応の数だけ。見積もりは「1ページの日記に反応が合計 5,000 件で 500 ms 以内」とし、実装後に計測して ADR-0019 に記録する(011 の計測では 10,000 件の復号が 26〜33 ms。research.md §5)

**Constraints**:
- CSP・セキュリティヘッダー・`Cache-Control: no-store` を変えない(既存の `apiGuard` のまま)
- 外部への通信・新しいログ項目を加えない。件数をログに出さない
- 011・012 の規則(権限、ブロック、未読、削除、暗号化、回数制限)を変えない
- 件数を取得できない場合に 0 などの既定値で表示しない(FR-012、憲章 VIII)

**Scale/Scope**: 005 により許可された端末の少数の利用者。対象の画面は5つの一覧と閲覧画面、変更するエンドポイントは5つ(一覧4つと `PUT …/like`)

## 扱うデータ・想定される脅威・対策(憲章 I)

### 扱うデータ

| データ | 新規/既存 | 扱い |
|--------|-----------|------|
| 「いいね」の件数(`likeCount`) | 既存の「いいね」(011 `diary_likes`)から導出 | 要求のたびに数える。保存しない。閲覧を許可された日記についてだけ、閲覧者に見える分だけを数えて返す |
| コメントの件数(`commentCount`) | 既存のコメント(011 `diary_comments`)から導出 | 同上 |
| ブロックの関係 | 既存(`blocks`) | 件数から除く書き手を決めるためにだけ読む。応答に出さない |
| 閲覧者自身の「いいね」の状態(`liked`・`canLike`) | 既存(012) | 変えない |

新しい個人情報・保存項目・利用履歴は扱わない(憲章 II)。端末に件数を保存しない。

### 想定される脅威と対策

| # | 脅威 | 対策 | 検証 |
|---|------|------|------|
| T1 | 閲覧を許可されていない日記の件数が漏れる(FR-010、憲章 III) | 件数は、一覧の取得で `viewableOwnerCondition` / 本人の日記の走査を通った、その応答の日記 ID についてだけ求める。日記 ID・ハンドルを指定して件数だけを得る入力を作らない。一覧と件数は同じトランザクションで読む | 非公開・未承認・フォロー解除・ブロックの相手の日記が、項目にも件数にも現れない。閲覧できない日記への `PUT …/like` は既存の 404 のまま(本文に件数がない) |
| T2 | ブロックの相手の活動が件数から推測できる(011 FR-008c、FR-003・FR-007) | 件数は閲覧画面の項目と同じ関数の規則で数える。閲覧者が本人でなければ、どちらかの向きにブロックがある書き手の反応を除く。除いたことを応答に示さない | B と F の間のブロック(両方の向き)で、B の一覧の件数に F の分が含まれない。B の一覧の件数 = B の `GET …/likes` の `items.length` = B の `GET …/comments` の全ページの件数 |
| T3 | 一覧の件数と閲覧画面の内容が食い違い、利用者を誤らせる・隠したはずの反応の存在が分かる(SC-003) | 「見える反応か」の判定を `reactions/visibility.ts` の1つの関数にまとめ、`GET …/likes`・`GET …/comments`・件数の3箇所から使う(憲章 VII) | 上の一致のテスト。退会者・削除されたコメントが件数から除かれる |
| T4 | 改ざんされた行を件数に数え、誤った件数を返す(憲章 VIII) | 件数は既存の `readLike`・`readComment`(復号と `author_tag` の検査)を通した行だけで数える。失敗した行があれば一覧全体を 500 にし、少ない件数や 0 で隠さない | 行の `author_tag` を書き換えると一覧が 500 |
| T5 | 件数の取得の失敗を 0 で隠す(FR-012、憲章 VIII) | サーバーは件数を求められなければ一覧ごと失敗させる。画面は件数に既定値(`?? 0` など)を使わない。一覧の読み込みの失敗は既存の `ErrorMessage` で示す | 一覧の応答が 500 のとき、日記カードも「0」も出ずにエラーが出る(単体) |
| T6 | 「いいね」の操作の失敗を成功のように見せる・成功前に件数を変える(FR-009) | `LikeButton` は楽観的な更新をしない。成功の応答の `liked`・`likeCount` を受けてから表示を変える。失敗では表示を変えずにエラーを示す | 404・429・500・切断で、記号・`aria-pressed`・件数が変わらない |
| T7 | 一覧の表示で未読の印が既読になる(FR-013) | 件数を数える処理は読み取り専用のトランザクションで、`markRead` を呼ばない。画面も既読化の API を呼ばない | 一覧を取得しても本人の未読の件数が変わらない(結合)。新しい反応の一覧を開いても印が消えない(E2E) |
| T8 | 件数がログ・共有・外部に出る(FR-011) | 新しいログを加えない。要求のログは既存どおりルートのパターン・状態コード・時間だけ。共有(006)の応答は変えない | 既存の log-safety のテストに、一覧の取得でログに件数が出ないことを加える。共有の応答のキーは変わらない |
| T9 | アイコンの読み込みで外部へ接続する(憲章 III) | 吹き出しは `icons.tsx` の SVG(JS の中の要素)で描く。画像・フォント・CDN を使わない。CSP を変えない | CSP のテストがそのまま通る。E2E でページの要求先が同じ配信元だけ |
| T10 | ニックネームを含む読み上げ用の名前によるスクリプトの実行(憲章 I) | React のテキスト・属性としてだけ渡す(`dangerouslySetInnerHTML` を使わない) | `<script>` を含むニックネームが名前に文字として入る(単体) |
| T11 | `PUT …/like` の `likeCount` から、閲覧を許可されていない情報が漏れる | `likeCount` は既存の `resolveViewableDiary` を通り、本人でないことを確かめた後に、閲覧者に見える分だけを数える。拒否の応答(404・409・422・429)は変えない | 拒否の応答の本文が変わらない。ブロックの相手の「いいね」が `likeCount` に含まれない |
| T12 | 件数の計算で一覧が遅くなり、利用できなくなる | 1ページの日記の反応だけを1回ずつ読む(日記ごとに問い合わせない)。計測して ADR-0019 に記録し、見積もりを大きく超えれば人間に相談する | T027 の計測 |

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| 原則 | 判定 | 根拠 |
|------|------|------|
| I. セキュリティ最優先 | ✅ | 上の「扱うデータ・想定される脅威・対策」。件数は閲覧の判定を通った日記についてだけ求める。新しい入力を作らない |
| II. サーバー保存とデータの最小化 | ✅ | 新しい保存項目・個人情報なし。件数は保存せず、要求のたびに既存の行から数える。端末に保存しない |
| III. プライバシー保護 | ✅ | 件数は閲覧者が閲覧画面で見られる分だけで、許可の範囲を広げない。外部送信・新しいログなし。アイコンは同じ配信元の SVG。プライバシーの説明を改める(FR-015)。提供範囲の変更を ADR-0019 に記録 |
| IV. データの保全と可搬性 | ✅ | 保存形式・エクスポートを変えない。「いいね」は取り消せる操作で確認不要(011) |
| V. TDD | ✅ | tasks.md で各実装の前にテストのタスクを置く。仕様の変更で期待値を変える既存のテストは、tasks.md の「既存のテストの変更」に理由を記録する |
| VI. シンプルさ | ✅ | 新しいエンドポイント・依存・設定項目・保存項目なし。件数のキャッシュ・自動更新を作らない。`DiaryList` の `linkToView` は全画面で常に有効なため属性ごと削除する |
| VII. DRY | ✅ | 「閲覧者に見える反応か」の判定を `reactions/visibility.ts` の1箇所に移し、閲覧画面の項目と件数で共有する。日記カードの表示の規則は `CardReactions` の1箇所。読み上げ用の名前の組み立ては1つの関数 |
| VIII. 明示的なエラー処理 | ✅ | 件数の失敗は一覧の失敗にし、0 で隠さない。「いいね」の失敗は表示を変えずに示す |
| Web プラットフォーム要件 | ✅ | キーボードの順序(「いいね」→「コメントを見る」)、読み上げで件数と対象の日記が分かる名前、320px で横スクロールなし、外部フォントなし |

**ADR**: `docs/adr/0019-reaction-counts-on-diary-cards.md` を計画の段階で作成した(Status: 提案。計測の結果を記録した後に採択)。012・ADR-0013・ADR-0015 では「アプリの正規の応答からは、本人以外は件数の集約を得られない」としており、一覧で件数を返すことはこの提供範囲を変えるセキュリティに関わる設計判断であるため(憲章「ADR」)。番号は、019(未マージの `019-passkey-email-login`)が 0018 を使用済みのため 0019 とした。ADR-0013・ADR-0015 の本文は書き換えず、Status に注記だけを足す。

**Phase 1 後の再確認**: data-model.md・contracts/ の設計でも違反なし。Complexity Tracking は空。

## Project Structure

### Documentation (this feature)

```text
specs/020-diary-card-reactions/
├── plan.md              # この計画
├── research.md          # Phase 0
├── data-model.md        # Phase 1
├── quickstart.md        # Phase 1
├── contracts/
│   ├── api.md           # 一覧の応答と PUT …/like の応答の差分
│   └── ui.md            # 日記カード・閲覧画面の「いいね」ボタンの差分
├── checklists/requirements.md
└── tasks.md             # /speckit-tasks

docs/adr/
└── 0019-reaction-counts-on-diary-cards.md   # 計画の段階で作成(提案)
```

### Source Code (repository root)

```text
packages/shared/src/
└── api.ts                         # ReactionCounts・CountedDiary・CountedDiaryPage を追加。ListedDiary・LikeState を拡張

apps/server/src/
├── reactions/visibility.ts        # 新規: hiddenWriters(routes.ts から移動)と countVisibleReactions
├── reactions/routes.ts            # hiddenWriters を visibility.ts から使う。PUT …/like の応答に likeCount
├── social/feed.ts                 # 一覧の各項目に likeCount・commentCount(同じトランザクション)
└── diaries/own-list.ts            # お気に入り・新しい反応の一覧の各項目に likeCount・commentCount

apps/server/tests/integration/
├── reaction-counts.test.ts        # 新規: 件数の規則・一致・範囲・改ざん・既読化しない
└── (既存の変更) list-likes / feed-date / favorite-visibility / likes / log-safety

apps/web/src/
├── components/icons.tsx           # CommentIcon(吹き出し)を追加
├── features/reactions/LikeButton.tsx     # アイコンと件数だけ。count と target を受け取る
├── features/reactions/LikeCount.tsx      # 新規: 押せない「♡ 件数」
├── features/reactions/CommentLink.tsx    # 新規: 吹き出し・「コメントを見る」・件数のリンク
├── features/reactions/CardReactions.tsx  # 新規: 日記カードの1行(いいね → コメントを見る)
├── features/reactions/ReactionsPanel.tsx # 閲覧画面のボタンに件数を渡す
├── features/social/DiaryList.tsx         # CardReactions を使う。linkToView を削除
├── features/social/FeedPage.tsx・UserPage.tsx・FriendsDiaries.tsx
├── features/favorites/FavoritesPage.tsx・features/reactions/NewReactionsPage.tsx  # linkToView の削除に追従
├── features/legal/PrivacyPage.tsx        # FR-015 の文言
└── styles.css                            # .card-reactions(横並び・折り返し)

apps/web/tests/
├── like-button.test.tsx・reactions-panel.test.tsx・social.test.tsx・favorites-page.test.tsx・new-reactions-page.test.tsx・diary-view.test.tsx・privacy.test.tsx(既存の変更)
└── card-reactions.test.tsx        # 新規: LikeCount・CommentLink・CardReactions

e2e/
├── diary-card-reactions.spec.ts   # 新規: US1〜US4、320px、axe、キーボード
└── (既存の変更) list-likes / diary-reactions / calendar-friends / diary-favorites / toolbar
```

**Structure Decision**: 既存の npm workspaces の構成にそのまま追加する。新しいディレクトリは作らない。

## Complexity Tracking

> 違反なし。
