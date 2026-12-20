# Data Model: ノートの裏表紙にも、表紙と同じようにテキスト・絵文字を配置して飾る

**Feature**: `038-back-cover-decorations` | **Date**: 2026-12-20 | **ADR**: [ADR-0025](../../docs/adr/0025-back-cover-decorations.md)

035 の data-model(`specs/035-cover-story-decorations/data-model.md`)を前提とし、ここでは変わる部分だけを書く。

## §1 飾り(`CoverDecoration`)— 変えない

型・規則・定数・違反のコードは 035 data-model.md §1 のまま。表紙と裏表紙で同じ定義を使う(FR-002、憲章 VII)。裏表紙の飾りの `x`・`y` は裏表紙の板の幅・高さに対する割合、`size` は裏表紙の板の幅に対する割合と読む。

## §2 面(`CoverSide`)— 新規

`packages/shared/src/cover.ts` に加える。

```ts
export const COVER_SIDES = ['front', 'back'] as const;
export type CoverSide = (typeof COVER_SIDES)[number]; // 'front' = 表紙、'back' = 裏表紙
```

## §3 面ごとの飾りの集まり(保存の単位)

- 1人の利用者につき、**面ごとに**0〜1行(最大2行)。配列の順番が重なり順。
- 「保存」で、その面の集まりだけをまとめて置き換える。0 個の保存はその面の行だけを削除する。
- 上限 20 個は面ごとの集まりに対する規則(FR-004)。

### テーブル `cover_decorations`(変更。マイグレーション `0006_back_cover_decorations.sql`)

| 列 | 型 | 制約 | 説明 |
|---|---|---|---|
| `user_id` | `uuid` | PK の一部、`REFERENCES users(id) ON DELETE CASCADE` | 持ち主(変えない) |
| `side` | `cover_side`(enum: `'front'`、`'back'`) | PK の一部、NOT NULL、**既定値なし** | 面(新規) |
| `content_enc` | `bytea` | NOT NULL | 集まりの暗号文(変えない) |
| `key_version` | `integer` | NOT NULL | 暗号鍵のバージョン(変えない) |

- 主キー: `(user_id, side)`(`user_id` から変更)。
- 作成日時・更新日時の列は持たない(035 と同じ)。
- 平文の列は `user_id` と `side`。内容・位置・大きさ・個数は暗号文の中。

Drizzle(`apps/server/src/platform/db/schema.ts`):

```ts
export const coverSide = pgEnum('cover_side', COVER_SIDES);
export const coverDecorations = pgTable(
  'cover_decorations',
  {
    userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    side: coverSide('side').notNull(),
    contentEnc: bytea('content_enc').notNull(),
    keyVersion: integer('key_version').notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.side] })],
);
```

### マイグレーション 0006 の手順

1. `CREATE TYPE "public"."cover_side" AS ENUM('front', 'back');`
2. `ALTER TABLE "cover_decorations" ADD COLUMN "side" "cover_side" DEFAULT 'front' NOT NULL;`(既存の行はすべて表紙)
3. `ALTER TABLE "cover_decorations" ALTER COLUMN "side" DROP DEFAULT;`(以後の書き込みは面を必ず指定する)
4. `ALTER TABLE "cover_decorations" DROP CONSTRAINT "cover_decorations_pkey";`
5. `ALTER TABLE "cover_decorations" ADD CONSTRAINT "cover_decorations_user_id_side_pk" PRIMARY KEY("user_id","side");`

`drizzle-kit generate` の出力を基にし、2・3 の既定値の扱いが出力にない場合は手で加える。既存の暗号文は変えない(表紙の AAD は変わらない)。主キーの制約名は生成結果に合わせてよい。

### 暗号文の中身

面にかかわらず 035 と同じ `{"decorations":[...]}`。

| 面 | AAD |
|---|---|
| `front` | `cover.decorations:<user_id>`(035 のまま) |
| `back` | `cover.back.decorations:<user_id>`(新規) |

- 面と AAD の種別名の対応は `apps/server/src/cover/repository.ts` の表(`Record<CoverSide, string>`)1つだけで決め、`verify-restore.ts`・`scripts/verify-encryption.ts` もこの表を使う(憲章 VII。スクリプトから import できない場合は、その理由をコードに書いて同じ値を参照する)。
- 解釈の失敗の例外は内容を含まない。メッセージは面に合わせる(「保存されている表紙の飾りが不正です」/「保存されている裏表紙の飾りが不正です」)。

### repository の関数(`apps/server/src/cover/repository.ts`)

