# Implementation Plan: フォロー中メンバーの公開日記への「いいね」・コメント

**Branch**: `011-diary-likes-comments` | **Date**: 2026-12-06 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/011-diary-likes-comments/spec.md`

## Summary

承認済みフォロワーが、閲覧を許可された日記の閲覧画面で「いいね」を付け外しし、200文字以内のコメントを書けるようにする。日記の本人は自分の日記の反応を確認し、返信のコメントを書き、共通メニューの「新しい反応」で未読に気付く。

この計画の中心は次の2点である(Spec Lead の依頼、Requirements Analyst の申し送り)。

1. **権限の確認(FR-004、FR-005、FR-007)**: 反応のすべてのエンドポイント(取得・付け外し・投稿・削除・アバター)は、`/users/:handle/diaries/:date/…` の形にし、既存の閲覧判定 `viewableOwnerCondition` を通る1つの関数 `resolveViewableDiary` を**必ず最初に**通す。拒否はすべて既存の `errors.notFound()` と同じ 404 にし、「存在しない日記」と状態コード・本文・ヘッダーで区別できないようにする。判定は要求のたびに DB で行い、キャッシュしない(`Cache-Control: no-store`)ため、非公開化・フォロー解除・削除・ブロックは次の要求から即時に反映される(5秒以内を満たす)。検証(422)と回数制限(429)は、日記の有無に依存しないよう存在の確認より前に行う(research.md §1〜§3)。
2. **未読の印は真偽だけ(FR-014c)**: 未読は、反応1件ごとの暗号化した内容の JSON に固定長の `unread: 0 | 1` として入れるだけにする。平文の列・別テーブル・日時・件数・閲覧の履歴は持たない。本人以外の応答には一切含めない(research.md §6〜§7)。

その他の設計:

- **保存形式**: 新しいテーブル `diary_likes`・`diary_comments` を追加する(DDL の追加、マイグレーション `0003`)。誰が付けたか(利用者 ID)・本文・未読の印は `content_enc` に暗号化する。重複の防止と退会時の削除のために、**日記ごとに異なる** HMAC の仮名 `author_tag = HMAC("reaction-author", 日記ID:利用者ID)` を平文で持つ。日記をまたいで同じ人の反応を結び付けられない。日時の列は持たず、並びは `seq`(identity)だけで保つ(research.md §4〜§5、ADR-0013)。
- **ブロック関係の利用者どうし(FR-008c)**: 閲覧者が日記の本人でない場合、閲覧者とどちらかの向きにブロックがある書き手の反応を、応答から取り除く(ニックネーム・アバターを含む)。判定は既存の `blocks` をその要求の中で読み、サービス側で行う。ADR-0013 に記録する(research.md §8)。
- **書き手の表示**: 反応の書き手は `ReactionAuthor = { nickname, avatarUrl, isMe }` で返し、**ハンドル(ID)を含めない**。アバターは反応ごとの URL(`…/reactions/:reactionId/avatar`)で、同じ閲覧判定とブロックの判定を通して返す。フォロワーが他のフォロワーの ID を知って検索できるようになることを防ぐ(FR-020、research.md §9)。
- **回数制限(FR-018)**: コメントの投稿は 1人あたり **1分に10回・1日に100回**、「いいね」の付け外しは **1分に30回**。既存の `rateLimiter` を使う(research.md §10)。
- **ログ(FR-021)**: 要求のログのパスを、実際のパスではなく一致したルートのパターン(`/api/v1/users/:handle/diaries/:date/like` など)にする。対象の日記(ハンドルと日付)がログに残らない(research.md §11)。
- **既存機能との関係**: 日記の削除は外部キーの `ON DELETE CASCADE` で反応を削除する。退会は、同じトランザクションでその利用者が他の日記に付けた反応を `author_tag` で削除する。エクスポートの形式は変えない(FR-019)。

## Technical Context

**Language/Version**: TypeScript 6.0(strict)、Node.js 26(既存と同じ)

**Primary Dependencies**:
- 既存: React 19、react-router、Vite(Web)、Hono、drizzle-orm / drizzle-kit、Zod 4、sharp、fflate
- 追加: なし(research.md §14)

**Storage**: PostgreSQL。**DDL を追加する**(`diary_likes`、`diary_comments` の2テーブル。マイグレーション `apps/server/drizzle/0003_*.sql` を drizzle-kit で生成)。既存のテーブル・行は変更しない。端末には保存しない(投稿前のコメントの入力内容もメモリのみ。research.md §12)

**Testing**:
- Vitest(共有パッケージの単体): `commentBodySchema`、`likeBodySchema`
- Vitest(サーバーの結合): 権限の行列(本人・承認済み・承認待ち・未フォロー・非公開・双方向のブロック・未ログイン・存在しない日付/利用者・削除済み)で全エンドポイントの応答が存在しない日記と**バイト単位で同じ**こと、関係の変化の直後の拒否、保存形式(平文がない、未読の値で暗号文の長さが同じ、日時の列がない)、付け外しの冪等と同時実行、コメントの投稿・ページ分け・削除、ブロック関係の書き手の除外、未読(付く・本人のコメントは付かない・既読化・外す/削除で消える・本人以外に出ない)、回数制限、退会・日記の削除、エクスポートが変わらないこと、ログ、マイグレーション
- Vitest(jsdom): いいねのボタン、コメントの一覧・投稿欄・削除の確認、新しい反応の画面、共通メニューの印
- Playwright(Chromium、WebKit): 主要な流れ(いいね、コメント、返信、削除、未読、関係の終了後)、360px、axe、キーボード操作

**Target Platform**: Chrome、Edge、Firefox、Safari の最新安定版。幅 360px 以上

**Project Type**: Web アプリ(既存の npm workspaces: `apps/web`、`apps/server`、`packages/shared`)

**Performance Goals**: 反応の取得・付け外し・投稿は、既存の日記の閲覧と同程度(数十 ms)。未読の確認(共通メニューの印)は、本人の日記に付いた反応をすべて復号するため、反応 10,000 件で 500 ms 以内を**見積もりとしての目標**とする(research.md §7)。SC ではないため自動テストの合格条件にはせず、手動で計測して ADR-0013 の実装結果に記録する

**Constraints**:
- CSP を変えない。外部への通信をしない。メール・外部への通知をしない
- 既存の閲覧判定(`viewableOwnerCondition`)を変えず、反応のための別の閲覧判定を作らない
- 反応・本文・未読の印を平文で保存しない。日時の列を持たない
- 本人以外が呼べる応答に、件数・未読・既読の情報、書き手のハンドル(ID)を入れない
- 既存のエクスポート・インポートの形式と動作を変えない

**Scale/Scope**: 共有の型・スキーマの追加、DDL とマイグレーション、サーバーの反応のモジュール(`apps/server/src/reactions/`)の新設、閲覧判定の関数の切り出し、退会の処理・要求のログ・復元の検証・暗号化の検証の変更、Web の部品(`LikeButton`、`CommentSection`)と画面(`NewReactionsPage`)と共通メニューの印の追加、ADR 1件

## 扱うデータ・想定される脅威・対策(憲章 I)

### 扱うデータ

| データ | どこにあるか | 扱い |
|---|---|---|
| 「いいね」(誰がどの日記に付けたか) | サーバー(`diary_likes.content_enc` に利用者 ID を暗号化)、ブラウザのメモリ | **新規**。日記データとして暗号化(FR-016)。日時を持たない(FR-017) |
| コメント(誰がどの日記に何を書いたか) | サーバー(`diary_comments.content_enc` に書き手の ID と本文を暗号化)、ブラウザのメモリ | **新規**。暗号化。表示用の日時を持たない。並びは `seq` のみ |
| 未読の印(反応1件ごとの真偽) | サーバー(各反応の `content_enc` の中の `unread: 0 | 1`) | **新規**。真偽だけ。日時・回数・履歴なし。本人以外に渡さない(FR-014c、FR-014d) |
| 書き手の仮名 `author_tag` | サーバー(平文の列) | **新規**。`HMAC(秘密鍵, "reaction-author", 日記ID:利用者ID)`。日記ごとに異なり、秘密鍵なしでは利用者を特定できず、日記をまたいで結び付けられない(research.md §5) |
| 並び順 `seq` | サーバー(平文の列) | **新規**。順序の保持にだけ使う(FR-017)。API に出さない |
| 回数制限のカウンター | サーバー(既存の `rate_limits`、キーは HMAC) | 既存の仕組み。24時間後に削除(既存の `cleanup`) |
| 書き手の表示 | 応答 | ニックネームとアバターだけ。ハンドル・メールアドレスを含めない(FR-020) |
| 投稿前のコメントの入力内容 | ブラウザのメモリのみ | 端末(localStorage・IndexedDB)に保存しない(research.md §12) |

新しい個人情報は扱わない。

### 想定される脅威と対策

**A. 権限の確認(FR-004、FR-005、FR-007)— この計画の中心**

| # | 脅威 | 対策 | 確認 |
|---|---|---|---|
| T1 | **閲覧できない日記の反応を取得・操作される**(未フォロー・承認待ち・非公開・ブロック・未ログイン・関係の終了後。URL・リクエストの直接指定を含む) | 反応のエンドポイントはすべて `/users/:handle/diaries/:date/…` に置き、ハンドラの最初で `resolveViewableDiary(deps, viewerId, handle, date)` を呼ぶ。これは既存の `viewable`(`diaries/routes.ts` の内部関数)を `social/view-policy.ts` に切り出したもので、`canViewDiaries` → `viewableOwnerCondition` を通る。反応のための別の判定を書かない(憲章 VII)。ルートの登録は `reactionRoutes` の1箇所にまとめ、`requireAuth('full')` を必ず付ける(research.md §1) | 結合テスト `reactions-access.test.ts`: 権限の行列 × 全エンドポイントで、拒否される組み合わせがすべて 404 |
| T2 | **応答の違いから、日記の有無・公開設定・フォロー関係を推測される**(状態コード・本文・ヘッダー・エラーの種類の差) | 拒否はすべて `errors.notFound()`(存在しない日記と同じ)。判定の順序を固定する: 認証(401)→ 回数制限(429)→ 本文の検証(422)→ 閲覧判定(404)→ 反応の存在・削除の権限(404)→ 処理。429 と 422 は日記の有無・関係に依存しない入力だけで決まる。本人の自分の日記への「いいね」だけは 409(本人にしか起きず、情報は増えない)(research.md §2) | 結合テスト: 拒否の応答と、存在しない日付・存在しない利用者・削除済みの日記への応答の、状態コード・本文・ヘッダー(`date` を除く)が一致 |
| T3 | **関係の変化の後も操作・取得できる**(5秒以内の要件、FR-007) | 判定を要求のたびに DB で行う。サーバー・端末にキャッシュしない。API の応答は既存の `apiGuard` で `Cache-Control: no-store`。付け外し・投稿は判定と書き込みの間に日記が削除されると外部キーの違反になり、404 に変換する(research.md §3) | 結合テスト: 非公開化・フォロー解除・フォロワーの削除・ブロックの直後(待ちなし)の要求が 404 |
| T4 | **他人のコメントを削除される**(US3-7) | 削除は「閲覧判定を通る」かつ「その日記のコメント」かつ「書き手が自分、または日記の本人が自分」のときだけ。条件を満たさなければ存在しないコメントと同じ 404 | 結合テスト |
| T5 | **関係が終わった書き手が、自分の反応を見たり消したりする**(FR-013) | T1 の判定で 404 になる。書き手であることは許可の理由にならない(閲覧判定が先) | 結合テスト(US7-2)。再承認後は許可(US7-5) |
| T6 | 本人が自分の日記に「いいね」する | 本人の場合は 409 `cannot-like-own-diary`。画面にも出さない | 結合テスト、Web の単体テスト |
| T7 | CSRF による付け外し・投稿・削除 | 既存の `apiGuard`(Origin の検証、Content-Type の制限)を通す | `security-headers.test.ts` に新しいエンドポイントを追加 |

**B. 未読の印(FR-014c、FR-014d)— この計画の中心**

| # | 脅威 | 対策 | 確認 |
|---|---|---|---|
| T8 | **未読の管理で、見た日時・閲覧の履歴が残る** | 保存するのは各反応の `content_enc` の中の `unread: 0 | 1` だけ。既読にした日時・回数の列、別テーブルを作らない。反応のテーブルに日時の列を作らない(`created_at`・`updated_at` なし)。既読化は `unread` を 0 にして封印し直すだけ(research.md §6) | 結合テスト: テーブルの列の一覧が data-model.md どおり(日時型の列がない)、既読化の前後で行の平文の列が同じ |
| T9 | **未読の印が平文で漏れる、または暗号文の長さから推測される** | 印は暗号化した JSON の中に固定長の `0` / `1` で入れ、書き込みでは必ずキーを持たせる(ADR-0012 と同じ方式) | 結合テスト: 同じ内容で `unread` が 0 と 1 の暗号文の長さが等しい |
| T10 | **既読かどうかが、反応した人や他のフォロワーに分かる**(FR-014d) | `unread` を返すのは本人専用の `/me/reactions/unread` と、本人の既読化 `/me/diaries/:date/reactions/read` だけ。`/users/:handle/diaries/:date/likes`・`/comments` の応答の型に `unread` を持たせない(共有パッケージの型で禁止)。既読化で反応側の応答は何も変わらない | 結合テスト: 既読化の前後で、B・F が受け取る応答がバイト単位で同じ |
| T11 | 他人の未読を読む・既読にする | 未読の取得・既読化は `/me/...` だけで、`:handle` を受け取らない。セッションの本人の日記だけを対象にする | 結合テスト |

**C. 保存・表示・その他**

| # | 脅威 | 対策 | 確認 |
|---|---|---|---|
| T12 | 反応・本文が平文で漏れる(DB のダンプ、バックアップ) | 利用者 ID・本文・未読を AES-256-GCM で暗号化(既存の `cipher`)。AAD に `日記ID:反応ID` を入れ、暗号文を別の行・別の日記へ移しても復号できないようにする(research.md §4) | 結合テスト、`npm run verify:encryption` にコメント本文を追加 |
| T13 | **DB から「誰がどの日記に反応したか」を結び付けられる** | 書き手の ID は暗号化し、平文には日記ごとに異なる HMAC の仮名だけを置く。同じ人の仮名は日記ごとに違うため、日記をまたいで結び付けられない。**残るリスク**: 日記ごとの反応の件数と、コメントの本文の長さ(暗号文の長さ)は DB から分かる(日記の本文の長さと同じ扱い。ADR-0013) | 結合テスト(同じ人の2つの日記への `author_tag` が異なる) |
| T14 | **ブロック関係の利用者どうしに、第三者の日記の上で互いの反応が見える**(FR-008c) | 閲覧者が本人でないとき、閲覧者とどちらかの向きにブロックがある書き手の「いいね」・コメントを応答から除く。アバターの URL も同じ判定で 404。判定は要求のたびに `blocks` を読む(research.md §8、ADR-0013) | 結合テスト(B→F、F→B の両方向、A には見える)、E2E |
| T15 | **書き手の ID(ハンドル)が他のフォロワーに渡る**(ID を知らせていない相手に検索される) | 書き手は `ReactionAuthor = { nickname, avatarUrl, isMe }` で返し、ハンドルを含めない。アバターは反応ごとの URL(`/users/:handle/diaries/:date/reactions/:reactionId/avatar`)で配信する(research.md §9) | 結合テスト(応答に書き手のハンドル・メールアドレスの文字列がない)、型 |
| T16 | コメントによるスクリプトの実行(XSS) | 本文は React のテキストとしてのみ描画する(`dangerouslySetInnerHTML` を使わない)。CSP は既存のまま(FR-015) | Web の単体テスト(`<script>` を含む本文が文字として表示)、E2E |
| T17 | 不正な入力(長すぎる本文、空白だけ、制御文字、型の違う JSON) | 共有の `commentBodySchema`(書記素で 1〜200、空白のみ不可、改行以外の制御文字は不可)と `likeBodySchema`(`{ liked: boolean }` の厳密なオブジェクト)で、サーバーで検証する。コメントの ID・カーソルも検証する | 単体・結合テスト |
| T18 | **短時間の大量投稿**(FR-018) | コメントの投稿: 1人あたり 1分に10回・1日に100回。「いいね」の付け外し: 1分に30回。上限を超えると 429。拒否された要求も数える(research.md §10) | 結合テスト `rate-limit.test.ts` に追加 |
| T19 | **ログから「誰が・どの日記に」反応したかが分かる**(FR-021) | 要求のログのパスを、一致したルートのパターンにする(`:handle`・`:date`・`:commentId` を値に置き換えない)。検証エラーは項目名とコードだけ。反応の処理でログに本文・ID を出さない(research.md §11) | `log-safety.test.ts` に反応のケースを追加(ハンドル・日付・本文がログにない) |
| T20 | 日記の削除・退会の後に反応が残る(FR-011、FR-012) | 日記の削除: `diary_id` の外部キーを `ON DELETE CASCADE`。退会: 同じトランザクションで、他の日記に付けた反応を `author_tag` で削除し、その後に利用者を削除する(自分の日記の反応は日記ごとカスケードで消える)(research.md §5) | 結合テスト `account-delete.test.ts`・`reactions.test.ts` |
| T21 | 復元・暗号化の検証から新しいデータが漏れる(検証の抜け) | `verify-restore.ts` と `scripts/verify-encryption.ts` に新しいテーブルを加える | `verify-restore.test.ts` |
| T22 | エクスポートに他人のコメントが混ざる | エクスポートは `diaries` だけを読み、変えない(FR-019) | `export.test.ts`(反応があってもファイルが同じ) |

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| 原則 | 判定 | 根拠 |
|---|---|---|
| I. セキュリティ最優先 | PASS | 扱うデータ・脅威・対策を上の節に記載。閲覧判定を1箇所に集め、全エンドポイントで最初に通す(T1)。拒否の応答を存在しない日記と同一にする(T2)。入力の検証(T17)、回数制限(T18)、CSRF(T7)、XSS(T16)。CSP・依存関係を変えない |
| II. サーバー保存とデータの最小化 | PASS | 反応・本文・未読はサーバーに暗号化して保存する(例外は日付のみのまま)。日時の列・閲覧の履歴を持たない。未読は真偽だけ。書き手の平文は日記ごとの仮名だけ。新しい個人情報なし。日記の削除・退会で削除する(T20)。端末に保存しない |
| III. プライバシー保護 | PASS | 提供範囲は既存の閲覧判定と同じで、広げない。書き手のハンドルを渡さない(T15)。ブロック関係の利用者どうしに見せない(T14)。既読を本人以外に渡さない(T10)。外部送信・通知なし。ログに対象を出さない(T19) |
| IV. データの保全と可搬性 | PASS | DDL の追加はマイグレーションとそのテストを伴う(既存のテーブル・行は変えない)。コメントの投稿に失敗したら入力を残す。入力中にタブを閉じようとしたら確認する(research.md §12)。コメントの削除は確認を挟む。エクスポートは変えない(他人の内容を含めない判断は spec で確定) |
| V. TDD | PASS | tasks.md で、各実装タスクの前に失敗するテストのタスクを置く。要求のログの形式の変更に伴う既存テストの期待値の変更は、理由を tasks.md に記録し、緩めない |
| VI. KISS・YAGNI | PASS | 新しい依存なし。テーブルは2つ。未読の一覧は既存の `DiaryList` とカーソルを再利用する。件数・通知・スレッド・編集は作らない |
| VII. DRY | PASS | 閲覧判定は `viewableOwnerCondition` の1箇所(切り出した `resolveViewableDiary` を日記と反応の両方が使う)。反応の封印・解釈は `reactions/repository.ts` の1箇所。ブロックの判定は既存の `blocks` の読み方を1つの関数にする。コメントの規則は共有の `commentBodySchema` の1箇所 |
| VIII. 明示的なエラー処理 | PASS | 保存済みの内容の不正(`unread` が 0/1 以外など)は補わず例外にする。取得の失敗を「まだない」と表示しない。付け外し・投稿・削除は楽観的に更新せず、失敗を示す。共通メニューの印の確認に失敗したら、失敗を示す(印を出さないことで隠さない、contracts/ui.md) |
| Web プラットフォーム要件 | PASS | いいねはトグルボタン(`aria-pressed`)。コメントの投稿・削除はキーボードで操作でき、削除の確認はダイアログ。印は読み上げのラベルを持ち、色に頼らない。360px で横スクロールなし(長い語は折り返す)。接続がないときは失敗を示し、入力を残す |
| 開発ワークフロー(ADR) | PASS | 保存形式(テーブル、暗号化、仮名、未読)、セキュリティの判断(FR-008c のブロック関係の除外、ハンドルを渡さない、ログのパターン化)を ADR-0013 に記録する |

**再確認(Phase 1 の設計後)**: すべて PASS。違反はなく、Complexity Tracking は不要。

## Project Structure

### Documentation (this feature)

```text
specs/011-diary-likes-comments/
├── spec.md              # 仕様(確定)
├── plan.md              # この計画
├── research.md          # Phase 0: 設計上の決定と根拠
├── data-model.md        # Phase 1: テーブル、暗号化する内容、応答の型
├── quickstart.md        # Phase 1: 動作確認の手順
├── contracts/
│   ├── api.md           # Phase 1: エンドポイント、判定の順序、応答
│   └── ui.md            # Phase 1: いいね、コメント、新しい反応、共通メニューの印
├── checklists/
│   └── requirements.md  # 仕様の品質チェック(既存)
└── tasks.md             # Phase 2(/speckit-tasks で作成)
```

### Source Code (repository root)

```text
packages/shared/
├── src/schemas.ts                       # COMMENT_MAX、commentBodySchema、likeBodySchema
├── src/api.ts                           # ReactionAuthor、Like、LikeList、Comment、CommentPage、LikeState
└── tests/schemas.test.ts

