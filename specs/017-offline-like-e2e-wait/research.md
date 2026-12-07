# Research: オフライン「いいね」の E2E が時間切れしないよう待ち方を直す

**Feature**: [spec.md](./spec.md) | **Date**: 2026-12-07

Technical Context に NEEDS CLARIFICATION はない。設計上の判断を以下にまとめる。

## 1. 原因の切り分けの根拠(コードで確認したこと)

- `apps/web/src/features/diary/DiaryView.tsx` は、日記の読み込みに成功した後に `ReactionsPanel` を描画する。
- `ReactionsPanel` は `useEffect` で `GET /api/v1/users/:handle/diaries/:date/likes` と `.../comments` を `Promise.all` で読み込む。終わるまでは「読み込んでいます」だけを表示し、「いいね」のボタン(`LikeButton`)はない。どちらかが失敗すると `failed` になり、`ErrorMessage`(「反応を読み込めませんでした」、`role="alert"`)と「再読み込み」を表示する。自動の再読み込みはない。
- `LikeButton` は楽観的な更新をせず、`PUT .../like` の失敗では `aria-pressed` を変えずに、ボタンの直後の `ErrorMessage` に通知を出す。オフラインでは `fetch` が失敗し、`api-client.ts` が `ApiError(0, { title: NETWORK_ERROR_TITLE })` を投げるため、文言は「インターネットに接続できません。接続を確認してから、もう一度お試しください」になる。
- 該当のテストは、本文のテキストが見えた直後に `setOffline(true)` し、`getByRole('button', { name: 'いいね' }).click()` する。

→ 読み込みが終わる前にオフラインになると、ボタンは現れないまま `click()` が制限時間まで待つ。spec の判断と一致する。

## 2. FR-004: 修正前の再現と原因の確認の方法

**Decision**: 次の2つを、修正の前に行う。結果は `verification.md` に記録する(SC-003)。

1. **自然な失敗の観察(原因の確認)**: main(フィーチャーブランチの修正前の状態)で
   `npx playwright test e2e/diary-reactions.spec.ts -g "US1-6" --project=mobile-360 --repeat-each=10` を実行する。失敗したそれぞれについて、`test-results/` の `error-context.md`(失敗時の画面のアクセシビリティツリー)とトレースで次を確かめる。
   - 失敗した行が「いいね」のボタンの `click()` であり、エラーが時間切れであること
   - そのときの反応の欄が「反応を読み込めませんでした」と「再読み込み」であり、「いいね」のボタンがないこと
   - トレースの通信で、`GET .../likes` または `.../comments` が `setOffline(true)` の後に失敗していること
2. **決定的な再現(毎回の失敗の確認)**: コミットしない一時的なテスト(例: `e2e/tmp-017-repro.spec.ts`)で、修正前のテストの手順はそのままに、フォロワーのページに次の `page.route` を `goto` の前に加える。
   - `**/api/v1/users/*/diaries/*/likes` の GET を受け取ったら応答せずに保留し、テストが `setOffline(true)` を実行した後に `route.abort('internetdisconnected')` で失敗させる(テスト内の Promise で「オフラインにした」ことを伝える)。
   - これは「反応の欄の読み込みが終わる前にオフラインになり、その通信が失敗する」状況を、タイミングに頼らず毎回作る。`internetdisconnected` はオフライン時にブラウザが返す失敗と同じ種類である。
   - 4つのプロジェクトでそれぞれ `--repeat-each=5` を実行し、すべてが「いいね」のボタンの `click()` での時間切れで失敗し、画面が「反応を読み込めませんでした」であることを確かめる。

**差し戻しの条件**: 次のいずれかに当てはまれば、修正を進めず要件定義(Requirements Analyst)へ差し戻す。
- 自然な失敗に、`click()` 以外の行(通知の確認、`aria-pressed` の確認)での失敗がある
- 自然な失敗のときに「いいね」のボタンが表示されている、または反応の欄がエラーになっていない
- 決定的な再現で、「いいね」のボタンが表示される、または別の形で失敗する
- 修正後のテスト(反応の欄の読み込みの後にオフライン)が失敗する(T004 以降で判明した場合も同じ)

**Rationale**: (1) は実際に起きている失敗が判断どおりかを確かめ、(2) は修正前のテストが「その状況では毎回失敗する」こと(憲章 V の「不具合を再現して失敗するテスト」)を、偶然に頼らずに示す。

**Alternatives considered**:
- `page.route` で応答を固定時間だけ遅らせる: 固定時間の待機に頼り、環境によって再現しないことがあるため不採用。
- `comments` の通信を止める: どちらでも同じ状態(`failed`)になるが、「いいね」のボタンの元になる `likes` を止める方が意図が明確なため `likes` を選ぶ。
- 再現用のテストをコミットして残す: 修正前の手順(待たずにオフライン)を再現するだけのテストで、修正後のテストの回帰の防止にはならない。通信を止める `page.route` を常設すると他の確認と混同しやすい。記録だけを残す。

