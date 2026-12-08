# Research: お気に入りの E2E が一覧の読み込み前に失敗しないよう待ち方を直す

**Feature**: [spec.md](./spec.md) | **Date**: 2026-12-08

Technical Context に NEEDS CLARIFICATION はない。設計上の判断を以下にまとめる。

## 1. 原因の切り分けの根拠(コードで確認したこと)

- `apps/web/src/features/favorites/FavoritesPage.tsx` は、見出し「お気に入り」(`h1`)を同期的に描画し、一覧は `DiaryList`(`path="/me/favorites"`)に任せる。
- `apps/web/src/features/social/DiaryList.tsx` は `useEffect` で `GET /api/v1/me/favorites` を読み込む。`items` の初期値は `null` で、読み込みが終わるまで一覧の場所には何も描画しない(項目も「まだありません」の文言もない)。
- 各項目は `DiaryCard`(`apps/web/src/features/diary/DiaryView.tsx`)で描画され、本文は `article.diary-page` の中の `p.ruled-text` に入る。
- 該当のテスト(`e2e/diary-favorites.spec.ts:242-244`)は、見出しの `toBeVisible()` の直後に `locator('article.diary-page .ruled-text').allTextContents()` を一度だけ呼び、`toEqual(['ほぞんの さん', 'ほぞんの いち'])` で比べている。`allTextContents()` は自動で待たず、その時点の要素だけを返す。

→ 読み込みの前に読み取ると `[]` になり失敗する。spec の判断と一致する。

## 2. FR-004: 修正前の再現と原因の確認の方法

**Decision**: 次の2つを修正の前に行い、結果を `verification.md` に記録する(SC-003)。

1. **自然な失敗の観察(参考)**: 修正前の状態で
   `npx playwright test e2e/diary-favorites.spec.ts -g "US5-1" --project=webkit --repeat-each=15` を実行する。失敗したそれぞれについて、エラーの出力・`test-results/**/error-context.md`・トレースで、(a) 失敗した行が並び順の確認(`toEqual`)であること、(b) 受け取った値が `[]` であること、を確かめる。失敗が 0 回でも、回数をそのまま記録して 2 に進む(2 で決定的に確かめる)。
2. **決定的な再現(ゲート)**: コミットしない一時的なテスト(`e2e/tmp-018-repro.spec.ts`)で、修正前の US5-1 のテストの手順はそのままに、インポート先のページ(`otherPage`)で、お気に入りの一覧の読み込みを保留する `page.route` を、共通メニューの「お気に入り」を押す**前**に登録する。
   - 対象: `**/api/v1/me/favorites` の GET(最初の読み込みはカーソルなし)。受け取ったら応答せずに保留する。
   - 修正前の手順(見出しの表示を確かめて `allTextContents()` で読む)を実行し、`toEqual` が `[]` を受け取って失敗することを確かめる。保留した通信は `finally` で `route.continue()` してから閉じる。
   - 同じ一時的なテストに、修正後の確認(§3 のアサーション)の版も置く。アサーションを開始した(Promise を作った)後で、その時点の項目が 0 件であることを `toHaveCount(0)` で確かめてから `route.continue()` で応答を通し、アサーションが合格することを確かめる(SC-003 の「修正後のテストが合格」)。
   - 4つのプロジェクトで `--repeat-each=5` を実行し、修正前の版は 20 回すべて `[]` で失敗、修正後の版は 20 回すべて合格することを確かめる。
   - 固定時間の遅延ではなく「保留して、決めた時点で通す」ので、タイミングに頼らず毎回同じ状況を作れる。

**差し戻しの条件**: 次のいずれかに当てはまれば、修正を進めず要件定義(Requirements Analyst)へ差し戻す。
- 自然な失敗に、並び順の確認以外の行(インポートの `取り込み: 3 件`、カレンダーの確認など)での失敗がある
- 自然な失敗で受け取った値が `[]` 以外(項目が足りない・順序が違う・余分な項目がある)
- 決定的な再現で、修正前の版が `[]` 以外で失敗する、または合格する
- 決定的な再現で、修正後の版が応答を通した後に失敗する(一覧の読み込みが終わっても項目が期待と違う)
- 修正後のテストの繰り返し(T004 以降)で、読み込み後の一覧が期待と違うことによる失敗が出る

