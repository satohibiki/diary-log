# Quickstart: 「下書き」ラベルの場所(058)の確かめ方

## 前提

- `npm ci` 済み。開発環境は `npm run dev`(既存の手順)。
- 場所と見た目の契約は [contracts/ui.md](./contracts/ui.md)。

## 1. 自動テスト

```sh
npx vitest run apps/web/tests/draft-label.test.tsx apps/web/tests/diary-editor.test.tsx
npx playwright test e2e/draft-label-position.spec.ts e2e/diary-drafts.spec.ts
npm run verify        # 品質ゲート(型検査・lint・全テスト・audit・secrets)
npm run test:e2e      # E2E の回帰(diary-page・diary-author-icon・my-notebook-today・accessibility を含む)
```

期待: すべて成功。

## 2. 手で確かめる(Issue の再現)

ブラウザーの開発者ツールで幅を 360px にする。

1. ログインして「書く」→ 絵日記のまま、絵を選ばずに天気「くもり」と文章を入れて「下書き保存」。
2. 「書く」から同じ日付を開き直す → 「下書き」ラベルが「2027年」の行の**右端**にあり、日付欄の中にない。
3. 天気欄: 見出し「天気」が絵の欄(「ファイル未選択」)に重ならず、選択肢がすべて天気欄の中にあり、文章欄に重ならない。横スクロールがない。
4. 閲覧画面(下書き)→ ラベルは日付・星・書いた人の行の右端。天気の文字が天気欄の中にある。
5. 絵を選んで「保存する」で公開 → 閲覧画面・編集画面にラベルがない。日付欄・天気欄の幅と並びが 2・4 と同じ。
6. 幅 768px・1280px でも 2〜5 を確かめる。
7. 強制カラーモード(開発者ツールの「forced-colors: active」の再現)で、ラベルの枠線が見える。
8. スクリーンリーダー(VoiceOver など)で、記入画面は「2027年」の後に、閲覧画面は書いた人の後に「下書き」と読まれる。

## 3. 変わらないこと

- 下書きのない新規の記入画面・公開済みの絵日記は、年の行・見出しの行・ページの枠の中の表示が変更前と同じ(SC-004)。
