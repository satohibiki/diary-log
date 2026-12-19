# Data Model: ノートの表紙に、ストーリーのようにテキスト・絵文字を自由に配置して飾る

**Feature**: `035-cover-story-decorations` | **Date**: 2026-12-18 | **ADR**: [ADR-0024](../../docs/adr/0024-cover-decorations-storage.md)

## §1 表紙の飾り(`CoverDecoration`)

1人の利用者の表紙に置かれた、1つのテキストまたは絵文字。型と規則は `packages/shared/src/cover.ts` の1箇所に定義する(憲章 VII)。

```ts
type CoverDecoration = {
  kind: 'text' | 'emoji';
  text: string;
  x: number;    // 中心の横の位置。表紙の板の幅に対する割合 0〜1
  y: number;    // 中心の縦の位置。表紙の板の高さに対する割合 0〜1
  size: number; // 文字の大きさ(フォントサイズ)。表紙の板の幅に対する割合 0.05〜1
};
```

| 値 | 規則 | 違反のコード(422 の `code`) | spec |
|---|---|---|---|
| オブジェクト | 上の5つのキーだけ(strict。未知のキーは不可) | `invalid` | FR-007a |
| `kind` | `'text'` / `'emoji'` | `invalid` | FR-003 |
| `text`(text) | 書記素で 1〜50、かつ UTF-16 の長さ(`text.length`)が 200 以下。`trim()` が空でない。`\p{Cc}`・`U+2028`・`U+2029` を含まない | `empty` / `too_long` / `invalid_char` | FR-010 |
| `text`(emoji) | 書記素がちょうど1つで、`/^\p{RGI_Emoji}$/v` に一致(UTF-16 の長さ 200 以下の規則も共通で適用する。RGI の絵文字は最長でも 15 前後のため、実際には常に満たす) | `not_single_emoji`(200 を超える場合は `too_long`) | FR-003a |
| `x`・`y` | 有限の数(`NaN`・`Infinity` 不可)、0 以上 1 以下 | `out_of_range` | FR-005、FR-006 |
| `size` | 有限の数、0.05 以上 1 以下 | `out_of_range` | FR-005 |

定数(`packages/shared/src/cover.ts`):

| 名前 | 値 |
|---|---|
| `COVER_DECORATION_MAX` | 20 |
| `COVER_TEXT_MAX` | 50(書記素) |
| `COVER_TEXT_MAX_UNITS` | 200(UTF-16 の長さ。下の「UTF-16 の長さの上限」) |
| `COVER_SIZE_MIN` / `COVER_SIZE_MAX` | 0.05 / 1 |
| `COVER_SIZE_DEFAULT` | 0.12(追加したときの大きさ) |
| `COVER_MOVE_STEP` / `COVER_MOVE_STEP_LARGE` | 0.02 / 0.1(矢印キー・ボタン / Shift と一緒) |
| `COVER_SIZE_FACTOR` | 1.2(「大きく」で掛け、「小さく」で割る) |

### UTF-16 の長さの上限(`COVER_TEXT_MAX_UNITS` = 200)

書記素の数(50)だけでは、1つの書記素に結合文字をいくらでも連ねられるため、1つの飾りの長さに上限がなくなる(Spec Auditor M1)。そのため、`text` の UTF-16 の長さ(JavaScript の `string.length`)にも上限を設ける。規則は `coverDecorationSchema` の1箇所に置き、編集画面・サーバー・インポートが同じものを使う(憲章 VII)。

- **値 200 の根拠**:
  - 正当な入力を妨げない: 日本語・英字は1書記素 1 単位で、50 文字なら 50。濁点を分けた形(`か` + `U+3099`)などの結合文字を含んでも1書記素 2〜3 単位で、50 文字で 150 以下。RGI の絵文字は最長の ZWJ の組み合わせ(例: 肌の色付きの `👩🏻‍❤️‍💋‍👩🏼`)で 15 単位前後のため、文章に交ぜても 200 に収まる(長い ZWJ の絵文字だけを 14 個以上並べた場合だけ超える)。
  - 大きさを抑える: UTF-8 で1単位あたり最大 3 バイトのため、1つの飾りは最大 600 バイト、20 個で約 12 KB、表紙の一覧(最大 50 人)で約 600 KB に抑えられる。書記素だけの規則では、`bodyLimit`(64 KiB)まで1つの飾りを長くできた。
  - 1書記素あたり平均 4 単位で、書記素の上限(50)とつり合う。
