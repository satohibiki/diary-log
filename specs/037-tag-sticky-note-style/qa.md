# QA 記録: タグの付箋風の見た目と「+」ボタン(037)

実施者: Implementer(エージェント)。実施日: 2026-12-19。

## 自動のテスト(T015、SC-007)

- `npm run verify`(typecheck・lint・vitest・audit・secrets): 成功(pre-push フックで区切り 1〜3 のたびに実行。vitest 2133 件成功)。lint の警告 1 件は 037 より前の `DiaryForm.tsx`(`insertText` の依存)で、037 の変更ではない。
- `npx playwright test`(全件。chromium・firefox・webkit・mobile-360 の4つのプロジェクト): すべて成功。
  - 実行の途中で、ローカルのメール・開発サーバーの不調による一時的な失敗が出た(`auth.spec.ts` の OTP が届かない、など)。該当のファイルを単独で再実行すると成功した。コードの問題ではない。
  - Firefox の `toolbar.spec.ts` の axe の検査が1回だけ落ちた(ファイルに既知の注記がある Firefox の不安定さ)。単独・再実行で成功した。
- 既存のテストは変更なしで通る。`e2e/accessibility.spec.ts` の変更は E1 の1か所(Tab の順に「タグを追加」が入る)だけ。`e2e/diary-tags-search.spec.ts` は変更なし。

## 画面の確認(自動のスクリーンショットで目視)

- 記入画面(明): 6色の付箋が傾いて並び、入力欄の右に「+」がある(幅 420px)。
- 閲覧画面(暗): 暗い配色の付箋に、文字が読める比で表示される。
- 明暗・幅 360px・色の違い・同じタグが同じ色であること・「外す」が 32px 以上であることは、`e2e/tag-sticky-notes.spec.ts` と `apps/web/tests/sticky-note-look.test.ts` で確かめている。

## IME(T014 手順 8)

| ブラウザー | 結果 |
|---|---|
| Chromium(Playwright の CDP `Input.imeSetComposition` で本物の変換イベントを起こした) | 「りょこう」を変換中に「タグを追加」を押すと、付箋は1つだけ加わり、入力欄は空になる(自動のテスト `does not add the same tag twice ...`) |
| Chrome(実機の日本語 IME) | **未確認**(人間の確認が必要) |
| Safari(実機の日本語 IME) | **未確認**(人間の確認が必要) |
| Firefox(実機の日本語 IME) | **未確認**(人間の確認が必要) |

単体のテスト(`tag-input.test.tsx`)は、変換の確定後に「+」を押す場合を確かめている。

## スクリーンリーダー(T013)

**未実施**。エージェントの環境では VoiceOver・NVDA を操作できない。次を人間が確認する必要がある。

- 「タグを追加」がボタンとして読まれること(US3-2)。名前は DOM の文字(`icon-link__name`)で、単体のテストで `getByRole('button', { name: 'タグを追加' })` が成立することは確かめている。
- 「+」の結果のメッセージ(加わった・上限など)が読まれること(US3-4)。メッセージは既存の `role="status"` / `role="alert"` で、単体のテストで確かめている。

## quickstart.md の手順

手順 1〜10 のうち、自動のテストで確かめられるもの(1〜7、9 のうちボタンの名前・フォーカス、10)は上のとおり。手順 4(ダークモード)・8(IME)・9(スクリーンリーダー)の実機での確認は、上の「未確認」の項目が残っている。

---

## QA Engineer による受け入れ検証(2026-12-19、対象 commit `46c9e0e`)

環境: 専用の DB `diary_qa037`(開発用 PostgreSQL コンテナー内に別名で作成。他の Issue の DB とは共有しない)、Chromium・Firefox・WebKit・mobile-360。

### 自動のテスト

| 項目 | 結果 |
|---|---|
| `npm run verify` | 成功(vitest 134 ファイル・2135 件、audit 0 件、secretlint 成功。lint の警告 1 件は 037 より前の `DiaryForm.tsx`) |
| `npx playwright test e2e/tag-sticky-notes.spec.ts e2e/diary-tags-search.spec.ts e2e/accessibility.spec.ts`(4 プロジェクト) | 214 件成功・2 件スキップ(Chromium 以外で行わない IME のテスト)・失敗 0 件 |
| E1 の差分 | `e2e/accessibility.spec.ts` の1か所のみ(Tab の順に「タグを追加」を加える 2 行と、コメント)。ほかの確認は残っている。`diary-tags-search.spec.ts` は変更なし |
| 全件の `npm run test:e2e` | 実施しない。037 の対象外のファイルは Implementer の記録(全件成功)に任せ、他の Issue(PALH-13)の E2E と重なるため、関係するファイルに絞った |

