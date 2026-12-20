# Research: ノートの裏表紙にも、表紙と同じようにテキスト・絵文字を配置して飾る

**Feature**: `038-back-cover-decorations` | **Date**: 2026-12-20

Technical Context に NEEDS CLARIFICATION はない。035(`specs/035-cover-story-decorations/research.md`、ADR-0024)の決定を前提とし、ここでは「裏表紙へどう広げるか」に関わる決定だけを記録する。

## §1 保存形式とデータ構造(FR-003、FR-004、FR-012、FR-016、ADR-0025)

- **Decision**: 既存のテーブル `cover_decorations` に列 `side`(PostgreSQL の enum `cover_side`: `'front'` / `'back'`、NOT NULL)を加え、主キーを `(user_id, side)` にする。
  - 暗号化の単位(面ごとの飾りの集まり全体を1つの JSON `{"decorations":[...]}` で封印)、0 個は行を消す、日時の列を持たない、`ON DELETE CASCADE` は 035 と同じ。
  - AAD: 表紙は今のまま `cover.decorations:<user_id>`、裏表紙は `cover.back.decorations:<user_id>`。面と AAD の対応は `apps/server/src/cover/repository.ts` の表1つだけで決める。
  - マイグレーション `0006_back_cover_decorations.sql`: (1) enum `cover_side` を作る、(2) `side` を `DEFAULT 'front' NOT NULL` で加える(既存の行はすべて表紙)、(3) `side` の既定値を外す、(4) 主キーを `user_id` から `(user_id, side)` に替える。`drizzle-kit generate` の出力に (3) がなければ手で加え、生成したファイルとして扱う(meta も合わせる)。
- **Rationale**:
  - 表紙と裏表紙が別の行のため、片方の保存(`INSERT … ON CONFLICT (user_id, side) DO UPDATE`)・全消去(`DELETE … WHERE side = …`)がもう片方に触れない(FR-003)。2つの端末で表紙と裏表紙を同時に保存しても両方が残る(spec Edge Cases)。上限 20 個は面ごとの集まりの規則のため、自然にそれぞれで数えられる(FR-004)。
  - 封印・解釈・読み込み・保存の処理を面の引数で共有でき、裏表紙用の写しを作らない(憲章 VII)。
  - 表紙の AAD を変えないので、既存の暗号文を作り直さずに済む。マイグレーションは列の追加と主キーの付け替えだけで、既存のデータを変えない(憲章 IV)。
  - AAD に面を含めるので、表紙の暗号文を裏表紙の行へ写す取り違えは復号で失敗する(plan T4)。
  - 既定値を残すと、書き込みで面を書き忘れても表紙として保存されてしまう。既定値を外し、面を必ず明示させる(憲章 VIII)。
- **Alternatives considered**:
  - **新しいテーブル `back_cover_decorations`**: マイグレーションは追加だけになるが、同じ形のテーブル・同じ処理が2つになる。退会・復元の確認・暗号化の確認も2つずつになり、片方の直し漏れが起きやすい(憲章 VII)。不採用。
  - **1行に表紙と裏表紙をまとめる(`{"front":[...],"back":[...]}`)**: 列・主キーは変わらないが、保存のたびにもう片方を読み直して書き戻す必要があり、2つの端末で表紙と裏表紙を同時に保存すると後の保存がもう片方を古い値で上書きする(spec Edge Cases に反する)。行ロックで防げるが複雑になる(憲章 VI)。不採用。
  - **`side` を `text` + CHECK 制約**: 動作は同じだが、既存のスキーマは種類の値を `pgEnum` で表している(`session_scope` など)。合わせる。
  - **裏表紙の AAD を `back_cover.decorations`**: 動作は同じ。表紙の種別名 `cover.decorations` の下位であることが分かる `cover.back.decorations` を選ぶ(どちらでも表紙と衝突しない)。

## §2 値と規則(FR-002)

