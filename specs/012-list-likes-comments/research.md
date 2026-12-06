# Research: 一覧での「いいね」と閲覧画面へのコメント導線

Technical Context に NEEDS CLARIFICATION はない。以下は設計上の判断の記録である。

## §1 一覧の「いいね」の状態をどう渡すか

- **Decision**: `GET /feed` と `GET /users/:handle/diaries` の各項目に `liked: boolean` と `canLike: boolean` を加える(`ListedDiary = Diary & { liked; canLike }`)。既存のキーは変えない(後方互換)。
- **Rationale**:
  - 一覧と同じ要求・同じトランザクションで、閲覧判定(`viewableOwnerCondition`)を通った日記についてだけ状態を求められる。閲覧できない日記の状態が漏れる経路を作らない(脅威 T3)。
  - 1ページに1回の問い合わせで済み、日記ごとに要求を送る必要がない。
  - `canLike` をサーバーが決めることで、本人の日記に操作を出さない判定を、011 の `LikeList.canLike` と同じくサーバー側に置く。
- **Alternatives considered**:
  - 各日記で 011 の `GET …/likes` を呼ぶ: 要求が日記の数だけ増え、さらに応答に他の利用者の「いいね」(ニックネーム・アバター)が含まれ、FR-002(本人の状態だけ)に反する。却下。
  - 新しいエンドポイント `GET /me/likes?diaries=…` で状態だけを返す: 任意の日記を指定できる入力ができ、閲覧判定を別に行う必要がある(T3 の面が増える)。却下。
  - 共通の `Diary` 型に `liked` を加える: 閲覧画面・お気に入り一覧・新しい反応の一覧・作成/更新の応答にも影響し、FR-010 に反する。却下。

## §2 閲覧者の `liked` の求め方

- **Decision**: `reactions/repository.ts` に `likedDiaryIds(deps, diaryIds, viewerId, db)` を追加する。`diaryIds` は一覧のページの日記 ID(最大50件)。各日記の `authorTag(deps, diaryId, viewerId)` を計算し、`diary_likes` を `diary_id IN (…) AND author_tag IN (…)` で問い合わせる。一致した行は既存の `readLike` で復号し、`author_tag` の検査に加えて中身の `userId === viewerId` を確かめ、不一致は `invalidStored()` で失敗にする。返り値は `Set<diaryId>`。
- **Rationale**:
  - `author_tag` は日記ごとの HMAC 仮名(011 research.md §5)で、`insertLike`・`deleteLike` も同じ仮名で一意性・削除を判定している。同じ仮名で読むことで、閲覧画面と一覧の状態が常に一致する(SC-003)。
  - 他の利用者の行は `author_tag` が一致しないため読まれない(脅威 T1)。日記ごとに値が違うため、日記をまたいで同じ人の行を結び付けることにもならない。
  - 復号は一致した行(閲覧者自身のもの、最大50行)だけで済む。全件を復号する 011 の `GET …/likes` より軽い。
  - 改ざんの検出は 011 の `readLike` の方針と同じ(脅威 T7、憲章 VIII)。
- **Alternatives considered**:
  - 一致した行の存在だけで判定し、復号しない: 速いが、011 の他の読み取りと改ざんの検出の方針がそろわない。50行の復号は負担が小さいため、方針をそろえる方を選ぶ。
  - `listLikes` で全件を復号して閲覧者の行を探す: 他人の行を復号することになり、最小化の観点で不要。却下。

## §3 一覧の取得と状態の読み取りの一貫性

- **Decision**: `social/feed.ts` の `page()` を、一覧の行の取得と `likedDiaryIds` を1つの読み取り専用トランザクション(`repeatable read`)で行うよう変える。`page()` は実行するデータベース(トランザクション)を引数で受け取る。
- **Rationale**: 011 の `GET …/likes` と同じ方針。一覧の取得と状態の取得の間に関係が変わっても、同じ時点の状態で応答する。
- **Alternatives considered**: トランザクションなしで2回問い合わせる: 実害は小さいが、011 と方針がそろわない。却下。

