# Research: 日記スタイルの切り替え(絵日記・テキスト日記・1行日記)

**Feature**: `008-diary-entry-styles` | **Date**: 2026-12-05 | **Spec**: [spec.md](./spec.md)

Technical Context に `NEEDS CLARIFICATION` は残っていない。以下は、既存コードと憲章に照らして計画で決めた設計上の判断である。新しい実行時依存は追加しない(§12)。

---

## §1 スタイルの保存場所: 暗号化した内容(content_enc)の JSON に入れる

- **Decision**: スタイルは `diaries.content_enc` の JSON(現在は `{ body, weather }`)に `style` として入れ、本文・天気と一緒に AES-256-GCM で暗号化する。平文の列は追加しない。値は `picture`(絵日記)、`text`(テキスト日記)、`line`(1行日記)。
- **Rationale**:
  - FR-016 と憲章 II により、スタイルは日記データとして暗号化する(例外は日付のみ)。
  - 既存の暗号化の単位(`diary.content:<id>` の AAD)と鍵のバージョン管理をそのまま使え、暗号文を増やさない(憲章 VI)。
  - スタイルで検索・絞り込みする要件はない(スコープ外)。平文の列にする理由がない。
- **Alternatives considered**:
  - `style` の平文の列(pg の enum)を追加し、CHECK 制約で画像の有無と整合させる: DB で整合を保証できるが、スタイルが平文になり FR-016 に反する。不採用。
  - スタイル専用の暗号文の列を追加する: 暗号文と AAD が増えるだけで利点がない。不採用。

## §2 画像の列: `image_enc` を NULL 可にする

- **Decision**: `diaries.image_enc` の `NOT NULL` を外す(マイグレーション `0002`)。絵日記は画像の暗号文を持ち、テキスト日記と1行日記は `NULL` とする。
- **Rationale**: 画像のないスタイルで画像を保存しない(FR-005、SC-005、憲章 II)。空のバイト列などの代わりの値で埋めると、「画像がない」ことを既定値で隠すことになる(憲章 VIII)。
- **整合の保証**: スタイルは暗号化されているため、DB の CHECK 制約では「`picture` ⇔ `image_enc IS NOT NULL`」を保証できない。代わりに、読み込み時(`readContent` の後)に整合を検査し、一致しなければ例外にして処理を止める(憲章 VIII。§4)。書き込みは、スタイルと画像の組み合わせを型(判別共用体)で表し、組み合わせの誤りをコンパイル時に防ぐ。
- **Alternatives considered**: 画像を別テーブルに移す: 構造の変更が大きく、既存データの移動が必要になる。不採用(憲章 VI)。

## §3 既存データのマイグレーション: DDL だけを変え、既存の行は書き換えない

- **Decision**:
  - `0002_diary_styles.sql`(drizzle-kit で生成)は `ALTER TABLE "diaries" ALTER COLUMN "image_enc" DROP NOT NULL;` の1文だけとする。
  - 既存の行の暗号文は書き換えない。`style` を持たない内容の JSON(`{ body, weather }`)は「この機能の追加前の形式」として、読み込み時に `picture` と解釈する。新しく保存・更新した行だけが `style` を持つ。
- **Rationale**:
  - FR-013「既存の日記はすべて絵日記として扱い、内容は変えない」に最も素直に従う。既存の行は必ず画像を持つ(001 FR-009)ため、`picture` の条件を満たす。
  - 既存データの書き換えには、マイグレーションの中で暗号鍵を使って全件を復号・再暗号化する仕組みが必要になる。drizzle の SQL マイグレーションでは鍵を扱えず、別の実行手順と失敗時の復旧が必要になる。書き換えないほうが、データを失う経路が少ない(憲章 IV、VI)。
  - 「`style` がない = `picture`」は、spec(FR-013、Clarifications)で定義された旧形式の解釈であり、エラーを隠す既定値ではない(憲章 VIII)。`style` がなく、かつ画像もない行は、旧形式としてもあり得ないため例外にする(§4)。