- **Decision**: 飾りの型 `CoverDecoration`・定数・`coverDecorationSchema`・`coverDecorationsSchema`・`isSingleEmoji`・`clampCenter`・`clampSize` を、表紙と裏表紙で同じものを使う。`packages/shared/src/cover.ts` には面の一覧 `COVER_SIDES = ['front', 'back'] as const` と型 `CoverSide` だけを加える。名前の `cover` は「表紙・裏表紙の板」の意味として扱い、改名しない。
- **Rationale**: spec FR-002 が「規則(上限・範囲)は表紙と裏表紙で同じ1つの定義を使う」と定める(憲章 VII)。裏表紙の板は表紙と同じ大きさ・縦横比(027、`.cover-board` の `aspect-ratio: 3 / 4`)のため、割合の規則もそのまま当てはまる。
- **Alternatives considered**: `CoverDecoration` を `BoardDecoration` などへ改名 — 035 のコード・テスト・文書を広く書き換えることになり、変更の理由が仕様にない(憲章 VI)。不採用。

## §3 書き込みの API(FR-003、FR-005、FR-013)

- **Decision**: `GET /me/back-cover`・`PUT /me/back-cover` を加える。要求・応答・エラー・本文の上限(64 KiB)は `/me/cover` と同じ。`apps/server/src/cover/routes.ts` で、面から経路への表 `COVER_API_PATHS`(`packages/shared/src/api.ts`)を回して2つの経路を同じ処理で登録する。Web の編集画面・全消去・インポートも同じ表から経路を引く。
- **Rationale**: 既存の `/me/cover` を変えないので、035 の画面・テストはそのまま動く。経路の文字列を共有の1箇所に置き、画面とサーバーのずれを防ぐ(憲章 VII)。`:handle` を受け取る書き込みの経路を作らない(FR-005)。
- **Alternatives considered**:
  - **`/me/cover/:side`**: 経路は1つになるが、`/me/cover` との関係(表紙は `/me/cover` か `/me/cover/front` か)が二重になる。互換のために両方残すと経路が3つになる。不採用。
  - **`PUT /me/cover` の本文に `side` を加える**: 035 の契約(本文は `{ decorations }` だけの strict)を変えることになる。不採用。

## §4 閲覧者への提供と、閲覧できない人への応答(FR-007、FR-009、FR-011、FR-018、SC-007)

- **Decision**:
  - `GET /users/:handle/notebook` の応答(`NotebookSlice`)に `backCoverDecorations: CoverDecoration[]` を加える。表紙の飾りと同じトランザクション(`repeatable read`・`read only`)・同じ `where`(`users.id = owner` かつ `viewableOwnerCondition`)で、`coversFor(deps, tx, where, [owner.id], 'back')` で読む。日記の位置(最新・`date`・`before`/`after`)にかかわらず、すべての読み方で返す(表紙の飾りと同じ)。
  - `coversFor` の面の引数は必須にする。`GET /feed/notebooks` は `'front'` を渡し、SQL の条件で裏表紙の行を読まない。`NotebookCover` は変えない。
  - 裏表紙の飾りのための単独の閲覧の経路(`GET /users/:handle/back-cover` など)を作らない。
- **Rationale**: 裏表紙はノートの中でだけ表示され、ノートの応答はすでに閲覧条件を通った人にだけ返る。同じ条件で読むので、閲覧範囲が広がらず、閲覧できない人には今と同じ 404 が飾りを読む前に返る(有無で応答が変わらない)。一覧に裏表紙は出ないため、読まない(憲章 II のデータの最小化、FR-011)。面の引数を省略できないようにし、一覧で裏表紙を読む書き間違いを型で防ぐ。
- **Alternatives considered**:
  - **裏表紙を表示するときだけ別の要求で読む**: 応答は小さくなるが、閲覧判定の経路が増える(ADR-0024 決定 7 と同じ理由で不採用)。裏表紙の飾りは最大でも数 KB で、毎回の応答に含めても負担は小さい。
  - **裏表紙のまとまり(`hasNewer = false`)の応答にだけ含める**: 028 の「裏表紙へ」・めくりの写し(`SheetCopy`)など、裏表紙を描く時点で手元にある応答が一定しなくなり、画面の状態が複雑になる。表紙の飾りと同じく毎回含める。

## §5 表示の方式(FR-007、FR-008、FR-010)

