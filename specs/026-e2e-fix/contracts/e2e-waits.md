# Contract: 各テストが待つ状態と判定

**Feature**: `026-e2e-fix` | **Date**: 2026-12-14

この文書は、修正の対象のテストが「何を待ち」「何を判定するか」を、修正前と修正後で示す。判定(期待値)は修正前と同等以上に保つ(FR-002・FR-004)。禁止する直し方は FR-005 のとおり(固定時間の待機、制限時間の延長、`retries`、省略・無効化、プロジェクトの除外)。

## §1 A: `e2e/toolbar.spec.ts` › does not overlap or scroll sideways with 200% text, and keeps the focused element visible (FR-015)

| | 修正前 | 修正後 |
|---|---|---|
| 操作 | Tab(webkit は Alt+Tab)を最大 30 回。textarea なら `a` を入力 | 同じ |
| 待ち | なし(キーを押した直後に測る) | フォーカスした要素が `main` の中なら、research §1 の「画面内」かつ「2フレーム静止」が成り立つまで `expect.poll(...).toBe(true)` で待つ。`message` に何回目の Tab と要素の説明を入れる |
| 判定 | `target - bar.top <= 0.5`(textarea は `top + lineHeight`、それ以外は `bottom`)。`checked > 3` | 同じ(式・閾値・対象を変えない) |
| 対象外 | `main` の外の要素(ヘッダー・ツールバー) | 同じ(待ちも行わない) |

- 待ちの関数は `toolbar.spec.ts` の中に1つだけ置く。
- research §2 のゲートで条件 2 を強めた場合は、「前回の観測とも同じ」を加える。

## §2 D: `e2e/diary-favorites.spec.ts` › keeps the display and shows an error when pressed offline (SC-001)

| | 修正前 | 修正後 |
|---|---|---|
| オフラインにする前の待ち | 本文 `おふらいんの いちぎょう` の表示 | 本文の表示に加えて、`getByRole('region', { name: '反応' }).getByRole('heading', { name: 'いいね' })` の表示 |
| 通知の判定 | `page.getByRole('alert')` が見える | `page.locator('.favorite-toggle').getByRole('alert')` が `インターネットに接続できません。接続を確認してから、もう一度お試しください` |
| 状態の判定 | `aria-pressed="false"`、星マーク 0 件 | 同じ |
| 後始末 | `setOffline(false)` | 同じ |

## §3 C・E・F・G

修正の前に再現して原因を確かめ(research §4)、待ち方の問題のときだけ、次の形で直す。アプリの不具合なら直さずに差し戻す。

| 項目 | テスト | 判定(変えない) | 推定の待ち不足を直す場合の待ち |
|---|---|---|---|
| C | `diary-share.spec.ts` › can be operated with the keyboard only… (FR-020) | プレビューの画像が見える、共有が1回、Esc でフォーカスが「共有する」へ戻る | Enter の後に「1枚の画像」が `aria-pressed="true"` になったことを確かめてからプレビューを待つ |
| E | `notebook.spec.ts` › flips with the buttons, arrow keys and touch swipes… (US2-1〜US2-6) | 端で「最初のページです」「最後のページです」が見え、ボタンが無効 | 見当たらない見込み。再現の結果で決める |
| F | `toolbar.spec.ts` › is not shown on the screens opened without signing in (US1-8) | ログイン後はツールバーが見え、ログアウト後の4画面では 0 件 | `/profile` の見出しの表示を先に確かめる(失敗の原因を分かる形にする) |
| G | `diary-tags-search.spec.ts` › stops showing the diary right after unfollowing / blocking / turning private | 取り消しの前は 2 件、後は 1 件で B の日記が出ない | Enter の後に「タグ「旅行」を外す」ボタンの表示を待ってから「検索」を押し、件数の前に `2 件見つかりました` の表示を待つ(取り消しの後の再検索も同じ形で、`1 件見つかりました`) |

## §4 変更してよいファイル

- `e2e/toolbar.spec.ts`、`e2e/diary-favorites.spec.ts`、`e2e/diary-share.spec.ts`、`e2e/notebook.spec.ts`、`e2e/diary-tags-search.spec.ts`
- `e2e/helpers/`(research §5 の条件を満たす場合だけ。既存の関数の振る舞いは変えない)
- `specs/026-e2e-fix/`(記録)

`apps/`・`packages/`・`playwright.config.ts`・`.github/`・`package.json` は変更しない(SC-004)。
