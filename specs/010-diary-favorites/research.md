# Research: 日記のお気に入り登録・お気に入り一覧・カレンダーの星マーク

**Feature**: `010-diary-favorites` | **Date**: 2026-12-06 | **Spec**: [spec.md](./spec.md)

Technical Context に `NEEDS CLARIFICATION` は残っていない。以下は、既存コード(`apps/server/src/diaries/`、`apps/server/src/social/`、`apps/web/src/features/`)と憲章に照らして計画で決めた設計上の判断である。新しい実行時依存は追加しない(§12)。

---

## §1 印の保存場所: 暗号化した内容(content_enc)の JSON に入れる

- **Decision**: お気に入りの印は `diaries.content_enc` の JSON(現在は `{ style, body, weather? }`)に `favorite` として入れ、本文と一緒に AES-256-GCM で暗号化する。平文の列、別テーブル、別の暗号文の列は追加しない。
- **Rationale**:
  - FR-012 と憲章 II により、印は日記データとして暗号化する(例外は日付のみ)。008 のスタイル(ADR-0011)と同じ置き場所で、AAD(`diary.content:<id>`)と鍵のバージョン管理をそのまま使える。
  - 日記の内容と同じ暗号文に入っているため、内容を返せる場所(= 閲覧を許可された場所)でしか印を復号できない。閲覧可否の判定を印のために書かずに済む(§5、憲章 VII)。
  - 日記の削除・退会では行ごと消えるため、印の削除の処理が要らない(FR-009)。
  - DDL を変えないため、マイグレーションファイルが要らない(§3)。
- **Alternatives considered**:
  - **平文の `is_favorite` 列**: 一覧・カレンダーを SQL で絞り込めるが、印が平文になり FR-012 に反する。不採用。
  - **`diary_favorites` テーブル(行の有無で印を表す)**: 行の有無そのものが印であり、暗号化できない。不採用。
  - **専用の暗号文の列 `favorite_enc`**: 一覧で読むバイト数は減るが、(a) 既存の行に値を入れるには鍵が必要で、SQL のマイグレーションでは埋められない。NULL を「お気に入りでない」とすると、NULL の行が「お気に入りでない」と DB から分かってしまう。(b) 同じ行の暗号文は鍵のバージョンを共有する(ADR-0002 の実装結果)ため、印だけを書き換えることはできず、結局すべての暗号文を封印し直す。利点が一覧の読み込み量だけで、上の欠点に見合わない(§6 で量を見積もった)。不採用。

## §2 印の値: 固定長の `0` / `1` を必ず持たせる

- **Decision**: 保存する JSON では `favorite` を `0`(お気に入りでない)または `1`(お気に入り)とする。書き込むときは値にかかわらず必ずキーを持たせる。API・画面・エクスポートでは `boolean` として扱い、変換は `apps/server/src/diaries/repository.ts` の1箇所で行う。
- **Rationale**: AES-GCM は平文の長さを保つ。`true`(4文字)/ `false`(5文字)や「お気に入りのときだけキーを持つ」形では、登録の前後で暗号文の長さが変わり、DB のダンプやバックアップを比べるだけで印が分かる(plan.md T2)。`0` / `1` なら長さが同じになる。
- **Alternatives considered**: `boolean` のまま固定長の詰め物を加える: 同じ効果だが、詰め物の規則を別に持つことになる。不採用。

## §3 既存データのマイグレーション: DDL を変えず、旧形式を読み込みで解釈する

- **Decision**:
  - DDL の変更はなく、マイグレーションファイルを追加しない。既存の行の暗号文は、利用者の操作(編集・登録・解除)があるまで書き換えない。
  - 保存済みの JSON の解釈を `readStored`(現在の `readContent` を拡張)の1箇所にまとめる:
    - `style` なし(008 より前)→ 絵日記、`favorite` なし → `0`(お気に入りでない)。
    - `favorite` が `0` / `1` 以外(`true`、`"1"`、`null` など)→ 不正な内容として例外にする(憲章 VIII。既定値で補わない)。
  - 旧形式の行に書き込むとき(編集・登録・解除)は、現在の形式(`style` と `favorite` を持つ JSON)で封印し直す。