**Rationale**: (1) は実際の失敗が判断どおりかを確かめ、(2) は修正前のテストが「読み込みの前に読む状況では毎回失敗する」ことと、修正後のテストがその状況でも待って合格することを、偶然に頼らず示す(憲章 V)。

**Alternatives considered**:
- 応答を固定時間だけ遅らせる(`setTimeout` 後に `route.continue()`): 遅延の長さに結果が左右され、「修正後のアサーションが待った」ことを確実には示せないため不採用。
- 再現用のテストをコミットして残す: 通信を止める `page.route` を常設すると、他の確認と混同しやすく、FR-003 の禁止事項(遅延による回避)と区別しにくい。記録だけを残す(017 と同じ方針)。

## 3. FR-001・FR-002・FR-006: 待ち方と判定の方法

**Decision**: 該当の1行を、自動で再判定するアサーションに置き換える。
```ts
await expect(otherPage.locator('article.diary-page .ruled-text')).toHaveText(['ほぞんの さん', 'ほぞんの いち']);
```

**Rationale**:
- `toHaveText` に配列を渡すと、Playwright は (1) 要素の件数が配列の長さと等しい、(2) 各要素の文字列が配列の値と順に一致する、の両方が成り立つまで、既定の制限時間の中で再判定し続ける。一覧の一部(1件だけ)が見えた時点では件数が合わず合格しないため、FR-006 を満たす。
- 文字列の期待値は(`toContainText` と違い)部分一致ではなく、空白を正規化した全体の一致である。件数・順序・内容の確認は修正前の `toEqual` と同等であり、余分な項目(「ほぞんの に」)があれば件数が合わず失敗する(FR-002、Edge Cases)。
- 読み込みが失敗したり項目が揃わなかったりした場合は、制限時間の後に、受け取った配列(例: `[]`)を示して失敗する。合格はしない(Edge Cases、憲章 VIII)。
- 待つ対象は「期待する一覧が表示された状態」そのもので、固定時間の待機・制限時間の延長は使わない(FR-003)。
- 既存の E2E にも配列の `toHaveText` の例がある(`e2e/diary-styles.spec.ts:60`、`:257`)。書き方を揃えられる。

**Alternatives considered**:
- 各項目の `toBeVisible()` を待ってから `allTextContents()` で読む(US2 のテストの書き方): 2件とも見えた後に余分な項目が遅れて現れる可能性は低いが、判定が「待つ」と「一度だけ読む」に分かれ、行数も増える。1行のアサーションで件数と順序の両方を待てる `toHaveText` の方が単純(憲章 VI)。
- `expect.poll(() => locator.allTextContents()).toEqual([...])`: 同等に再判定するが、ロケーターのアサーションで足りるため不採用。
- `page.waitForResponse('**/me/favorites')`: 応答の到着は描画の完了を意味しない。画面の状態を待つ方が直接的なため不採用。
- `waitForLoadState('networkidle')`: Playwright が推奨しておらず、何を待つかが不明確なため不採用。
- 固定時間の待機・制限時間の延長・再試行: FR-003 で禁止。

## 4. 補助関数の追加・変更

**Decision**: 追加・変更しない。

**Rationale**: 修正は1行の置き換えで済み、同じ症状の箇所は他にない(spec Clarifications)。補助関数にしても使う場所が1つで、憲章 VI(YAGNI)に反する。

## 5. US2 のテスト(同じファイル)

**Decision**: 変えない(spec のスコープ外)。US2 のテストは読み取りの前に各項目の `toBeVisible()` を待っている。書き方を揃えるための変更も、この Issue の範囲を超えるため行わない。

## 6. 依存関係

**Decision**: 追加しない。既存の `@playwright/test`(^1.65.0)の API(`expect(locator).toHaveText(配列)`・`toHaveCount`、`page.route`・`route.continue`)だけを使う。脆弱性の状況は変わらない。
