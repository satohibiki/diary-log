# Data Model: 絵日記の下書き

**Feature**: `057-diary-drafts` | **Date**: 2026-12-31

## 1. 絵日記(既存の `diaries` に状態を加える)

DDL は変えない。列は今のまま(`id`、`user_id`、`diary_date`、`content_enc`、`image_enc`、`key_version`、`created_at`、`updated_at`)。
一意制約 `diaries_user_date_unique`(1 人 1 日付 1 件)は下書きにも当てはまる。

### 暗号化した内容(`content_enc` の JSON)

| キー | 値 | 057 での扱い |
|---|---|---|
| `style` | `'picture' \| 'text' \| 'line'` | 変更なし |
| `body` | 文字列 | 下書きでは空文字を許す |
| `weather` | 天気(1 行日記は省略可) | 下書きでは全スタイルで省略を許す |
| `favorite` | `0 \| 1` | 変更なし |
| `tags` | `string[]` | 変更なし |
| `draft` | `0 \| 1` | **新規**。`1` は下書き、`0` は公開済み。書き込むときは必ず持つ(固定長。ADR-0030 決定 1) |

AAD は今のまま(`diary.content:<id>`、`diary.image:<id>`)。

### 読み込みの解釈(`parseStoredJson`。唯一の場所)

| 保存された JSON | 解釈 |
|---|---|
| `draft` なし(057 より前のすべての形式) | 公開済み(`draft: false`)。FR-023 |
| `draft: 0` / `draft: 1` | 公開済み / 下書き |
| `draft` が `0`・`1` 以外(`true`、`'1'`、`2`、`null` など) | 不正な内容として例外(固定の文言。内容を含めない) |
| `style` のない旧形式に `draft` がある | 不正な内容として例外 |

`readStored` の戻り値は `{ content, favorite, tags, draft }`。`content` の検証は次のとおり。

- 公開済み: 今の `diaryContentSchema`。スタイルと画像の有無が一致する(絵日記だけが画像を持ち、絵日記は必ず持つ)。
- 下書き: `draftContentSchema`。画像を持てるのは絵日記だけ(絵日記は画像を持たなくてもよい)。

### 状態の移り変わり

```mermaid
stateDiagram-v2
    [*] --> 下書き: 作成(draft=true)
    [*] --> 公開済み: 作成(draft 省略 / false)
    下書き --> 下書き: 編集(draft=true)
    下書き --> 公開済み: 編集(draft 省略 / false)。「保存する」の検証
    公開済み --> 公開済み: 編集(draft 省略 / false)
    公開済み --> 公開済み: 編集(draft=true)は 409 diary-published。何も書き込まない
    下書き --> [*]: 削除・退会
    公開済み --> [*]: 削除・退会
```

- お気に入りの登録/解除は状態を変えない(保存済みの `draft` を引き継ぐ)。`updated_at` も今と同じく変えない。
- 下書きの更新・公開は編集と同じく `updated_at` を更新する。
- 読み込みから書き込みまでは `withLockedDiary`(行ロック)の中で行う。下書きの同時保存は、あとから確定したほうが残る(spec Edge Cases)。

### 保存時の判定

| 判定 | 公開済み(「保存する」) | 下書き(「下書き保存」) |
|---|---|---|
| 日付(形式・未来でない) | 必須 | 必須(同じ) |
| スタイル | 必須 | 必須(同じ) |
| 絵日記の画像 | 必須 | 任意 |
| 画像のないスタイルの画像 | `not_allowed` | `not_allowed`(同じ) |
| 文章 | 必須(空白だけは不可)・上限 | 空を許す・上限は同じ |
| 1 行日記の改行 | 不可 | 不可(同じ) |
| 天気 | 絵日記・テキスト日記は必須 | 任意 |
| タグ | 0〜10 個・既存の規則 | 同じ |
| 何も入力がない(画像・空白以外の文章・天気・タグのどれもない) | 上の必須の判定で拒まれる | `{ field: 'content', code: 'empty' }` |
| 絵日記 → ほかのスタイルで保存済みの画像が消える | `discardImage=true` が必須 | 同じ |

規則は `packages/shared/src/schemas.ts`(`diaryContentSchema`・`draftContentSchema`・`STYLE_RULES`)の1箇所。サーバーと画面が共有する。

## 2. 閲覧の条件(`apps/server/src/social/view-policy.ts`。唯一の場所)

| 段 | 定義 | 適用 |
|---|---|---|
| 第1段(SQL) | `viewableOwnerCondition(viewerId)`(既存。変更なし) | 所有者が本人、または「公開」+ 承認済みのフォロー + ブロックなし |
| 第2段(復号後) | `isDiaryVisibleTo(viewerId, ownerId, draft)` = `ownerId === viewerId \|\| !draft` | 本人以外には公開済みだけ |
| 反応 | `resolveReactableDiary` = 第1段 + 第2段 + `!draft` | いいね・コメントの追加(本人も下書きには不可) |

第2段を満たさない行は、本人以外の応答のどこにも現れない(本文・件数・カーソル・`hasOlder` / `hasNewer`・`latestDate`・カレンダーの日付)。

## 3. 共有の型(`packages/shared/src/api.ts`)

```ts
type DiaryBase = { date: string; author: UserSummary; favorite: boolean; tags: string[] };

/** 公開済み(今の Diary と同じ形)に draft: false を加える */
type PublishedDiary = DiaryBase & { draft: false; body: string } & (
  | { style: 'picture'; weather: Weather; imageUrl: string }
  | { style: 'text'; weather: Weather; imageUrl: null }
  | { style: 'line'; weather: Weather | null; imageUrl: null }
);

/** 057: 下書き。本人にだけ返る。文章は空のことがあり、天気は null のことがあり、絵日記でも画像がないことがある */
type DraftDiary = DiaryBase & { draft: true; body: string } & (
  | { style: 'picture'; weather: Weather | null; imageUrl: string | null }
  | { style: 'text'; weather: Weather | null; imageUrl: null }
  | { style: 'line'; weather: Weather | null; imageUrl: null }
);

export type Diary = PublishedDiary | DraftDiary;

/** 057: GET /me/drafts の応答。本人の下書きの日付(新しい順、重複なし) */
export type DraftDates = { dates: string[] };
```

`ListedDiary`・`CountedDiary` は `Diary` を含むため、自動的に `draft` を持つ。`draft` を応答に写すのは `toDiary` の1箇所だけ。

## 4. 端末の書きかけ(IndexedDB `diary-drafts`。変更なし)

キー・値の形は変えない(ADR-0007)。057 で変えるのは、**下書き保存・公開に成功したときに、その日付の新規のキー
`<user>:new:<date>` と編集のキー `<user>:<date>` の両方を消す**ことだけ(research.md §7)。

## 5. エクスポートの manifest(`schemaVersion` 7)

各日記に `draft: boolean` を必ず含める。下書きでは `body` が空・`weather` なし・絵日記でも `image` なしがありうる。
詳細は [contracts/export-format.md](./contracts/export-format.md)。