- **Rationale**: FR-011(既存の日記はすべてお気に入りでない、内容を変えない)。008 で採った「既存の行は書き換えず、読み込みで解釈する」方針と同じで、移行の失敗で内容を失う危険がない(憲章 IV)。鍵を使う一括の書き換えは、マイグレーションに暗号鍵を持ち込むことになり、運用と障害時の切り分けが複雑になる(憲章 VI)。
- **テスト**(憲章 IV「保存形式の変更にはマイグレーションとそのテスト」): 010 より前の形式(`{ style, body, weather }`)と 008 より前の形式(`{ body, weather }`)の暗号文を直接入れた行について、(1) 閲覧・一覧・カレンダー・エクスポートで `favorite: false` になり、(2) 読み込みで暗号文のバイト列が変わらず、(3) 登録すると現在の形式で封印し直され、内容・画像が元と一致する。既存の `diary-style-migration.test.ts` の補助(`migrateAll` など)をそのまま使う。

## §4 書き込みの直列化と、登録・解除でも `updated_at` を更新すること

- **Decision**:
  - 登録・解除(`setFavorite`)と編集(`updateDiaryFromForm`)は、どちらも1つのトランザクションの中で `SELECT … FOR UPDATE` で行を読み、内容を変えて、同じ行の暗号文(内容と、絵日記なら画像)を現在の鍵で封印し直して `UPDATE` する。repository に `withLockedDiary(deps, userId, date, fn)` を設け、両方がこれを使う。
  - 編集で送られた画像の処理(`processImage`)はロックを取る前に済ませ、ロックの時間を短くする。
  - 登録・解除でも `updated_at` を更新する。登録・解除の結果がすでにその状態のとき(冪等な要求)は書き込まず、`updated_at` も変えない。
- **Rationale**:
  - 印と内容が同じ暗号文にあるため、ロックがないと「編集が読んだ古い印で、登録を上書きする」「登録が読んだ古い内容で、編集を上書きする」競合が起きる。前者は FR-008、後者は憲章 IV に反する。spec の「同時の登録・解除は最後の操作の結果」は、ロックによる直列化で満たせる。
  - 1行の暗号文は鍵のバージョンを共有する(ADR-0002)ため、印だけを書き換えることはできない。既存の `updateDiary`(内容と画像を同じ鍵で封印し直す)をそのまま使う。
  - `updated_at` を変えずに暗号文だけが変わると、DB の変化を比べた人に「印の操作」と「編集」を見分けられる(plan.md T3)。編集と同じ更新にすると見分けられない。`updated_at` は画像の URL(`?v=`)にしか使われず、画面には表示しないため、利用者に見える影響はない(画像のキャッシュが1回無効になるだけ)。
- **Alternatives considered**:
  - 楽観的な排他(`WHERE updated_at = ?` で失敗したらやり直す): 実装は軽いが、やり直しの処理とテストが増える。日記は本人しか書かず競合は稀なので、行ロックで十分。不採用。
  - 登録・解除で `updated_at` を変えない: T3 の推測を許す。不採用。

## §5 閲覧可否の判定の一元化(憲章 VII)

- **Decision**:
  - 印は `Diary` 応答の `favorite: boolean` としてだけ外に出す。`toDiary(row, stored, author)` が `stored.favorite` を写す唯一の場所とする。
  - `toDiary` を呼ぶ場所(既存)は次のとおりで、どれも既存の閲覧判定を通っている。印のために判定を追加・複製しない。
    - `GET /users/:handle/diaries/:date` → `viewable()` → `canViewDiaries`
    - `GET /feed`、`GET /users/:handle/diaries` → `viewableOwnerCondition`
    - `POST`・`PUT /me/diaries`(本人)
  - 新しいエンドポイント(`PUT /me/diaries/:date/favorite`、`GET /me/favorites`、`GET /me/diaries` の `favoriteDates`)は、すべてセッションの本人の `userId` で行を絞り、`:handle` を受け取らない。
  - `viewableOwnerCondition` に変更が入った場合に印の扱いも追従することを、`favorite-visibility.test.ts` で固定する(承認済み・未承認・ブロック(両方向)・非公開・フォロー解除・退会・未ログイン)。
