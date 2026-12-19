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
