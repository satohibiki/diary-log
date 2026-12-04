# UI Contract: 共有ダイアログと端末の共有機能への受け渡し

**Feature**: `006-diary-share` | **Plan**: [plan.md](./plan.md)

## 1. 閲覧画面の「共有する」(FR-002、FR-003)

- `DiaryView` で、表示している絵日記の `author.handle` がログイン中の利用者の `handle` と一致する場合だけ、`.diary-actions` に `<button type="button">共有する</button>` を表示する。「編集する」「削除する」と同じ並び。
- フォロー先の絵日記、みんなの日記(`FeedPage`)、相手のページ(`UserPage`)、記入・編集画面(`DiaryEditor`)には表示しない。
- 共有のための別のルート(URL)は作らない。

## 2. 共有機能の判定(FR-011、US3-3)

`web-share.ts` の `canShareFiles(): boolean`

- `typeof navigator.share === 'function'` かつ `typeof navigator.canShare === 'function'` かつ `navigator.canShare({ files: [1×1 の JPEG の File] }) === true` のとき `true`。
- 「共有する」を押した時点で判定する。`false` の場合、ダイアログに「この環境では共有できません」と表示し、形式の選択、画像の取得、内容の作成を行わない。ダウンロード、コピー、別のアプリを開くなどの代わりの手段を表示しない。

## 3. ダイアログの構成(FR-005、FR-010、FR-020、FR-021)

- `<dialog>` を `showModal()` で開く。`aria-labelledby` で見出し「絵日記を共有する」を指す。
- 形式の選択: ボタン「1枚の画像」「画像とテキスト」。それぞれ短い説明を `aria-describedby` で付ける。
  - 1枚の画像: 「絵、日付、天気、文章を1枚の画像にまとめます」
  - 画像とテキスト: 「絵と、日付・天気・文章のテキストを送ります」
- 作成中: `role="status"` で「共有用の内容を作っています」。
- プレビュー:
  - 画像: `<img src="blob:…" alt="共有する画像のプレビュー">`(`max-width: 100%`)
  - テキスト(画像とテキストのみ): `white-space: pre-wrap` の要素に、React のテキストとして入れる
  - 注意書き(常に表示): 「共有先へ渡した内容は、このサービスから取り消せません。送り先での扱いはあなたの判断になります。」
  - 含まない内容の説明: 「ID、ニックネーム、URL は含まれません。」
  - ボタン: 「共有する」(確定)、「やめる」。形式の選び直しもできる
- エラー: 既存の `ErrorMessage`(`role="alert"`)で表示する。
- Esc または「やめる」で閉じ、フォーカスを閲覧画面の「共有する」ボタンに戻す。
- ダイアログの幅は `min(100vw - 2rem, 40rem)`、高さが画面を超える場合はダイアログの中で縦にスクロールする。360px の幅で横スクロールしない。

## 4. 端末の共有機能へ渡す内容(FR-006〜FR-009、FR-011)

`web-share.ts` の `shareContent(content: ShareContent): Promise<'shared' | 'cancelled'>`

| 形式 | `navigator.share` の引数 |
|---|---|
| 1枚の画像 | `{ files: [file] }` |
| 画像とテキスト | `{ files: [file], text }` |

- `title` と `url` は、どちらの形式でも渡さない(FR-008)。
- `file` は `image/jpeg`、名前は `diary-YYYY-MM-DD.jpg`。
- 呼ぶ直前に `navigator.canShare(引数)` を確かめ、`false` なら `UnsupportedShareError`(「この環境では共有できません」)を投げる。
- 確定のボタンのクリックの処理の中で、`await` を挟まずに呼ぶ(transient activation)。
- 戻り値と例外:
  - 解決 → `'shared'`
  - `DOMException` の `AbortError` → `'cancelled'`(エラーにしない。FR-019)
  - それ以外 → `UserFacingError('共有できませんでした')` を投げる(FR-018)。元の例外の内容を表示やログに出さない

## 5. 「1枚の画像」の描画(FR-006、research.md §3)

`render.ts` の `renderPageImage(input: { date; weather; body; image: Blob }): Promise<File>`

- 上から、見出し(年を含む日付)、ページの枠の中に絵の枠(4:3、contain)、日付欄と天気欄、罫線の文章欄。
- ニックネーム、ID、プロフィール画像、URL、サービス名を描かない。
- 文章は `fillText` で1行ずつ描く。折り返しと改行は `share-content.ts` の `wrapText` の結果に従う。省略しない。
- 描画の前に `document.fonts.load` で Klee One を読み込む。失敗した場合は `UserFacingError('共有用の画像を作れませんでした')` を投げる。
- `canvas.toBlob(…, 'image/jpeg', 0.9)` の結果が `null` の場合も同じエラーにする。
- 書き出した JPEG から、`share-content.ts` の `stripJpegMetadata` で埋め込み情報のセグメントを取り除く(下記)。

`render.ts` の `toJpeg(image: Blob, name: string): Promise<File>`(画像とテキスト、research.md §4)

- 画像を `createImageBitmap` で解読し、同じ寸法の Canvas に描いて `image/jpeg`、品質 0.92 で書き出す。
- 書き出した JPEG から、`stripJpegMetadata` で埋め込み情報のセグメントを取り除く(下記)。解読や書き出しの失敗は `UserFacingError('共有用の画像を作れませんでした')` にする。

`share-content.ts` の `stripJpegMetadata(bytes: Uint8Array): Uint8Array`(FR-009、research.md §3)

- ブラウザは書き出し時にセグメントを書き込むことがある(WebKit は APP1 の Exif と APP13 の IPTC)。そのため、`renderPageImage` と `toJpeg` の両方で、書き出した後に必ず通す。
- 画像のデータ(SOS)より前のセグメントのうち、APP0(JFIF)と、識別子が `ICC_PROFILE` の APP2(色情報)だけを残す。それ以外の APPn(APP1〜APP15。MPF などの APP2 を含む)と COM を取り除く。SOS 以降はそのまま残す。
- 先頭が SOI でない、またはセグメントの長さが範囲外の場合は例外を投げる。`render.ts` はこれを `UserFacingError('共有用の画像を作れませんでした')` にし、共有しない(取り除けなかった画像は渡さない)。

## 6. 破棄(FR-014)

- `ShareDialog` は、内容を破棄するときに `URL.revokeObjectURL` を呼び、状態から取り除く(data-model.md の状態遷移)。
- アンマウント時(`useEffect` の後始末)にも同じ処理を行う。
- `localStorage`、`sessionStorage`、IndexedDB、Cache Storage、`draft-store` を使わない。