## §4 「いいね」の操作のエンドポイントと回数制限

- **Decision**: 一覧からの操作は 011 の `PUT /users/:handle/diaries/:date/like`(本文 `{ liked }`)をそのまま使う。サーバーの変更はない。
- **Rationale**:
  - 毎回 `resolveViewableDiary` を通り(FR-005)、拒否は既存の 404 で存在しない日記と同じ(011 FR-005、US3)。
  - 回数制限 `like-toggle`(1分に30回、キーは利用者 ID)が閲覧画面と一覧で同じものになり、合算は追加の実装なしで満たされる(Spec Lead の申し送り、011 FR-018)。
  - 未読の印・暗号化・同時操作の冪等性(`onConflictDoNothing`)も同じ。
- **Alternatives considered**: 一覧専用のエンドポイント: 制限の合算のために同じ名前を共有する必要があり、規則が2箇所になる(憲章 VII)。却下。

## §5 画面の構成

- **Decision**:
  - `DiaryList` に `likes?: boolean` を加える。`true` のとき、`item.canLike` の項目に `LikeButton` を描画する。`FeedPage`・`UserPage` だけが `likes` と既存の `linkToView` を有効にする。
  - `LikeButton` に任意の `label?: string`(読み上げ用の名前)を加える。指定しないときは今の動作(名前「いいね」)のまま(閲覧画面は変えない)。一覧では `いいね(<ニックネーム>さんの<日付>の日記)` を渡す。見える文字「いいね」で始まるため WCAG 2.5.3 を満たす。
  - 一覧の「この日記を開く」の名前は、010 の方式(`この日記を開く(<日付>)`)のままとする。みんなの日記の一覧では日付が同じ日記が複数の人から並びうるため、`likes` を有効にした一覧ではニックネームを加えて `この日記を開く(<ニックネーム>さんの<日付>の日記)` とする。お気に入り一覧・新しい反応の一覧の名前は変えない(FR-010)。
  - `LikeButton` の `onChange` で、`DiaryList` の `items` の該当項目の `liked` を更新する。「もっと見る」は既存のとおり配列に追加するため、表示中の状態は失われない(FR-008)。
  - コメントの内容・件数・投稿欄は一覧に置かない(FR-004)。
- **Rationale**: 011 の `LikeButton`(楽観的な更新をしない、429 の文言、キーボード操作のフォーカス復帰)を再利用し、失敗時の挙動を閲覧画面とそろえる(FR-007、憲章 VII)。対象の日記が読み上げで分かる名前は FR-011 の要件。
- **Alternatives considered**:
  - 各日記を `<article aria-labelledby>` で囲み、ボタンの名前は「いいね」のまま: スクリーンリーダーによってはボタンの移動で文脈が読まれず、どの日記か分からない。却下。
  - 楽観的な更新: 失敗時に表示を戻す処理が必要で、成功したように一瞬見える(FR-007、SC-008)。却下。

## §6 依存関係

- **Decision**: 追加なし。既存の React・Hono・drizzle-orm・Zod で足りる。脆弱性の状況は既存の品質ゲート(`npm audit`)のまま。

## §7 既存テストの変更

- `apps/web/tests/social.test.tsx` の「does not show the open-diary link on the feed or the user page」と「does not show the open-diary link on the user page (010)」は、本仕様(FR-003)で一覧に「この日記を開く」を置くことになるため、期待値を「リンクがあり、名前に日付とニックネームを含む」に変える。期待値を緩めるのではなく、仕様の変更に合わせて厳密に確かめる(憲章 V。理由を tasks.md とコミットメッセージに記録)。
- サーバーの既存の一覧のテスト(`feed.test.ts`、`favorite-visibility.test.ts`)は、項目の一部のキーだけを検査しているため変更しない見込み。変更が必要になった場合は理由を tasks.md に記録する。