- **テスト(憲章 IV、開発ワークフロー「既存データを使った動作確認」)**:
  - 結合テストで、空のデータベースに `0000`〜`0001` までを適用し、旧形式の内容と画像を持つ行を既存の暗号化の方法で入れてから、`0002` を含むすべてのマイグレーションを適用する。その後、API の閲覧・カレンダー・一覧・エクスポート・編集で、旧形式の日記が絵日記として、画像・文章・日付・天気を変えずに扱えることを確かめる(SC-003)。
  - マイグレーションの途中までを適用する方法: drizzle の migrator にテスト用の一時フォルダー(`0000`、`0001` と、その2件だけの `meta/_journal.json`)を渡す。テスト用のデータベースは既存の `global-setup.ts` と同じ方法で、テストの中で別名(`*_migration_test`)で作り直す。
  - `verify-restore`(005)は、`image_enc` が `NULL` の行で画像の復号を確かめないようにし、テキスト日記・1行日記を含む復元を確かめる。
- **Alternatives considered**:
  - 起動時またはマイグレーション後のスクリプトで全件を `style: 'picture'` 付きに再暗号化する: 上記の理由で不採用。
  - 内容の JSON に `version` を持たせる: `style` の有無で旧形式を判別でき、追加の項目は要らない(憲章 VI)。不採用。

## §4 内容の JSON の検証: 共有スキーマで読み込み時にも検証する

- **Decision**: 保存する内容の形を次のとおりとし、`readContent` は復号した JSON を Zod のスキーマで検証する(現在は `as DiaryContent` のキャストのみ)。

  | スタイル | 保存する JSON | `image_enc` |
  |---|---|---|
  | (旧形式) | `{ "body": "...", "weather": "sunny" }` | NOT NULL |
  | `picture` | `{ "style": "picture", "body": "...", "weather": "sunny" }` | NOT NULL |
  | `text` | `{ "style": "text", "body": "...", "weather": "sunny" }` | NULL |
  | `line` | `{ "style": "line", "body": "...", "weather": "sunny" }` または `{ "style": "line", "body": "..." }` | NULL |

  - 天気のない1行日記は、`weather` のキーを持たない(`null` も入れない。持っていないデータを作らない。憲章 II)。
  - 検証に失敗した場合と、スタイルと `image_enc` の有無が一致しない場合は、内容を含まない固定のメッセージで例外にする(憲章 III・VIII)。ログには日記の ID だけを出す。
- **Rationale**: 保存の経路が複数(作成・更新・旧形式)になるため、復号した値を型のキャストだけで信じず、整合を保証する(憲章 I・VIII)。

## §5 スタイルごとの規則: `packages/shared` の1箇所に定義する

- **Decision**: `packages/shared/src/schemas.ts` に次を追加し、サーバー(作成・更新)、Web(記入画面・インポート)が同じものを使う(憲章 VII)。
  - `DIARY_STYLES = ['picture', 'text', 'line'] as const`、`diaryStyleSchema`、`type DiaryStyle`
  - `LINE_BODY_MAX = 50`、`lineBodySchema`(空白のみは `empty`、改行 `\n`・`\r` を含むと `line_break`、書記素で 50 を超えると `too_long`)
  - `STYLE_RULES`: スタイルごとの「画像の要否(`required` / `forbidden`)」「天気の要否(`required` / `optional`)」「文章の上限」「改行の可否」。テキスト日記の上限は `BODY_MAX` を参照し、値を二重に持たない(FR-007)。
  - `diaryContentSchema`: `style` で判別する共用体(`picture` / `text`: `body: bodySchema`, `weather: weatherSchema`、`line`: `body: lineBodySchema`, `weather: weatherSchema.optional()`)。
- **改行の判定**: `\n` と `\r`(`\r\n` を含む)を改行とする。そのほかの制御文字は、既存の `bodySchema` と同じく拒否しない(001 の文章の扱いを変えない)。
- **Alternatives considered**: スタイルごとに別々のスキーマをサーバーと Web にそれぞれ書く: 知識の重複(憲章 VII)。不採用。

## §6 API: 既存のエンドポイントに `style` を追加する