## 3. FR-001: オフラインにする前に待つ条件

**Decision**: `setOffline(true)` の前に、次の2つを確かめる。
```ts
const like = w.followerPage.getByRole('button', { name: 'いいね', exact: true });
await expect(like).toHaveAttribute('aria-pressed', 'false');
await expect(like).toBeEnabled();
```

**Rationale**:
- `LikeButton` は反応の欄の読み込みに成功した後にだけ描画されるため、ボタンが `aria-pressed="false"` で見えることは「読み込みが終わり、付いていない状態」であることを直接示す(spec 受け入れシナリオ US1-2)。
- `toBeEnabled` で、送信中(`disabled`)ではなく操作できることを確かめる(FR-001「操作できること」)。
- どちらも Playwright の自動の再試行付きのアサーションで、既定の制限時間の中で状態を待つ。固定時間の待機ではない(FR-003)。
- 反応の欄の読み込みが失敗した場合は、この段階で「ボタンが見つからない」として失敗し、オフラインの「いいね」の失敗と取り違えない(spec Edge Cases)。

**Alternatives considered**:
- `page.waitForResponse('**/likes')`: `goto` の前に登録が必要で、応答の到着は描画の完了を意味しない。画面の状態を待つ方が直接的なため不採用。
- `waitForLoadState('networkidle')`: Playwright が推奨しておらず、何を待つかが不明確なため不採用。
- 「まだ「いいね」はありません」の表示を待つ: 反応の欄の読み込みは示すが、ボタンが操作できることは示さない。ボタンの状態を待てば足りるため追加しない(既存の別のテストで確認済み)。
- 固定時間の待機・制限時間の延長・再試行: FR-003 で禁止。

## 4. FR-006: 押した「いいね」の失敗の通知だけを確かめる方法

**Decision**:
```ts
const likeArea = w.followerPage.locator('.like-button').filter({ has: like });
await expect(likeArea.getByRole('alert')).toHaveText('インターネットに接続できません。接続を確認してから、もう一度お試しください');
await expect(like).toHaveAttribute('aria-pressed', 'false');
```

**Rationale**:
- `LikeButton` は、ボタンと、その操作の失敗の通知(`ErrorMessage`)を同じ `<div className="like-button">` の中に描画する。押したボタンを含む `.like-button` の中の `role="alert"` に絞れば、押した「いいね」の通知だけが対象になる。
- オフラインの間は、ほかの通信(ヘッダーの未読の件数の確認など)も失敗しうる。画面全体の `getByRole('alert')` は、それらの通知や反応の欄の読み込みの失敗(「反応を読み込めませんでした」)でも合格し、さらに通知が2つ以上あると strict mode の違反で失敗する。範囲を絞ることでこの両方を防ぐ。
- 文言を完全一致で確かめ、通信の失敗による通知であることを示す。修正前の「通知が見える」よりも厳しい(FR-002「同等以上」)。
- E2E は既存のテストと同様に画面の文言を直接書く(e2e からアプリのモジュールを import している例はない)。文言が変わればテストが失敗して気づける。
- `.like-button` はクラス名に依存するが、既存の E2E にも `.comment-list` などクラス名で範囲を絞る例があり、アプリのコードを変えずに範囲を特定できる唯一の手段である(`LikeButton` の通知に専用の名前や ID はない。アプリの変更は FR-005 で禁止)。

**Alternatives considered**:
- `getByRole('region', { name: '反応' })` の中の `alert`: 反応の欄の読み込みの失敗の通知も含むため、FR-006 を満たさない。
- 画面全体で文言を指定して探す: ヘッダーなど別の箇所が同じ通信の失敗の文言を出した場合に合格してしまう。
- アプリに `aria-describedby` や `data-testid` を足す: FR-005・SC-004 に反する。

## 5. 補助関数の追加・変更

**Decision**: 追加・変更しない。

**Rationale**: 待つ条件は2行で、反応の欄の読み込み後にオフラインにするテストはこの1件だけ(spec Clarifications)。補助関数にしても使う場所が1つで、憲章 VI(YAGNI)に反する。

## 6. 依存関係

**Decision**: 追加しない。既存の `@playwright/test` の API(`expect(...).toHaveAttribute`・`toBeEnabled`・`toHaveText`、`locator().filter({ has })`、`page.route`・`route.abort`)だけを使う。脆弱性の状況は変わらない。

## 7. 他のオフラインの E2E

spec のとおりスコープ外。`diary-favorites`・`diary-styles`・`diary-share` のオフラインのテストは、操作する対象が本文と同時に描画されるか、オフラインにする前に表示を確かめている。この修正では変更しない。
