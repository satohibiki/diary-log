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

---

## 2 回目の設計(2026-12-14)

§4 の「変更してよいファイル」に、research §11 のアプリのファイルを加える(FR-010・FR-012・FR-013 の範囲だけ)。

## §5 A: フォーカスした 1 行の入力欄の補正(FR-010)と、失敗時のメッセージ(FR-011)

### アプリの振る舞いの約束

| 条件 | 振る舞い |
|---|---|
| ログイン後の画面で、本文(`.app-main`)の中の 1 行の入力欄(文字を入力する `input`。`role="combobox"` のタグの入力欄を含む)にフォーカスが入り、ツールバーが表示されていて、要素の下端がツールバーの上端より下にある(0.5px を超える) | 要素に `scrollIntoView({ block: 'nearest', inline: 'nearest' })` を呼ぶ。ルートの `scroll-padding-bottom` によって、要素の下端がツールバーの上に来る |
| 上のどれかを満たさない(隠れていない・`textarea`・ボタンなど・本文の外・ツールバーが `visibility: hidden`) | 何もしない |
| 公開の画面(ログイン前) | ツールバーがないので何もしない(`Layout` の外) |

- 判定は副作用のない関数 `isHiddenByToolbar(field, toolbar)`(名前は例。矩形と表示の状態を受け取り、真偽を返す)にする。
- `Layout` は、マウント時に `focusin` を登録し、アンマウント時に解除する。
- CSS の `scroll-margin-bottom` だけで SC-006 が合格した場合は、上の JS の処理は作らない。CSS の規則だけを足す(対象は本文の 1 行の入力欄に限る)。

### 単体テストで確かめること(実装の前に書く)

1. 隠れている入力欄(下端 > ツールバーの上端 + 0.5)では、真になる(`scrollIntoView` が `{ block: 'nearest', inline: 'nearest' }` で 1 回呼ばれる)。
2. 隠れていない入力欄・ちょうど 0.5 以内では、偽になる(呼ばれない)。
3. `textarea`・ボタン・ラジオボタン、本文の外の入力欄では呼ばれない。
4. ツールバーが `visibility: hidden` のときは呼ばれない。
5. `Layout` のアンマウントの後は、フォーカスしても呼ばれない(登録の解除)。

### E2E のテスト(`e2e/toolbar.spec.ts` FR-015)の変更

| | 1 回目の後(047e8a7) | 2 回目の後 |
|---|---|---|
| 待ち | `expectFocusScrollSettled` | 同じ |
| 判定 | `expect(overlap).toBeLessThanOrEqual(0.5)` | `expect(overlap, message).toBeLessThanOrEqual(0.5)`。式・閾値は同じ |
| 失敗時のメッセージ | なし | 何回目の Tab、要素(タグ名・`role`・ラベル)、overlap、`scrollY`、ツールバーの上端と高さ、`getComputedStyle(document.documentElement).scrollPaddingBottom` |

- 測定値は、`overlap` を測るのと同じ `page.evaluate` で一度に読む(測る時点をずらさない)。
- ラベルは、`aria-label`・関連付けられた `label` の文字・テキストの先頭 20 文字のどれか(テスト用のデータだけ)。

## §6 E: ノートの URL の `date` の同期(FR-012)

### アプリの振る舞いの約束

| 出来事 | 振る舞い |
|---|---|
| めくって、表示中の日記の日付が URL の `date` と違う | `setSearchParams({ date }, { replace: true })` で書き、その `date` を「自分が書いた並び」の末尾に足す |
| URL の `date` が変わり、その `date` が並びの中にある(自分の書き込みの反映) | 開き直さない。並びから、その `date` までを取り除く。表示中の日付と URL が違えば、書き戻しの処理が表示中の日付を改めて書く |
| URL の `date` が変わり、その `date` が並びにない(「戻る」「進む」・リンク) | これまでどおり、その日付で開き直す。並びを空にする |
| 開いた直後(めくっていない) | URL を書き換えない(これまでどおり) |

- 並びはメモリの `ref` だけに置く。Web Storage・`history.state` に書かない。
- 判定は副作用のない関数 `consumeOwnWrite(pending, urlDate) → { own: boolean; rest: string[] }`(名前は例)にする。

### 単体テストで確かめること(実装の前に書く)

1. 並び `[d1]` に `d1` が反映されたら、`own: true`、`rest: []`。
2. 並び `[d1, d2]` に `d1` が反映されたら、`own: true`、`rest: [d2]`。
3. 並びにない `d3` が反映されたら、`own: false`(開き直す)。
4. 並びが空で `urlDate` が `null` のときは、`own: false`。
5. 部品のテスト: めくった後に「戻る」で別の日付へ移ると、その日付で開き直す(既存のテストを保つ)。めくりの反映の前にもう一度めくる順序を決定的に作れる場合は、最後にめくった先のページが表示され、`date=` の要求が出ないこと。

### E2E のテスト(`e2e/notebook.spec.ts` US2-1〜US2-6)の変更

- ノートを開いた後(最初の `shows`)から、`page.on('request')` で `/notebook?` を含み `date=` を含む要求を集め、テストの最後に 0 件であることを確かめる(SC-007)。
- ほかの判定(表示されるページ・ボタンの無効・端の文)は変えない。

## §7 H: セッションが切れた後の「自分の日記」(FR-013)

### 変えない振る舞い(025 の Edge Cases)

- Cookie がない状態で、ツールバーの「自分の日記」を押すと `/login` へ移る。日記の本文(`ぺーじ`)は表示されない。

### 直し方(原因ごと。research §10)

| 原因 | 変更 |
|---|---|
| (h1) テストの待ち不足 | `my-notebook.spec.ts` で、Cookie を消す前に、カレンダーの画面の読み込みの完了を待つ(画面に出る状態は要素で、件数 0 の確認のように画面に出ない状態は `page.goto` の前に登録した `page.waitForResponse` で)。判定は変えない |
| (h2) アプリの再描画 | 繰り返しを起こしている処理を、025 の範囲で直す。単体テストを先に書く。新しい振る舞いが要るなら要件定義へ差し戻す |
| (h3) その他 | 変更しない。記録する |
| 再現しない | (h1) の待ちだけを足す(根拠: Cookie を消した時点で読み込みが残っていると、401 による移動とクリックがぶつかる。コードから推定)。推定であることを記録する |