- **Decision**: 詳細は [contracts/api.md](./contracts/api.md)。
  - `POST /api/v1/me/diaries` と `PUT /api/v1/me/diaries/:date` の multipart に、必須の `style` を追加する。
  - `text` と `line` で `image` を送った場合は、画像を処理せずに 422(`image` / `not_allowed`)で拒否する(FR-005、FR-017)。サーバーは受け取った画像を処理も保存もしない。
  - `line` では `weather` を省略できる。空文字の `weather` は「未選択」として扱う(既存のフォームの送り方と合わせる)。
  - `Diary` の応答に `style` を加え、`weather` は `line` のとき `null` になりうる、`imageUrl` は `picture` 以外で `null` とする。
  - 画像のエンドポイント(閲覧用 `GET /users/:handle/diaries/:date/image`、共有用 `GET /me/diaries/:date/image`)は、画像のない日記で 404 を返す(存在しない場合と同じ本文)。
- **`style` を必須にする理由**: 省略時に `picture` とみなすと、古い画面から送られた要求と、スタイルを付け忘れた要求を区別できず、既定値で隠すことになる(憲章 VIII)。デプロイ前に開いていた古い画面から保存すると 422 になるが、入力は書きかけとして端末に残り(003)、再読み込みで新しい画面から保存できる。
- **テスト用の補助の変更**: サーバーの結合テストの補助 `apps/server/tests/helpers/diaries.ts` の `diaryForm` は、既定で `style: 'picture'` を送るようにする。API の契約の変更(`style` の必須化)に合わせるもので、既存のテストの期待値は緩めない(憲章 V。tasks.md に理由を記録)。

## §7 スタイルの変更で画像を削除する: 確認は画面、削除の明示はサーバーでも求める

- **Decision**:
  - 画面: 保存済みの絵日記を `text` / `line` に変えて保存するとき、送信の前に確認ダイアログ(`window.confirm`。既存の削除・日付変更の確認と同じ方式)で「保存すると絵(画像)が削除され、元に戻せません」と示す。取り消した場合は要求を送らない(FR-015a、US5-2〜4)。
  - サーバー: `PUT` で保存済みの画像が消える変更(`picture` → `text` / `line`)には、multipart の `discardImage=true` を必須とする。ない場合は何も変えずに 422(`image` / `discard_required`)を返す。`discardImage=true` のとき、同じ `UPDATE` で `image_enc` を `NULL` にし、画像の暗号文を DB から消す。
- **Rationale**: 画像の削除は取り消せない(憲章 IV)。画面の確認だけに頼ると、画面の不具合や古い画面からの要求で、確認なしに画像が消えうる。サーバーでも削除の意思を明示させ、意図しない削除を防ぐ(憲章 I・IV)。項目1つで済み、複雑さは小さい。
- **バックアップ**: 削除した画像は、DB のバックアップ(最長30日。ADR-0002)からは期限まで消えない。これは日記の削除(001)と同じ扱いで、本機能で変えない。
- **Alternatives considered**: 確認を画面だけで行う: 上記の理由で不採用。画像を残して非表示にする: 人間の回答(Q3: A)と憲章 II により不採用。

## §8 記入画面: 1つの状態を共有し、タブは表示する欄だけを切り替える

- **Decision**:
  - 記入画面の状態は、`style`・`body`・`weather`・`image`(と、編集時の保存済みの画像の URL)を1組だけ持つ。タブの切り替えは `style` を変えるだけで、`body`・`weather`・`image` に触れない。これで「切り替えても消えない」「戻すと復元する」(FR-004、SC-002)を、状態のコピーなしに満たす。
  - 文章はスタイル間で共有する1つの値とする。1行日記で改行や上限超過がある場合は、文章を書き換えずに、その旨と超過量を示して保存を止める(FR-008、US2-3)。
  - 保存時は、選ばれている `style` で使う項目だけを `FormData` に入れる(FR-005)。`text` / `line` では `image` を入れない。`line` で天気が未選択なら `weather` を入れない。
  - タブの切り替えに通信を伴わない(Edge Cases)。
- **Alternatives considered**: スタイルごとに別々の文章を持つ: 「文章は書き換えずに保持」(US2-3)と合わず、切り替えると別の文章が現れて混乱する。不採用。

## §9 1行日記の入力欄: 1行の `textarea` で改行の入力を止める