### 受け入れ条件・成功基準

| 条件 | 結果 | 手順・根拠 |
|---|---|---|
| US1-1〜1-4(付箋の見た目・色・同じタグは同じ色) | 合格 | `tag-sticky-notes.spec.ts` 全プロジェクト成功 |
| US1-5・SC-003(暗い配色・コントラスト 4.5:1) | 合格 | 同 spec の暗い配色のテスト、axe の color-contrast(付箋の一覧)に違反なし |
| US1-6・SC-006・FR-007(360px・長いタグ・絵文字) | 合格 | mobile-360 で横スクロールなし・重なりなし |
| US2-1〜2-9・SC-004・SC-005(「+」の確定) | 合格 | 単体(`tag-input.test.tsx`)と E2E |
| US3-1〜3-3(キーボード・名前・フォーカス) | 合格 | E2E(Tab で「+」へ、Enter で確定、入力欄へフォーカスが戻る) |
| US3-2・3-4(スクリーンリーダー) | **未確認** | 人間の確認(下記 T013) |
| 空の「+」(FR-012) | 合格 | 実機の画面(Chromium)で入力欄を空にして 2 回押した。付箋は増えず、`role="alert"` は出ず、API への書き込み(POST 等)は 0 件。422 のエラーを残す場合の振る舞いは単体のテスト(`tag-input.test.tsx` の「空のとき」)で確認 |
| 上限超過(US2-5) | 合格 | 21 文字を入れて「+」。「タグは20文字までです(1文字超えています)。」が出て、21 文字が入力欄に残り、付箋は増えず、API への書き込みなし |
| FR-015(保存しない・保存失敗でも失わない) | 合格 | 「+」で API への書き込みなし。再読み込み後の復元は E2E(`tag-sticky-notes.spec.ts`)で確認 |
| FR-018・FR-019(外部への通信なし) | 合格 | 閲覧画面・記入画面を開いて「+」を押す間の全リクエストを記録。外部の配信元への通信は 0 件 |
| アクセシビリティ(axe) | 合格 | 記入画面・閲覧画面・検索画面の axe(明・暗、4 プロジェクト)に serious 以上の違反なし |
| SC-001・SC-002・SC-007 | 合格 | 上の E2E・単体。022 の E2E(`diary-tags-search.spec.ts`)は変更なしで成功 |
| 不正な入力 | 合格 | 20 文字超・使えない文字・11 個目は、メッセージと入力の残りを E2E・単体で確認 |

### 見つけたこと(差し戻さず記録する)

**強制カラー(Windows のハイコントラスト)で、付箋の境目が見えない**(必須ではない。レビューの判断のとおり記録のみ)。

- 再現: Chromium で `forcedColors: 'active'` を有効にして、閲覧画面と記入画面を開く。
- 実際: 付箋(`.sticky-note`)の計算済みの値は `border: 0 none`、`box-shadow: none`、背景は `Canvas`(白)。強制カラーでは背景色と影が取り除かれるため、付箋の枠が残らず、文字だけが並ぶ(付箋だと分からない)。文字は読める。
- 原因: `styles.css:1247` の `border: 1px solid transparent` は、付箋ではなく閲覧画面の「外す」ボタン(`.tag-chip button`)に付いている。`.sticky-note` の `border` は `0`(`styles.css:1262`)。Implementer の報告(付箋に `1px solid transparent`)と実際の変更が食い違っている。
- 影響: 強制カラーを使う利用者だけ。色だけで情報を伝えていないので(FR-006)、タグの内容や操作は失われない。
- 直し方の提案(今回は直さない): `.sticky-note` に `border: 1px solid transparent` を付ける(強制カラーでは枠が `CanvasText` などで表示される)。別の Issue で扱うのがよい。

### 人間の確認(未確認。エージェントの環境では実行できない)

- **T013**: VoiceOver(macOS/iOS)・NVDA(Windows)で、「タグを追加」がボタンとして読まれること、「+」の結果のメッセージ(加わった・上限など)が読まれること。
- **T014**: Chrome・Safari・Firefox の実機の日本語 IME で、「りょこう」を変換中に「+」を押しても、付箋が1つだけ加わること(quickstart 手順 8)。Chromium は CDP の変換イベントで自動のテストが通っている。

### 判定

自動の検証と、手で行える受け入れ条件はすべて合格。未確認は T013・T014(人間)のみ。
