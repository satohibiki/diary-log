# Data Model: 日記のお気に入り登録・お気に入り一覧・カレンダーの星マーク

**Feature**: `010-diary-favorites` | **Date**: 2026-12-06 | **Spec**: [spec.md](./spec.md)

DDL(テーブル・列・制約・インデックス)は変えない。変わるのは `diaries.content_enc` を復号した JSON の中身と、API・画面で扱う型だけである。

## お気に入りの印(新規)

| 項目 | 内容 |
|---|---|
| 意味 | 1件の日記がお気に入りかどうか |
| 持ち主 | 日記の持ち主(1件の日記に1つ。日記と1対1) |
| 保存場所 | `diaries.content_enc` の JSON の `favorite`(暗号化)。平文の列・別テーブルなし |
| 保存する値 | `0`(お気に入りでない)/ `1`(お気に入り)。固定長(research.md §2) |
| API・画面の値 | `boolean` |
| 既定 | 作成時は `0`(インポートで `favorite=true` を送った場合だけ `1`) |
| 保存しないもの | 登録・解除の日時、履歴、件数(FR-007) |
| 削除 | 日記の削除・退会で行ごと消える(FR-009。`users` からの `ON DELETE CASCADE` は既存) |

### 状態の遷移

```text
             PUT favorite=true
  ┌──────────┐ ───────────────▶ ┌──────────┐
  │ 0(なし) │                  │ 1(あり) │
  └──────────┘ ◀─────────────── └──────────┘
             PUT favorite=false

- 同じ状態への PUT は書き込まず、その状態を返す(冪等)
- 編集(PUT /me/diaries/:date)・スタイルの変更・公開設定の変更では変わらない(FR-008)
- 日記の削除・退会で行ごと消える
```

## content_enc の中身(保存する JSON)

AAD は既存どおり `diary.content:<diary id>`。鍵のバージョンは行の `key_version`(内容と画像で共有)。

### 現在の形式(010 以降に書き込んだ行)

```json
{ "style": "picture", "body": "…", "weather": "sunny", "favorite": 0 }
{ "style": "text", "body": "…", "weather": "cloudy", "favorite": 1 }
{ "style": "line", "body": "…", "favorite": 0 }
```

- `favorite` は必ず持つ(値にかかわらず。暗号文の長さを印で変えないため)。
- `style`・`body`・`weather` の規則は 008 のまま(`diaryContentSchema`)。

### 読み込みの規則(`readStored`、1箇所)

| 保存されている JSON | 読んだ結果 |
|---|---|
| `style` あり、`favorite` が `0` / `1` | そのまま(`favorite` は `false` / `true`) |
| `style` あり、`favorite` なし(010 より前) | `favorite: false` |
| `style` なし(008 より前の `{ body, weather }`)、`favorite` なし | 絵日記、`favorite: false` |
| `favorite` が `0` / `1` 以外(`true`、`"1"`、`null`、`2` など) | 不正な内容として例外(固定の文言。憲章 VIII) |
| `style` なし、`favorite` あり | 不正な内容として例外(現在の形式は必ず `style` を持つため) |

スタイルと画像の有無の整合の検査(008)は変えない。

### 書き込みの規則(`seal`、1箇所)

- 内容(`DiaryContent`)と印(`boolean`)を受け取り、`{ ...content, favorite: 0 | 1 }` を封印する。
- 同じ行の暗号文(内容、絵日記なら画像)をすべて現在の鍵で封印し直し、`key_version` をそろえる(ADR-0002)。
- 編集・登録・解除は `withLockedDiary`(`SELECT … FOR UPDATE` のトランザクション)の中で行う(research.md §4)。
- `updated_at` は**編集だけ**で更新する。登録・解除では内容と画像を封印し直すが、`updated_at` は元の値のままにする(`updateDiary` の `{ touchUpdatedAt: false }`)。`updated_at` は絵日記の `imageUrl` の `?v=` としてフォロワーにも渡るため、操作の時刻を渡さないようにする(research.md §4、FR-007)。冪等な登録・解除(状態が変わらない)では書き込まない。

## repository の型(サーバー内部)

```ts
/** 復号した内容と印。保存する JSON を解釈した結果 */
type StoredDiary = { content: DiaryContent; favorite: boolean };

readStored(deps, row): StoredDiary          // readContent を置き換える(旧形式の解釈はここだけ)
insertDiary(deps, userId, date, entry, favorite): DiaryRow
updateDiary(deps, row, entry, favorite, { touchUpdatedAt }): DiaryRow   // tx を受け取れるようにする。編集は true、登録・解除は false
withLockedDiary(deps, userId, date, fn: (tx, row) => Promise<T>): Promise<T>  // 行がなければ fn を呼ばずに notFound を投げる
toDiary(row, stored, author): Diary         // favorite を写す唯一の場所
```

`DiaryEntry`(内容と画像の組)は変えない。印を `DiaryEntry` に入れないのは、編集のフォームから印が入り込まないようにするため(編集は印を変えない。FR-008)。

## 共有の型(`packages/shared`)

### `src/api.ts`

```ts
/** 010: favorite を追加。閲覧を許可された日記1件ごとの印(FR-013a) */
export type Diary = { date: string; body: string; author: UserSummary; favorite: boolean } & ( …008 のまま… );

/** GET /me/diaries?month= の応答。favoriteDates は dates の部分集合 */
export type CalendarMonth = { dates: string[]; favoriteDates: string[] };

/** PUT /me/diaries/:date/favorite の応答 */
export type FavoriteState = { favorite: boolean };
```

`DiaryPage` は変えない(件数・合計を持たない。plan.md T4)。

### `src/schemas.ts`

```ts
/** PUT /me/diaries/:date/favorite の本文。boolean 以外(文字列 'true' を含む)は拒否 */
export const favoriteBodySchema = z.strictObject({ favorite: z.boolean() });

/** POST /me/diaries(multipart)の任意の項目。省略は false、'true' / 'false' 以外は拒否 */
export const favoriteFormSchema = z.enum(['true', 'false']).optional();
```

## 検証のエラーコード(追加)

| 場所 | 項目 | コード | 条件 |
|---|---|---|---|
| `PUT /me/diaries/:date/favorite` | `favorite` | `invalid` | 本文が `{ favorite: boolean }` でない(キーなし、余分なキー、文字列、`null`) |
| `POST /me/diaries` | `favorite` | `invalid` | `'true'` / `'false'` 以外の値、またはファイル |

## エクスポートの日記(schemaVersion 3)

contracts/export-format.md を参照。各日記に `favorite: boolean` を必ず持つ。

## 端末

印を localStorage・IndexedDB・書きかけ(`draft-store`)に保存しない。画面の状態(React の state)として一時的に持つだけ(spec の「端末での保持」)。