- **違反のコード**: `too_long`(書記素の上限と同じ)。インポートの理由も「文字が空か、長すぎます(50 文字まで)」と同じにする。
- **編集画面**: 入力欄・「文字を変更」で、書記素が 50 以下でも UTF-16 の長さが 200 を超える入力は受け付けず、「文字が長すぎます」を示す(`notice: 'too_long'`)。
- **`bodyLimit`(64 KiB)**: 変えない。この上限で正当な要求の最大は約 14 KB になり、64 KiB は要求全体の大きさの上限(未知のキー・不正な形の本文も含めた DoS の抑え)として残す。

公開する関数:

- `coverDecorationSchema`(Zod。上の規則)
- `coverDecorationsSchema`(Zod。`coverDecorationSchema` の配列、0〜20 個)
- `isSingleEmoji(value: string): boolean`(書記素が1つで `\p{RGI_Emoji}` に一致)
- `clampCenter(v: number): number`(0〜1 に収める)・`clampSize(v: number): number`(0.05〜1 に収める)— 編集画面の操作用

## §2 表紙の飾りの集まり(保存の単位)

- 1人の利用者につき0〜1行。`CoverDecoration[]` の**配列の順番が重なり順**(先頭が最背面、末尾が最前面)。
- 「保存」でまとめて置き換える。0 個の保存は行を削除する(飾りがない状態の表し方は「行がない」の1つだけ)。

### テーブル `cover_decorations`(マイグレーション `0005_cover_decorations.sql`)

| 列 | 型 | 制約 | 説明 |
|---|---|---|---|
| `user_id` | `uuid` | PK、`REFERENCES users(id) ON DELETE CASCADE` | 持ち主 |
| `content_enc` | `bytea` | NOT NULL | 集まりの暗号文 |
| `key_version` | `integer` | NOT NULL | 暗号鍵のバージョン |

- 作成日時・更新日時の列は持たない(憲章 II)。
- 平文の列は `user_id` だけ。内容・位置・大きさ・個数は暗号文の中。

### 暗号文の中身

```json
{"decorations":[{"kind":"text","text":"2027年の日記","x":0.5,"y":0.3,"size":0.12},{"kind":"emoji","text":"🌸","x":0.8,"y":0.15,"size":0.2}]}
```

- AES-256-GCM、AAD `cover.decorations:<user_id>`(`aad('cover.decorations', userId)`)。
- 封印(`sealCover`)と解釈(`readCover`)は `apps/server/src/cover/repository.ts` の1箇所だけ。解釈では `{ decorations }` だけを持つ strict なオブジェクトと `coverDecorationsSchema` で検証し、満たさなければ内容を含まない例外(「保存されている表紙の飾りが不正です」)にする。補わない(憲章 VIII)。

### 状態の遷移

```text
行なし(飾りなし) ──PUT(1個以上)──▶ 行あり ──PUT(1個以上)──▶ 行あり(置き換え。後の保存が残る)
      ▲                                    │
      └──────── PUT(0個)/ 退会(CASCADE) ──┘
```

## §3 編集中の下書き(端末だけ)

