# Data Model: 日記スタイルの切り替え

**Feature**: `008-diary-entry-styles` | **Date**: 2026-12-05

根拠は [research.md](./research.md) の各節を参照。

## スタイル(DiaryStyle)

| 値 | 表示名 | 画像 | 天気 | 文章 | 改行 |
|---|---|---|---|---|---|
| `picture` | 絵日記 | 必須(1枚) | 必須 | 1〜400文字(`BODY_MAX`) | 可 |
| `text` | テキスト日記 | 持たない | 必須 | 1〜400文字(`BODY_MAX`) | 可 |
| `line` | 1行日記 | 持たない | 任意 | 1〜50文字(`LINE_BODY_MAX`) | 不可(`\n`・`\r`) |

- 文字数は書記素で数える(`graphemeLength`。001 と同じ)。空白のみの文章は未入力(`empty`)。
- 天気の値は 001 の `sunny` / `cloudy` / `rainy` / `snowy` のまま。
- 定義の場所: `packages/shared/src/schemas.ts` の `DIARY_STYLES`、`diaryStyleSchema`、`LINE_BODY_MAX`、`lineBodySchema`、`STYLE_RULES`、`diaryContentSchema`(research.md §5)。表示名は Web の `apps/web/src/lib/styles.ts`(`STYLE_LABELS`。天気の `WEATHER_LABELS` と同じ置き方)。

### 検証のエラーコード(`field` / `code`)

| 条件 | field | code |
|---|---|---|
| `style` がない、または未知の値 | `style` | Zod の enum のエラーコード(既存の天気の検証と同じ変換) |
| 文章が空白のみ | `body` | `empty` |
| 文章が上限を超える | `body` | `too_long` |
| 1行日記の文章に改行がある | `body` | `line_break` |
| 天気が必須のスタイルで未選択 | `weather` | 既存と同じ(Zod の enum のエラーコード) |
| 絵日記で画像がない(作成、または他のスタイルから絵日記への変更) | `image` | `required` |
| テキスト日記・1行日記で画像を送った | `image` | `not_allowed` |
| 保存済みの絵日記を画像のないスタイルへ変えるのに `discardImage=true` がない | `image` | `discard_required` |

## 日記(diaries テーブル)

| 列 | 型 | 変更 | 説明 |
|---|---|---|---|
| `id` | uuid | なし | |
| `user_id` | uuid | なし | |
| `diary_date` | date | なし | 平文(憲章 II の例外)。`(user_id, diary_date)` で一意(スタイルにかかわらず1日1件。FR-010) |
| `content_enc` | bytea NOT NULL | **値の形が変わる** | 内容の JSON を暗号化したもの(AAD `diary.content:<id>`)。下の表 |
| `image_enc` | bytea | **NOT NULL を外す** | 画像(WebP)の暗号文(AAD `diary.image:<id>`)。`picture` のときだけ値を持ち、ほかは `NULL` |
| `key_version` | integer | なし | |
| `created_at` / `updated_at` | timestamptz | なし | |

### content_enc の中身(復号後の JSON)

| 形式 | JSON | `image_enc` |
|---|---|---|
| 旧形式(本機能の追加前に保存) | `{ "body", "weather" }` | NOT NULL → `picture` として読む |
| `picture` | `{ "style": "picture", "body", "weather" }` | NOT NULL |
| `text` | `{ "style": "text", "body", "weather" }` | NULL |
| `line`(天気あり) | `{ "style": "line", "body", "weather" }` | NULL |
| `line`(天気なし) | `{ "style": "line", "body" }` | NULL |

- 読み込みの規則(`readContent`):
  1. 復号した JSON を検証する。`style` のある形は `diaryContentSchema`、ない形は旧形式のスキーマ(`{ body: bodySchema, weather: weatherSchema }`)で検証し、旧形式は `style: 'picture'` にする。
  2. `style === 'picture'` と `image_enc !== null` が一致しなければ例外(内容を含まない固定のメッセージ。ログには ID のみ)。
  3. どちらにも当てはまらない JSON は例外。
- 書き込みの規則: 作成・更新は必ず `style` 付きの形で書く。旧形式の行を更新すると、`style: 'picture'` 付きの形に置き換わる(内容は変えない)。

### サーバー内の型(`apps/server/src/diaries/repository.ts`)

```ts
type DiaryContent =
  | { style: 'picture'; body: string; weather: Weather }
  | { style: 'text'; body: string; weather: Weather }
  | { style: 'line'; body: string; weather?: Weather };
```

