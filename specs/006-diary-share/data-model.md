# Data Model: 絵日記の共有

**Feature**: `006-diary-share` | **Plan**: [plan.md](./plan.md)

この機能では、保存するデータ(DB の表、項目、保存形式、エクスポートの形式)を変えない。以下は、ブラウザのメモリ上だけに存在する一時的なモデルである。

## 既存: 絵日記(`Diary`、`packages/shared`)

共有で使うのは次の4項目だけ(FR-008)。`author`(ID、ニックネーム、プロフィール画像の有無)と `imageUrl` は共有の内容に使わない。

| 項目 | 型 | 共有での使い方 |
|---|---|---|
| `date` | `YYYY-MM-DD` | 見出し `formatJapaneseDate`(例: `2026年11月7日(土)`)、日付欄 `formatDiaryDay`(例: `11月 7日(土)`) |
| `weather` | `sunny` / `cloudy` / `rainy` / `snowy` | `WEATHER_ICONS` と `WEATHER_LABELS`(例: `☀ 晴れ`) |
| `body` | 文字列(最大400文字、改行を含みうる) | 書いたとおりの文字。改行を保つ。省略しない |
| 画像 | WebP(長辺最大 1600px、埋め込み情報なし) | `GET /api/v1/me/diaries/:date/image` から取得(contracts/api.md) |

## 新規(一時的): 共有の形式 `ShareFormat`

```text
'page'       … 1枚の画像(US1)
'photo-text' … 画像とテキスト(US2)
```

- 形式は、ダイアログを開くたびに利用者が選ぶ。既定値や前回の選択を記憶しない(FR-013)。

## 新規(一時的): 共有用の内容 `ShareContent`

| 項目 | 型 | 制約 |
|---|---|---|
| `format` | `ShareFormat` | 必須 |
| `file` | `File` | 必須。`type` は `image/jpeg`。名前は `diary-YYYY-MM-DD.jpg`(日付以外の情報を含めない)。埋め込み情報なし(書き出した後に `stripJpegMetadata` で除去。FR-009) |
| `text` | `string` または なし | `format = 'photo-text'` のときだけ必須。`format = 'page'` では持たない |

- **テキストの形式**(`format = 'photo-text'`、FR-007):

  ```text
  {formatJapaneseDate(date)}
  天気: {WEATHER_LABELS[weather]}

  {body}
  ```

  - `body` は加工しない(エスケープもしない。平文として渡す)。改行は `\n` のまま保つ。
  - ID、ニックネーム、メールアドレス、URL を含めない(FR-008)。
- **「1枚の画像」の寸法**: research.md §3 の表のとおり。幅 1080px、高さは文章の行数で決まる。面積が 16,777,216 ピクセルを超える場合は全体を同じ比率で縮小する。
- **寿命**: 形式の選択で作り、次のいずれかで破棄する(FR-014)。破棄では、プレビュー用の Object URL を `URL.revokeObjectURL` で解放し、状態から取り除く。
  - 共有の成功、取り消し、失敗
  - 「やめる」、Esc、形式の選び直し
  - ダイアログまたは閲覧画面のアンマウント(ログアウト、ログイン切れを含む)
- **保存先**: なし。IndexedDB、localStorage、sessionStorage、Cache Storage、サーバーのいずれにも書かない。

## 新規(一時的): 共有ダイアログの状態 `ShareState`

```text
closed
  └─「共有する」→ (非対応) unsupported
               → (対応)   choosing
choosing
  └─ 形式を選ぶ → preparing(format)
preparing(format)
  ├─ 作成に成功 → previewing(content)
  └─ 作成に失敗 → failed(error)          … 共有機能は開かない(US3-1)
previewing(content)
  ├─「共有する」(確定) → sharing(content)
  ├─ 形式を選び直す → preparing(別の format)   … 内容を破棄してから
  └─「やめる」/ Esc → closed                  … 内容を破棄。何も渡さない(US1-6)
sharing(content)
  ├─ 成功        → closed                    … 内容を破棄。表示なし
  ├─ AbortError  → closed                    … 内容を破棄。エラーを表示しない(FR-019)
  └─ その他の失敗 → failed(error)             … 内容を破棄(FR-018)
unsupported / failed
  └─「閉じる」/ Esc → closed
```

- 状態遷移の規則: `navigator.share` を呼ぶのは `previewing → sharing` の遷移だけ。この遷移は確定のボタンのクリックでのみ起きる(FR-010、FR-013)。
- `preparing` 中に閉じた場合、作成の完了を待たずに `closed` にし、完了した内容は直ちに破棄する(古い作成結果をプレビューに出さない)。
