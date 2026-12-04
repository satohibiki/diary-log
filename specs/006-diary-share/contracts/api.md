# API Contract: 共有用の画像の取得

**Feature**: `006-diary-share` | **Plan**: [plan.md](./plan.md)

## `GET /api/v1/me/diaries/:date/image`

セッションの利用者本人の絵日記の画像を返す。共有用の内容を作るときに使う(FR-017、research.md §5)。

### 要求

| 項目 | 内容 |
|---|---|
| 認証 | 必須。`requireAuth('full')`(既存の `/me/diaries` と同じ) |
| パス | `date`: `YYYY-MM-DD`(`diaryDateSchema` で検証) |
| 本文 | なし |

### 応答

| 状況 | ステータス | 本文 | ヘッダー |
|---|---|---|---|
| 本人の絵日記がある | 200 | 画像のバイナリ(WebP。保存済みのものをそのまま) | `Content-Type: image/webp`、`Cache-Control: no-store`、`X-Content-Type-Options: nosniff` |
| 日付が不正 | 404 | Problem(`not-found`、title `見つかりません`) | `Content-Type: application/problem+json` |
| 本人のその日の絵日記がない(削除済みを含む) | 404 | 同上 | 同上 |
| 未ログイン、セッション切れ | 401 | Problem(既存と同じ) | 同上 |
| ステップアップが必要な状態など、`full` でない | 既存の `requireAuth('full')` と同じ | | |

### 約束

- 返すのは、セッションの利用者本人(`session.userId`)の絵日記だけ。他の利用者の絵日記は、フォローの承認の有無にかかわらず、存在しない場合と同じ 404 を返す(FR-002、FR-017)。このエンドポイントは `:handle` を受け取らない。
- 応答に、ID、ニックネーム、メールアドレスを含めない。画像には埋め込み情報が含まれない(001 FR-037 の保存時の除去)。
- 日記の内容(画像のバイト列、日付と利用者の対応)をログに出さない(FR-016)。
- 共有の要求を記録しない(FR-015)。アクセスログの形式は既存のまま。
- 状態を変えないため、`apiGuard` の Origin の検証(状態変更の要求のみ)の対象外。既存の GET と同じ。

### 既存のエンドポイントとの関係

- `GET /api/v1/users/:handle/diaries/:date/image`(閲覧用)は変更しない。閲覧画面の `<img>` は引き続きこちらを使う。
- 本人の絵日記の取得は、既存の `findDiary(deps, userId, date)` と `readImage(deps, row)` を再利用する(DRY)。