apps/server/
├── drizzle/0003_diary_reactions.sql     # 新規(drizzle-kit generate)
├── src/platform/db/schema.ts            # diaryLikes、diaryComments
├── src/social/view-policy.ts            # resolveViewableDiary(diaries/routes.ts の viewable を移す)、blockedUserIds
├── src/diaries/routes.ts                # resolveViewableDiary を使う(動作は変えない)
├── src/reactions/repository.ts          # 新規: 封印・解釈(unread は 0/1)、author_tag、取得、未読の集約
├── src/reactions/routes.ts              # 新規: likes・comments・avatar・未読・既読化
├── src/profile/routes.ts                # 退会で他の日記への反応を削除
├── src/app.ts                           # reactionRoutes の登録、要求のログをルートのパターンに
├── src/platform/db/verify-restore.ts    # 新しいテーブルの復号の確認
└── tests/integration/
    ├── reactions-access.test.ts         # 新規: 権限の行列と応答の同一性(T1〜T5)
    ├── reactions-storage.test.ts        # 新規: 保存形式、暗号化、仮名、日時の列なし(T8、T9、T12、T13)
    ├── likes.test.ts                    # 新規
    ├── comments.test.ts                 # 新規
    ├── reactions-blocks.test.ts         # 新規: FR-008c
    ├── reactions-unread.test.ts         # 新規
    ├── schema.test.ts / account-delete.test.ts / export.test.ts / log-safety.test.ts /
    ├── rate-limit.test.ts / security-headers.test.ts / verify-restore.test.ts