- **Decision**:
  - `BackCover` に必須の引数 `decorations` と、編集画面用の `editing` を加え、035 の `CoverDecorationLayer` を板の中に描く。裏表紙にはラベルがないため、重なりは「飾りの層(1) < リング(2)」だけ。
  - `CoverDecorationLayer` に読み上げの名前の引数(`label`)を加え、表紙は「表紙の飾り」、裏表紙は「裏表紙の飾り」とする。
  - 板の CSS(`container-type: inline-size`・`.cover-decorations` の `overflow: hidden`・飾りの位置と大きさ)は `.cover-board` 共通の規則のため、裏表紙にもそのまま効く。CSS の追加は、確認で必要が分かった場合だけ(例: `.cover-board--back` の影と重なりの確認)。
  - 位置・大きさは 035 と同じく数値の CSS カスタムプロパティを React の `style`(CSSOM)で設定する。CSP を変えない。
- **Rationale**: 035 の表示の部品をそのまま使う(憲章 VII)。027 の裏表紙の見た目(板・リング・綴じ穴)を変えない(FR-019)。
- **Alternatives considered**: 裏表紙用の層の部品 — 同じ知識の重複になる。不採用。

## §6 編集画面と入り口(FR-001、FR-002、FR-005、FR-013)

- **Decision**:
  - `CoverEditorPage` に `side: CoverSide` の引数を加え、ルート `/cover/edit` は `side="front"`、新しいルート `/back-cover/edit` は `side="back"` で描く。面で変わるのは、見出し(「表紙を編集」/「裏表紙を編集」)、板の部品(`FrontCover` / `BackCover`)、API の経路(`COVER_API_PATHS[side]`)、下書きのキー、保存後・キャンセル後の戻り先(`/users/<自分>?cover=front` / `?cover=back`)、「〇〇を見る」のリンクの文言、離れるときの確認の文言の面の名前だけ。操作・上限・reducer(`cover-editor-state.ts`)・ジェスチャー(`use-cover-gestures.ts`)は変えない。
  - 入り口: 自分のノートで裏表紙を表示しているとき、ページの領域の下に「裏表紙を編集」(`/back-cover/edit` へのリンク)と、裏表紙の飾りが1つ以上あれば「すべての飾りを消す」を置く(表紙の入り口と同じ形・同じクラス)。全消去の確認の文言は「裏表紙の飾りをすべて消します。元に戻せません。消しますか?」。全消去は `PUT /me/back-cover` に `[]`。失敗は裏表紙の下に示し、裏表紙は変えない。
  - `Notebook.tsx` の、全消去より前に出した要求の古い応答で消した飾りを描き直さないための通し番号(`coverEpochRef`)は、面ごとに持つ(表紙の全消去が裏表紙の飾りの反映を止めない、その逆も同じ)。
  - 他人のノートでは入り口を出さない(FR-005)。
  - **日記が0件の自分のノート**: 029 FR-006a により、自分のノートは日記が0件でも裏表紙を表示する(コード: `Notebook.tsx` の `hasTodayPage`)。spec FR-019 は裏表紙を表示する条件を変えないと定めるので、条件は変えず、**裏表紙を表示している場所では入り口を出す**。spec Edge Cases の「日記が0件のノートでは今と同じく裏表紙を表示しない」は、027 FR-019 のままの他人のノートに当てはまる記述として扱う。どちらの場合も「裏表紙が表示されていれば編集できる、表示されなければ入り口もない」ことに変わりはない。
- **Rationale**: spec の「編集できる操作・上限・保存の流れは 035 と同じ」「どの面を編集しているかを見出しと読み上げで分かる」(FR-001、FR-002)を、画面の写しを作らずに満たす(憲章 VII)。ルートを分けるので、URL から面が分かり、クエリの検証が要らない。
- **Alternatives considered**:
  - **`/cover/edit?side=back`**: クエリの値の検証と不正な値の扱いが増える(憲章 I)。不採用。
  - **1つの画面で表紙と裏表紙を切り替えて編集**: spec のスコープ外(「まとめて編集する機能」)であり、保存・下書きの単位が面ごとであることと合わない。不採用。

## §7 編集中の下書き(FR-006、US5)

- **Decision**: `draft-store.ts` の `saveCoverDraft`・`loadCoverDraft`・`clearCoverDraft` に面の引数を加える。キーは表紙 `<user>:cover`(035 のまま)、裏表紙 `<user>:back-cover`。検証は表紙と同じ `coverDecorationsSchema`。データベースのバージョンは変えない。ログアウトの `clearAllDrafts` は全件を消すため変更不要。
- **Rationale**: 表紙のキーを変えないので、035 で保存前のまま残っている表紙の下書きを失わない(憲章 IV)。面ごとにキーが分かれるので、互いに上書きせず、各面の保存・キャンセル・破棄でその面のキーだけを消せる(FR-006)。
- **Alternatives considered**: 1つのキーに `{ front, back }` をまとめる — 片方の保存でもう片方を書き戻す処理が要り、混ざる危険がある。不採用。

