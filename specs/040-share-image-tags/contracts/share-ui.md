# Contract: 共有のダイアログと「1枚の画像」(040 による変更)

**Feature**: `040-share-image-tags` | 006 の `specs/006-diary-share/contracts/share-ui.md` への差分だけを書く。書いていないことは 006(と 008・032・039)のまま。

**API の変更はない。** サーバーの経路・応答・権限は変えない(006 contracts/api.md のまま)。

## §1 モジュールの約束(`apps/web/src/features/share/`)

### `share-content.ts`

| 名前 | 040 での約束 |
|---|---|
| `ShareFields` | 変えない。`tags?: never` を残す |
| `PageShareFields`(新規) | `Omit<ShareFields, 'tags'> & { tags: readonly string[] }`。`tags` は必須 |
| `buildShareText(fields: ShareFields)` | 変えない。`PageShareFields` の値は型検査で渡せない |
| `assertShareableTags(tags)`(新規) | `tagsSchema` を満たし、検証後の値が入力と同じなら何もしない。満たさなければ `Error` を投げる。メッセージにタグの文字を含めない |
| `TAG_NOTE`(新規) | 付箋の寸法の定数(research.md §3: 文字 36、行の高さ 48、左右の余白 16、上 12(糊の帯 8 を含む)、下 8、横の間隔 16、行の間隔 20、欄の上の余白 24、下の余白 8) |
| `layoutTags(tags, measure)`(新規) | data-model.md の `TagsLayout` を返す純粋な関数。タグが0個なら `{ notes: [], height: 0 }` |
| `layoutPage(lineCount, { picture, tagsHeight })` | `tagsHeight`(既定 0)を高さに加え、縮小率をタグの欄を含む全体で求める。`tagsHeight = 0` なら 040 より前と同じ値 |

### `render.ts`

`renderPageImage(input: PageShareFields & { image?: Blob }): Promise<File>`

処理の順:

1. `assertShareableTags(input.tags)`。失敗したら、書体の読み込み・Canvas の作成をせずに、`UserFacingError('共有用の画像を作れませんでした')` で拒否する(既存の `failsAsUserFacing`)。
2. 書体の読み込み(research.md §5)。文字列に `#` とタグを加える。
3. 文章の折り返し、`layoutTags`、`layoutPage(..., { tagsHeight })`。
4. 既存の描画(見出し・枠・絵・日付と天気・罫線と文章)。
5. タグが1つ以上あれば、罫線の文章欄の下に付箋を描く。各付箋は `box` の中心を原点に `rotation` だけ回し、
   1. 影を付けて地を `TAG_NOTE_LIGHT_COLORS[color]` で塗る
   2. 影を外して上端 8px に `rgb(0 0 0 / 0.06)` を重ねる
   3. `COLORS.ink` で `lines` を `fillText` で描く(1行ずつ。タグの文字はこの呼び出しにだけ渡す)
6. 既存のページの枠線、JPEG への書き出しと埋め込み情報の除去。ファイル名は `diary-<date>.jpg` のまま。

**描いてはならないもの**(006 FR-008 のまま): ID、ニックネーム、プロフィール画像、メールアドレス、URL、タグ検索へのリンク、サービス名。タグは文字として描くだけ。

### `ShareDialog.tsx`

- `pageFieldsOf(diary)` を加え、`ShareSource = { fields, pageFields }` を形式の `build` に渡す。「1枚の画像」の `build` だけが `pageFields` を使う。
- 「画像とテキスト」「テキスト」の `build` は今のまま `fields` だけを使う。

## §2 画面の約束(共有のダイアログ)

| 状態 | タグのある日記 | タグのない日記 |
|---|---|---|
| 形式を選ぶ(「1枚の画像」の説明) | 絵日記: 「絵、日付、天気、文章、タグを1枚の画像にまとめます」/ 画像のない日記: 「日付、天気、文章、タグを1枚の画像にまとめます」 | 今のまま(「絵、日付、天気、文章を…」/「日付、天気、文章を…」) |
| 「1枚の画像」のプレビュー | プレビューの画像(`img`「共有する画像のプレビュー」)にタグが描かれている。既存の注意書きの前に `p.share-dialog__notice`「タグも画像に含まれます。」 | 今のまま(「タグも…」は出さない) |
| 「画像とテキスト」「テキスト」のプレビュー | 今のまま。タグは画像にもテキストにも含まれない。「タグも…」は出さない | 今のまま |

- 含める・含めないを選ぶ操作(チェックボックス・切り替え)は置かない(人間の回答 Q1 = A)。
- 形式の選択・プレビュー・確定・取り消しのキーボード操作、360px で横スクロールなし、WCAG 2.1 AA は 006 のまま(FR-010)。追加の注意書きは1行の文で、既存の `share-dialog__notice` の見た目を使う。
- タグの文字はダイアログの DOM(注意書き・説明・`alt`)に入れない。プレビューの画像の中にだけある。

## §3 データの取り扱いの説明(`PrivacyPage.tsx`)

「共有」の節の該当の文を次に改める(research.md §7)。

> 共有する内容は絵、日付、天気、文章だけです(「1枚の画像」では日記のタグも画像に含めます)。ID、ニックネーム、URL は含めません。

## §4 E2E の記録の拡張(`e2e/helpers/share.ts`)

付箋の色を確かめるため、`fillText` の記録に加えて、`fillRect`(または付箋の地を塗る呼び出し)のときの `fillStyle` を記録できるようにする(`window.__canvasFills`)。既存の `__canvasText`・`__drawImageCount` の記録と、それを使う既存のテストは変えない。