`insertDiary` / `updateDiary` は「`picture` なら画像の `Buffer`、それ以外は `null`」の組を型で受け取る(組み合わせの誤りを型検査で防ぐ)。

### マイグレーション

- `apps/server/drizzle/0002_diary_styles.sql`: `ALTER TABLE "diaries" ALTER COLUMN "image_enc" DROP NOT NULL;`(drizzle-kit で生成し、`meta/0002_snapshot.json` と `_journal.json` を更新)
- 既存の行は書き換えない(research.md §3)。

## 書きかけ(IndexedDB `diary-drafts` / `drafts`、バージョン 1)

| 項目 | 型 | 変更 | 説明 |
|---|---|---|---|
| `date` | string | なし | |
| `style` | `DiaryStyle` | **追加** | 選ばれていたスタイル。旧形式(項目なし)は `picture` として読む。未知の値は読み込みの失敗として示す |
| `body` | string | なし | 全スタイルで共有する1つの文章(改行や上限超過を含みうる) |
| `weather` | `Weather \| ''` | なし | `''` は未選択 |
| `image` | 画像(`{ type, data }`)\| null | なし | 選んだ画像。画像のないスタイルを選んでいても保持する |

- キー(`<user>:new:<date>`、`<user>:<date>`)、空の判定(`isEmptyDraft`)、保存成功時とログアウト時の消去は変えない(ADR-0007、research.md §13)。

## 記入画面の状態(`DiaryEditor`)

| 状態 | 型 | 説明 |
|---|---|---|
| `style` | `DiaryStyle` | 選ばれているタブ。新規は `picture`、書きかけがあれば書きかけの値、編集は書きかけ → 保存されたスタイルの順(FR-002、FR-015) |
| `body` / `weather` / `image` | 既存 | タブを切り替えても変えない(FR-004) |
| `existingImageUrl` | string \| null | 編集時の保存済みの画像。`picture` 以外のタブを選んでも保持し、`picture` に戻すと表示する(US5-5) |
| `savedStyle` | `DiaryStyle` \| null | 編集時の保存済みのスタイル。画像の削除の確認の要否の判定に使う |

### 保存時の判定(送信前)

```text
style = 選ばれているタブ
missing = []
if style == picture and image == null and !(editing and existingImageUrl != null): missing += 絵(画像)
if body.trim() == '':                                     missing += 文章
if STYLE_RULES[style].weather == required and weather == '': missing += 天気
if style == line and 改行がある:                           エラー「1行日記に改行は使えません」
if 文字数 > 上限:                                           エラー「…文字までです(n文字多い)」
if editing and savedStyle == picture and style != picture:
    confirm(「保存すると絵(画像)が削除され、元に戻せません」) → 取り消しなら何も送らない
送信する項目: style, body, weather(未選択なら送らない), image(picture で新しく選んだときだけ),
              date(新規のみ), discardImage=true(上の確認を確定したときだけ)
```

## 応答の型(`packages/shared/src/api.ts` の `Diary`)

```ts
type Diary = { date: string; body: string; author: UserSummary } & (
  | { style: 'picture'; weather: Weather; imageUrl: string }
  | { style: 'text'; weather: Weather; imageUrl: null }
  | { style: 'line'; weather: Weather | null; imageUrl: null }
);
```

## 共有の内容(006 の `ShareContent` の拡張)

| 形式 | 対象 | `navigator.share` に渡すもの |
|---|---|---|
| `page`(1枚の画像) | 全スタイル | `{ files: [JPEG] }`。画像のない日記は絵の枠のないページ |
| `photo-text`(画像とテキスト) | `picture` のみ | `{ files: [JPEG], text }` |
| `text`(テキスト) | `text` / `line` のみ | `{ text }` |

- `ShareFields` は `{ date; weather: Weather \| null; body }`。テキストは天気が `null` のとき天気の行を含めない。

## エクスポートの manifest(`schemaVersion` 2)

[contracts/export-format.md](./contracts/export-format.md) を参照。

## 状態遷移: 保存済みの日記のスタイル

```mermaid
stateDiagram-v2
  picture --> text: PUT style=text, discardImage=true(画像を削除)
  picture --> line: PUT style=line, discardImage=true(画像を削除)
  text --> picture: PUT style=picture + image(必須)
  line --> picture: PUT style=picture + image(必須)、weather(必須)
  text --> line: PUT style=line(改行なし・50文字以内)
  line --> text: PUT style=text + weather(必須)
```