## §8 エクスポート・インポート(FR-014、FR-015、SC-008)

- **Decision**:
  - `EXPORT_SCHEMA_VERSION` を 6 にし、manifest の最上位に `backCoverDecorations`(配列。飾りがなければ `[]`)を必ず含める。項目・規則は `coverDecorations` と同じ(contracts/export-format.md)。
  - インポートは schemaVersion 1〜6 を受け付ける。1〜4 は飾りを変えない。5 は表紙の飾りだけ(035 のまま。裏表紙の飾りは変えない)。6 は表紙の飾り → 裏表紙の飾り → 日記の順に取り込む。
  - 裏表紙の飾りの扱いは表紙の飾り(035 contracts/export-format.md の表)と同じで、表示する理由の「表紙の飾り」を「裏表紙の飾り」に替える。すでに裏表紙の飾りを保存している利用者には上書きせずに飛ばす。結果は `ImportResult.backCover` として表紙の結果(`cover`)と別に示す。
  - 取り込みの関数(`checkCoverDecorations`・`importCover`)は面の引数で共有する。
- **Rationale**: 035 と同じく、古いインポーターが裏表紙の飾りを黙って捨てないよう、版を上げる。項目を必ず含めることで「ない」と「空」を区別しなくてよくし、6 で項目がないファイルは形式の誤りとして示す(憲章 VIII)。5 以前は spec FR-015 のとおり「裏表紙の飾りがない」ものとして扱う(保存済みの裏表紙の飾りは変えない)。
- **Alternatives considered**:
  - **版を上げずに省略可能な項目として加える**: 5 を読む古いインポーター(035 の実装)は未知の項目を無視するため、裏表紙の飾りが黙って失われる。不採用。
  - **`covers: { front, back }` にまとめる**: 5 の `coverDecorations` と形が変わり、インポートに 5 と 6 で別の読み方が要る。項目を1つ足す方が単純。不採用。

## §9 依存・ADR・マイグレーション

- 実行時・開発時の依存の追加なし。`npm audit` の状態は変わらない。
- **ADR**: 必要。保存形式・データ構造(列・主キー・AAD)とエクスポートの版の変更のため、ADR-0025 を作る。ADR-0024 は書き換えず、ADR-0025 で該当の決定を広げる。
- **マイグレーション**: 必要(0006)。`back-cover-migration.test.ts` で、0005 までの DB の表紙の飾りが 0006 の後も同じ値で読めることを確かめる(憲章 IV、開発ワークフロー「既存データを使った動作確認」)。

## §10 ログ・エラー・運用者の確認(FR-013、FR-017、憲章 III・VIII)

- 422 の応答は `/me/cover` と同じ `coverFieldErrors`(欄の名前とコードだけ)。
- 保存された暗号文が不正なとき、`readCover` は内容を含まない例外にする。メッセージは面に合わせる(「保存されている裏表紙の飾りが不正です」)。ノートの応答は失敗になり、画面は既存の読み込みの失敗の表示になる(飾りのない裏表紙として見せない。spec Edge Cases)。
- `verify-restore.ts`・`scripts/verify-encryption.ts` は、行の `side` から AAD を選んで復号を確かめる(面と AAD の対応は repository の表を使う)。

## §11 読み上げ(FR-010、US4-3)

- 裏表紙のページの読み上げ(「裏表紙。これより後ろのページはありません」)は変えない。
- 裏表紙の板の中の飾りは、`role="group"`・`aria-label="裏表紙の飾り"` の中の文字として読める(035 の表紙と同じ方式)。編集画面の飾りのボタンは「テキストの飾り: …」「絵文字の飾り: …」のまま。

## §12 プライバシーポリシーの画面

- `PrivacyPage.tsx` の保存するデータの説明で、035 で加えた「表紙の飾り」を「表紙・裏表紙の飾り」にする。`privacy.test.tsx` で確かめる。