| 関数 | 変更 |
|---|---|
| `sealCover(deps, userId, side, decorations)` | `side` を加え、AAD を面で選ぶ |
| `readCover(deps, row)` | `row` に `side` を含め、AAD を面で選ぶ |
| `loadCover(deps, userId, side, tx?)` | `WHERE user_id = ? AND side = ?` |
| `saveCover(deps, userId, side, decorations)` | 0 個は `DELETE … WHERE user_id = ? AND side = ?`、それ以外は `INSERT … ON CONFLICT (user_id, side) DO UPDATE` |
| `coversFor(deps, tx, viewerCondition, ownerIds, side)` | `side` を必須で加え、その面の行だけを読む |

### 状態の遷移(面ごとに独立)

```text
[表紙]   行なし ──PUT /me/cover(1個以上)──▶ 行あり ──PUT /me/cover(0個)──▶ 行なし
[裏表紙] 行なし ──PUT /me/back-cover(1個以上)──▶ 行あり ──PUT /me/back-cover(0個)──▶ 行なし
退会(CASCADE): 両方の行を削除
```

片方の面の遷移は、もう片方の面の行を読まず・書かない(FR-003)。

## §4 編集中の下書き(端末だけ)

| 面 | キー |
|---|---|
| `front` | `<user>:cover`(035 のまま。既存の下書きを失わない) |
| `back` | `<user>:back-cover`(新規) |

- ストア・値の形・検証・書く頻度・消す契機は 035 data-model.md §3 と同じ。消す契機の「保存・キャンセル・破棄」は、その面のキーだけを消す(FR-006)。ログアウト(`clearAllDrafts`)は両方を消す。
- 関数(`apps/web/src/lib/draft-store.ts`): `saveCoverDraft(user, side, decorations)`、`loadCoverDraft(user, side)`、`clearCoverDraft(user, side)`。

## §5 API の型(`packages/shared/src/api.ts`)

```ts
/** 035・038: 本人の表紙・裏表紙の飾りの経路(画面・サーバーが共有する) */
export const COVER_API_PATHS = { front: '/me/cover', back: '/me/back-cover' } as const satisfies Record<CoverSide, string>;

/** 035: 本人の飾り(GET・PUT の応答、PUT の要求)。面にかかわらず同じ形 */
export type CoverDecorations = { decorations: CoverDecoration[] };

/** 027 + 035: 表紙の一覧の1冊(変えない。裏表紙の飾りを含めない。FR-011) */
export type NotebookCover = { author: UserSummary; latestDate: string; coverDecorations: CoverDecoration[] };

/** 027 + 035 + 038: ノートの1まとまり */
export type NotebookSlice = {
  items: ListedDiary[];
  hasOlder: boolean;
  hasNewer: boolean;
  latestDate: string | null;
  coverDecorations: CoverDecoration[];
  backCoverDecorations: CoverDecoration[];
};
```

## §6 編集画面の状態 — 変えない

`cover-editor-state.ts` の reducer・派生する値は 035 data-model.md §5 のまま。面は状態に持たず、画面の引数(`side`)として外から与える(状態の遷移は面によらない)。

## §7 画面の状態(`apps/web/src/features/notebook/Notebook.tsx`)

| 値 | 説明 |
|---|---|
| `coverDecorations`(既存) | 最後に受け取った応答の表紙の飾り |
| `backCoverDecorations`(新規) | 最後に受け取った応答の裏表紙の飾り。応答の値を `coverDecorationsSchema` で確かめてから入れる(表紙と同じ `toCover` を使う) |
| 面ごとの通し番号(既存の `coverEpochRef` を面ごとに) | その面の全消去より前に出した要求の、その面の飾りを反映しない |
| 面ごとの全消去の失敗(既存の `clearError` を面ごとに) | 表紙の下・裏表紙の下にそれぞれ示す |

## §8 エクスポート(`manifest.json` schemaVersion 6)

```json
{
  "schemaVersion": 6,
  "exportedAt": "2026-12-20T09:00:00.000Z",
  "coverDecorations": [ { "kind": "text", "text": "2027年の日記", "x": 0.5, "y": 0.3, "size": 0.12 } ],
  "backCoverDecorations": [ { "kind": "emoji", "text": "🌙", "x": 0.7, "y": 0.8, "size": 0.2 } ],
  "diaries": [ ... schemaVersion 5 と同じ ... ]
}
```

- `backCoverDecorations` は必ず持つ(飾りがなければ `[]`)。項目・規則は `coverDecorations` と同じ。
- 詳しい規則とインポートの扱いは [contracts/export-format.md](./contracts/export-format.md)。

## §9 インポートの結果(`apps/web/src/features/profile/import.ts`)

```ts
export type CoverImportResult = { imported: number; skippedExisting: boolean; failed: { index: number; reason: string }[] }; // 変えない
export type ImportResult = {
  created: number;
  skipped: number;
  failed: { date: string; reason: string }[];
  cover?: CoverImportResult;      // schemaVersion 5・6
  backCover?: CoverImportResult;  // schemaVersion 6 だけ(新規)
};
```