- **Rationale**: spec の FR-013a は「閲覧を許可されている日記1件ごとの印だけ」。日記を返せる条件と印を返せる条件は同じ知識なので、同じ1箇所に置く(憲章 VII)。印が日記と同じ暗号文に入っているため(§1)、構造的にも別経路で漏れにくい。

## §6 お気に入り一覧の取得: 本人の日記を新しい順に走査し、復号して絞り込む

- **Decision**:
  - `GET /me/favorites?limit=&cursor=` は、本人の日記を `(diary_date DESC, id DESC)` の順に `diaryListColumns`(画像の暗号文は読まない)で 100 件ずつ読み、内容を復号して `favorite` の行を集め、`limit + 1` 件たまるか行がなくなるまで続ける。応答は既存の `DiaryPage`(`items`、`nextCursor`)。
  - カーソルの形式・`limit` の上限(50、既定 20)は `/feed` と同じにする。`querySchema`・`encodeCursor`・`decodeCursor` を `apps/server/src/social/feed.ts` から `apps/server/src/diaries/cursor.ts` へ移し、両方から使う(憲章 VII)。
- **Rationale**: 印は暗号化されているため SQL で絞り込めない(§1)。見積もり: 10年分(3,650件)の日記で、内容の暗号文は1件あたり最大で約 1.3KB(400書記素 × 最大 3 バイト + JSON)、合計約 5MB、AES-GCM の復号は1件あたり数マイクロ秒。最悪(お気に入りが最も古い日記だけ)でも1要求でこの量であり、1 秒以内に収まる。利用者は自分1人の日記だけを走査するため、ほかの利用者の負荷にならない。
- **Alternatives considered**:
  - 全件を一度に返し、ページ分けしない: 最初の表示までの量が件数に比例して増える。spec の前提(みんなの日記の一覧と同じ方式)にもそろわない。不採用。
  - 印の索引を平文で持つ: §1 のとおり不採用。

## §7 エラー応答・件数で印や日記の存在を推測させない

- **Decision**:
  - `PUT /me/diaries/:date/favorite` は、(1) 本文の検証(`{ favorite: boolean }` 以外は 422)、(2) 日付の形式が不正なら 404、(3) 本人の日記がなければ 404、の順に判定する。404 の本文は既存の `errors.notFound()` と同じ。他人の日記を指定する手段はない。
  - 状態コード・エラーの種類・ヘッダーを、印の値で変えない。冪等な要求(登録済みを登録)も 200 で、結果の状態を返す(spec の Edge Cases)。
  - 本人以外が呼べる応答(`/feed`、`/users/:handle/diaries`、`/users/:handle/diaries/:date`)には件数・合計・「お気に入りがあるか」の集約を入れない。`Diary.favorite` 以外のキーを増やさない。
- **Rationale**: spec の Edge Cases(存在を推測できる情報を返さない)と FR-013a。Spec Lead の依頼(件数・日付の集約・エラー応答の違いを脅威として明記)を plan.md T4〜T6 に記した。
- **残るリスク**: 承認済みフォロワーは、閲覧できる日記を1件ずつ開いて印を数えられる。これは閲覧を許可された日記1件ごとの印を見ることの積み重ねであり、人間の回答(Q2)と spec の憲章 III の照合で許容された範囲である。サーバーが集約を作って渡すことはしない。

## §8 カレンダー: `GET /me/diaries?month=` に `favoriteDates` を加える

- **Decision**: 応答を `{ dates: string[], favoriteDates: string[] }` にする。`favoriteDates` は `dates` の部分集合で、日付の古い順。その月の行を `diaryListColumns` で読み、内容を復号して求める(最大 31 件)。
- **Rationale**: 既存の1回の要求で月を表示する方式を変えない(憲章 VI)。本人だけのエンドポイント(`/me`)なので、日付の集約を本人以外に渡さない(T5)。
- **Alternatives considered**: `dates` を `{ date, favorite }[]` に変える: 既存の契約を壊し、変更が大きい。不採用。

## §9 エクスポート・インポート: schemaVersion 3