- IndexedDB `diary-drafts` / ストア `drafts`(既存。バージョン 1 のまま)、キー `<user>:cover`。
- 値: `{ decorations: CoverDecoration[] }`。
- 読み込み時に `coverDecorationsSchema` で検証する。満たさなければ復元しない(消さない)。
- 書く: 編集中の集まりが、開いたときの保存済みの集まりと異なる間に書く。同じに戻ったら消す。ドラッグ・ピンチの途中(`pointermove`)では書かず、操作の終わり(`pointerup`・`pointercancel`)で書く。ボタン・キー・文字の変更では、最後の変更から 300ms 間引いて書く(連続した矢印キーの押下で書き込みが続かないようにする)。画面を離れる前(`pagehide`)には、間引きの待ちを待たずに書く。
- 消す: 保存の成功、キャンセル、「破棄する」、ログアウト(`clearAllDrafts`)。
- サーバーには送らない。保存済みの飾りは端末に書かない(FR-022)。
- 関数(`apps/web/src/lib/draft-store.ts` に追加): `saveCoverDraft(user, decorations)`、`loadCoverDraft(user)`、`clearCoverDraft(user)`。

## §4 API の型(`packages/shared/src/api.ts`)

```ts
/** 035: 本人の表紙の飾り(GET /me/cover・PUT /me/cover の応答、PUT の要求) */
export type CoverDecorations = { decorations: CoverDecoration[] };

/** 027 + 035: 表紙の一覧の1冊 */
export type NotebookCover = { author: UserSummary; latestDate: string; coverDecorations: CoverDecoration[] };

/** 027 + 035: ノートの1まとまり */
export type NotebookSlice = { items: ListedDiary[]; hasOlder: boolean; hasNewer: boolean; latestDate: string | null; coverDecorations: CoverDecoration[] };
```

## §5 編集画面の状態(`apps/web/src/features/cover/cover-editor-state.ts`)

画面の状態は純粋な関数(reducer)で扱い、Node の単体テストで確かめる。

```ts
type EditorState = {
  saved: CoverDecoration[];      // 開いたときに読み込んだ保存済みの集まり(比較用)
  items: CoverDecoration[];      // 編集中の集まり(配列の順番が重なり順)
  selected: number | null;       // 選んでいる飾りの位置
  notice: EditorNotice | null;   // 上限・不正な絵文字・空の飾りの除外などの知らせ
};
```

| 操作(action) | 結果 |
|---|---|
| `add(kind, text)` | 規則を満たせば `{ x: 0.5, y: 0.5, size: COVER_SIZE_DEFAULT }` で末尾(最前面)に加えて選ぶ。20 個なら加えず `notice: 'limit'`。絵文字が1つでなければ `notice: 'not_single_emoji'` |
| `select(i)` / `deselect()` | 選択を変える |
| `moveTo(x, y)` | 選んだ飾りの中心を `clampCenter` で 0〜1 に収めて置く(ドラッグ) |
| `moveBy(dx, dy)` | 同上(矢印キー・ボタン) |
| `resizeTo(size)` / `scale(factor)` | `clampSize` で 0.05〜1 に収める(ピンチ・ボタン・キー) |
| `editText(text)` | 選んだテキストの飾りの文字を変える。51 文字目は受け付けず `notice: 'too_long'` |
| `remove()` | 選んだ飾りを除き、選択を外す |
| `toFront()` / `toBack()` | 選んだ飾りを配列の末尾 / 先頭へ移す |
| `restore(draft)` / `discard()` | 下書きで `items` を置き換える / 下書きを捨てて `items = saved` |
| `prepareSave()` | 空白だけのテキストの飾りを除いた集まりと、除いた数を返す(除いた数が1以上なら `notice: 'removed_empty'`) |

派生する値: `dirty = !equal(items, saved)`(下書きの保持と離れる前の確認に使う)。

## §6 エクスポート(`manifest.json` schemaVersion 5)

```json
{
  "schemaVersion": 5,
  "exportedAt": "2026-12-18T09:00:00.000Z",
  "coverDecorations": [
    { "kind": "text", "text": "2027年の日記", "x": 0.5, "y": 0.3, "size": 0.12 },
    { "kind": "emoji", "text": "🌸", "x": 0.8, "y": 0.15, "size": 0.2 }
  ],
  "diaries": [ ... schemaVersion 4 と同じ ... ]
}
```

- `coverDecorations` は必ず持つ(飾りがなければ `[]`)。配列の順番が重なり順。
- 詳しい規則とインポートの扱いは [contracts/export-format.md](./contracts/export-format.md)。