- **Decision**: 1行日記の文章欄は `<textarea rows="1">` とし、`beforeinput` で `insertLineBreak` / `insertParagraph` を取り消す。貼り付け(`insertFromPaste`、`insertFromDrop`)では、貼り付ける文字列の改行(`\r\n`、`\r`、`\n`)を取り除いてから挿入する(Edge Cases「貼り付けで改行が含まれた場合」)。`maxlength` は付けない(上限を超えた入力を黙って切り詰めないため。FR-008)。
- **Rationale**:
  - `<input type="text">` は、値に含まれる改行をブラウザが自動で取り除く(値の正規化)。テキスト日記から切り替えたときに、保持している文章の改行が黙って消え、US2-3「文章は書き換えられずに保持」に反する。
  - `textarea` なら、切り替え前の文章の改行を保持したまま表示でき、利用者が改行を消すまで「改行があります」と示して保存を止められる。
  - Enter キーで送信しない(誤送信を防ぐ)。
- **Alternatives considered**: `<input type="text">`: 上記の理由で不採用。

## §10 天気の「選ばない」: 1行日記のときだけ選択肢を出す

- **Decision**: 天気の欄は 001 の4つの選択肢(ラジオボタン)のまま。1行日記のタブでは、選んだ天気を外せるよう、先頭に「なし」の選択肢(値は空)を加える。絵日記・テキスト日記では表示しない。表示では、天気のない1行日記の天気欄を空欄にする(FR-009)。
- **Rationale**: ラジオボタンは一度選ぶと外せないため、任意の項目には「選ばない」手段が要る。天気の選択肢そのもの(001 FR-013 の4つ)は変えない。

## §11 タブの UI: WAI-ARIA の Tabs パターンを標準の要素で作る

- **Decision**: `StyleTabs` を新しく作る。`role="tablist"`(`aria-label="日記のスタイル"`)、各タブは `<button role="tab" aria-selected aria-controls>`、選ばれているタブだけ `tabIndex=0`(roving tabindex)。左右の矢印キー・Home・End で移動し、移動と同時に選択する(自動選択)。欄の領域は `role="tabpanel"`(`aria-labelledby`)。
- **自動選択にする理由**: 切り替えは通信を伴わず、入力も失われないため、移動と同時に選んでも利用者の負担にならない(WAI-ARIA APG の推奨条件)。
- **Rationale**: FR-006、SC-007、憲章の Web プラットフォーム要件(キーボード操作、WCAG 2.1 AA)。新しい依存は使わない。

## §12 依存関係

- **Decision**: 追加しない。Zod(既存)、React(既存)、fflate(既存)、Canvas 2D・Web Share API(ブラウザの標準機能)で足りる。
- 脆弱性の状況: 依存関係を変えないため、新たな検査対象はない。品質ゲートの `npm audit` は従来どおり実行する。

## §13 書きかけ: 値の形に `style` を加え、旧形式は絵日記とする

- **Decision**:
  - IndexedDB の `diary-drafts` / `drafts`(バージョン 1)とキー(ADR-0007)は変えない。値の形を `{ date, style, body, weather, image }` にする。
  - 全スタイルの入力は §8 の1組の状態そのものなので、書きかけはその1組と、選ばれているスタイルを保持すれば足りる(FR-002、US2-4)。使っていない画像も保持する(spec「端末での保持」)。
  - `style` を持たない書きかけ(この機能の追加前に保持したもの)は `picture` として読み込む(既存の書きかけはすべて絵日記の記入画面で作られたため)。`style` が `DIARY_STYLES` 以外の値なら、読み込みを失敗として示し、書きかけを黙って捨てない(憲章 VIII)。
  - 空の書きかけの判定(`isEmptyDraft`)は変えない。スタイルを選んだだけの書きかけは保持しない(ADR-0007 の「空の書きかけは保持しない」と同じ)。
  - 保存の成功時は、その日付の書きかけを全スタイルの入力ごと消す(既存の `clearNewDraft` / `clearDraft`。US2-5)。ログアウト時の全消去も変えない。
- **編集の書きかけ**: 編集の書きかけ(キー `<user>:<date>`)にも `style` を保持し、開き直したときに書きかけのスタイルを選んだ状態にする。書きかけがなければ、保存されたスタイルを選ぶ(FR-015)。

## §14 表示: `DiaryPage` の絵の枠を任意にする