- **Decision**:
  - エクスポートの各日記に `favorite: boolean` を必ず含め、`schemaVersion` を 3 にする。
  - インポートは 1・2・3 を受け付ける。1・2 の日記はすべて `favorite: false`。3 では `favorite` を日記ごとに検証し、`boolean` でない(キーがない場合を含む)日記は取り込まず、理由「お気に入りの値が正しくありません」を示す(FR-010、US5-3)。
  - 取り込みは既存の作成 API(`POST /me/diaries`)に任意の項目 `favorite`(`'true'` / `'false'`)を加えて1要求で行う。お気に入りを別の要求で付けると、2つ目の失敗で状態が食い違うため。
  - 既存の日付はスキップ(既存の動作)し、お気に入りの状態も変えない。
- **Rationale**: 2 のまま `favorite` を足すと、2 だけに対応する古いインポーター(Zod の `object` は未知のキーを捨てる)が、お気に入りを黙って捨てて取り込んでしまう(plan.md T12、憲章 VIII)。バージョンを上げれば古いインポーターは読み込まずに失敗を示す。
- **Alternatives considered**: 作成後に `PUT …/favorite` を呼ぶ: 要求が2つになり、途中の失敗で不整合が起きる。不採用。

## §10 画面: 切り替えボタンと表示専用の星マークを分ける

- **Decision**:
  - `FavoriteToggle`(本人の日記の閲覧画面のみ): `<button type="button" aria-pressed={favorite}>` で、表示は「★ お気に入り」/「☆ お気に入りに登録」。押すと `PUT` を送り、**成功の応答を受けてから**表示を変える(楽観的な更新をしない。US1-5、FR-015)。送信中は二重送信を防ぐため無効にする。失敗は既存の `ErrorMessage` で示す。公開設定が公開のとき、近くに「公開中は、承認済みのフォロワーにもお気に入りの星マークが表示されます」を表示する(FR-013b)。公開設定は既存の `Me.visibility` を使う。
  - `FavoriteStar`(表示専用): `<span role="img" aria-label="お気に入り">★</span>`。`DiaryCard` の見出しに置き、本人・フォロワーの両方の一覧・閲覧画面・お気に入り画面で使う(FR-006、FR-013)。
  - お気に入り画面は `DiaryList` を `path="/me/favorites"` で再利用する。空のとき「お気に入りの日記はまだありません。日記を開いて「お気に入りに登録」を押すと、ここに表示されます。」。読み込みの失敗は `DiaryList` の既存の動作(`items` が `null` のまま、エラーを表示)で、空の一覧と区別される(US2-7)。
  - カレンダーの日のリンクに `★` を加え、`aria-label` を「◯月◯日 絵日記あり お気に入り」にする(色に頼らない。FR-006)。
- **Rationale**: 本人の操作とフォロワー向けの表示を分け、フォロワーには操作を出さない(FR-003a、US4-3)。トグルボタンは WAI-ARIA の標準のパターンで、キーボードと読み上げに対応する(FR-003)。既存の部品の再利用(憲章 VI・VII)。
- 星の記号(`★`)はフォントに依存しない Unicode の文字で、画像やアイコンフォントを追加しない(CSP・同一配信元の要件を変えない)。

## §11 共有(006)に印を含めない

- **Decision**: `apps/web/src/features/share/share-content.ts` の `ShareFields` に `favorite?: never` を加え、`Diary` をそのまま渡すと型エラーになるようにする。共有の画像の描画にも星を描かない。
- **Rationale**: 006 FR-008(共有の内容は画像・日付・天気・文章)と spec の判断。既存の `author?: never; imageUrl?: never` と同じ方法。

## §12 依存関係

- **Decision**: 追加しない。行ロックは drizzle-orm の `transaction` と `.for('update')`、星は Unicode の文字、走査とカーソルは既存のコードで足りる。

## §13 ADR

- **Decision**: 保存形式の決定(印の置き場所、固定長の値、旧形式の解釈、行ロック、登録でも `updated_at` を更新、エクスポート形式 3)を `docs/adr/0012-diary-favorites.md` に記録する(計画の段階で作成)。