scripts/verify-encryption.ts             # コメント本文を確認の対象に追加

apps/web/
├── src/
│   ├── features/reactions/LikeButton.tsx        # 新規
│   ├── features/reactions/CommentSection.tsx    # 新規: 一覧・投稿欄・注意書き・削除の確認
│   ├── features/reactions/ReactionsPanel.tsx    # 新規: 閲覧画面の反応の欄(いいね・コメント・本人の既読化)
│   ├── features/reactions/NewReactionsPage.tsx  # 新規: DiaryList を /me/reactions/unread で使う
│   ├── features/reactions/unread.tsx            # 新規: 共通メニューの印の状態(UnreadProvider)
│   ├── features/diary/DiaryView.tsx             # ReactionsPanel を置く
│   ├── components/Layout.tsx                    # 共通メニューに「新しい反応」と印
│   ├── routes.tsx                               # /reactions
│   └── styles.css
└── tests/ like-button・comment-section・reactions-panel・new-reactions-page(新規)、app-shell に追加

e2e/diary-reactions.spec.ts                      # 新規
e2e/accessibility.spec.ts                        # 反応のある閲覧画面、新しい反応の画面を追加

docs/adr/0013-diary-likes-comments.md            # 新規(計画で作成済み)
```

**Structure Decision**: 既存の npm workspaces の構成を変えない。反応は日記の内容と別のテーブル・別の暗号文なので、サーバーに `src/reactions/` を新設する。閲覧判定は `social/view-policy.ts` に集め、日記と反応が同じ関数を使う。Web は `features/reactions/` を新設し、閲覧画面・共通メニュー・`DiaryList` を再利用する。

## Complexity Tracking

違反がないため、記載なし。