- **Decision**:
  - `DiaryPage` の `picture` を任意にし、渡さないときは絵の枠(`figure`)を描かない。テキスト日記は「絵の枠のない 002 のページ」になる(FR-003、FR-011)。
  - 1行日記は、同じページで日付欄・天気欄と、1行分の罫線の文章欄(表示では折り返して全文を表示)にする。修飾子のクラス(`diary-page--line`)で罫線の最小行数を1行にする。幅 360px で横スクロールが起きないことを E2E で確かめる(SC-006)。
  - 表示の部品 `DiaryCard` は `diary.style` で分岐する。閲覧画面・一覧・ユーザーページは `DiaryCard` を使っているため、1箇所の変更で FR-011 を満たす。カレンダー(`GET /me/diaries?month=`)は日付だけを返すため変更しない(FR-012)。

## §15 共有(006): 画像のない日記は「1枚の画像」と「テキスト」

- **Decision**:
  - `ShareDialog` の形式は、`picture` では従来どおり「1枚の画像」「画像とテキスト」、`text` / `line` では「1枚の画像」「テキスト」とする(FR-018、US4-1)。
  - 「1枚の画像」(`renderPageImage`)は、画像を受け取らない場合に絵の枠を描かず、ページの高さから絵の枠を除く(`layoutPage` に絵の有無を渡す)。描くのは日付・天気(ある場合のみ)・文章だけで、006 と同じく ID・ニックネーム・URL を描かない(US4-2)。
  - 「テキスト」は新しい形式 `text`。`navigator.share({ text })` だけを呼び、ファイル・`title`・`url` を渡さない。テキストは `buildShareText` で作り、天気がない場合は天気の行を含めない。
  - 画像のない日記では、本人限定の画像のエンドポイントを呼ばない(画像がないため 404 になる)。
  - 共有の可否の判定(`canShareFiles`)、確定前のプレビュー、取り消せないことの注意書き、自分の日記だけ、履歴を残さないこと(ADR-0010 の条件 1〜6)は変えない。「テキスト」も同じダイアログ・同じ判定を通す(006 のとおり)。
- **ADR-0010 との関係**: 共有する内容は「画像・日付・天気・文章に限る」(条件5)の範囲に収まり、解釈の条件を満たす。ADR-0010 は変更しない。

## §16 エクスポート・インポート: `schemaVersion` 2 にし、1 も取り込む

- **Decision**: 詳細は [contracts/export-format.md](./contracts/export-format.md)。
  - エクスポートは `schemaVersion: 2`。各日記に `style` を加える。`image` は `picture` のときだけ持ち、天気のない1行日記は `weather` を持たない。
  - インポートは `schemaVersion` 1 と 2 を受け付ける。1 の各日記は `style: 'picture'` として取り込む(FR-014、US4-4)。
  - 日記ごとに、共有のスキーマ(`diaryContentSchema` と `STYLE_RULES`)で、スタイルと項目の組み合わせを検証する。一致しない日記は取り込まず、日付と理由を結果に示し、残りの日記の取り込みは続ける(US4-5)。ファイル全体の形(`manifest.json` の構造、`schemaVersion`)が不正な場合は、従来どおり何も取り込まない。
  - 取り込みは従来どおり、通常の作成 API(`POST /me/diaries`)で1件ずつ行う。サーバーでも同じ検証が働く(憲章 I)。
  - 公開仕様 `docs/export-format.md` を `schemaVersion` 2 に改訂し、1 の形式と取り込み時の扱いを残す。
- **Rationale**: 公開仕様の形式の変更なので、バージョンを上げて区別する(憲章 IV)。旧形式を受け付け続けることで、過去のバックアップを取り込める。

## §17 その他の影響の確認

- **カレンダー**: 日付だけを扱うため変更なし。3スタイルとも日記のある日として示されることをテストで確かめる(FR-012、US3-1)。
- **退会・日記の削除**: 行を削除するだけなので変更なし(画像の有無に依存しない)。
- **`scripts/verify-encryption.ts`**: 内容の JSON の `body` だけを使うため、形は変わらないが、1行日記の短い文章(8文字未満)は検査の対象外になる点は従来と同じ。変更しない。
- **データの取り扱いの説明(`PrivacyPage`)**: 新しい個人情報も外部送信も増えないため変更しない。
- **見出しの文言**: 記入画面の見出し(「絵日記を書く」「絵日記を編集」)などの文言は、spec で求められていないため変えない(既存の E2E と単体テストを変えないため。憲章 VI)。
