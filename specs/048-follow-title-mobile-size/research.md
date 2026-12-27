# Research: フォローの画面の一覧の見出しをスマートフォンで小さくする

**Feature**: `048-follow-title-mobile-size` | **Date**: 2026-12-27

spec.md に [NEEDS CLARIFICATION] はない。以下は設計の判断と、その根拠となる既存コードの確認。

## §1 規則を置く場所

- **Decision**: `apps/web/src/styles.css` の 046 の規則 `@media (max-width: 30rem) { h1 { font-size: 1.25rem; } }` の同じブロックの中に、`.connections h2 { font-size: 1.125rem; }` を足す。ブロックの上のコメントに「048: フォローの画面の一覧の見出し(FR-001〜FR-003)」を追記する。
- **Rationale**: 境目(`30rem` = 480px)を 046 と同じ1か所で持てる(FR-001、憲章 VII)。046 のコメントにある「h2 は変えない(046 FR-007)」は、048 でフォローの画面だけ変わるので、そのことをコメントに書き足す(spec.md「既存の仕様との関係」)。
- **Alternatives considered**:
  - 新しい `@media (max-width: 30rem)` ブロックを `.connections` の近くに書く → 同じ境目の値が2か所になる。`styles.css` にはフォローの画面の規則がまだないので「近く」もない。却下。
  - CSS 変数で境目を共有する → メディアクエリの条件に CSS 変数は使えない。却下。

## §2 セレクター

- **Decision**: `.connections h2`。
- **Rationale**:
  - `ConnectionsPage` の根は `<div className="connections">`(`apps/web/src/features/social/ConnectionsPage.tsx:84`)で、このクラスはほかの部品・`styles.css` で使われていない(`grep` で確認)。
  - `.connections` の中の h2 は `UserList` の `<h2 id={id}>{title}</h2>`(同 `:19`)だけで、5つの一覧はすべて `UserList` で描く。よって1つの規則で5つすべてに当たり、ほかの画面の h2(`ProfilePage`・`SecuritySettings`・`TodayPage`・`PrivacyPage`・`DiaryCard`)には当たらない(FR-003・FR-005、スコープ外)。
  - 詳細度は (0,1,1)。現在 `.connections h2` に大きさを決める規則はなく、既定の大きさ(UA の `h2 { font-size: 1.5em }`)を上書きするだけ。
- **Alternatives considered**:
  - `UserList` の h2 に `className="user-list__title"` などを足す → 部品の変更が要り、テストも増える。今の構造で対象を一意に選べるため不要(憲章 VI)。将来 `.connections` に別の h2 を足す場合は、そのときに見直す(contracts/ui.md C2 を単体テストで固定し、気づけるようにする)。
  - `.connections section > h2` → 今の DOM では `.connections h2` と同じ対象で、長いだけ。却下。

## §3 大きさの値

- **Decision**: `1.125rem`(標準の文字の大きさで 18px 相当)。
- **Rationale**: spec.md FR-002 の決定どおり。h1(046、`1.25rem` = 20px)> h2(18px)> 本文(`1rem` = 16px)の順になる。`styles.css` にはすでに `1.125rem` の見出しがある(`.diary-page__heading h2`、042)。`rem` なのでブラウザーの文字の大きさの設定に従い、文字 200% でも本文より大きいまま(FR-004)。
- **Alternatives considered**: `1.125rem` を CSS 変数にして 042 と共有する → 2か所は別の要素・別の理由(042 は全幅で 1.125rem、048 はスマートフォンの幅だけ)で、片方を変えても他方を変える理由にならない。046 の `1.25rem` とカレンダーの判断(046 research.md §2)と同じ扱いにする。

## §4 確かめ方(046 と同じ)

- **Decision**: 新規 E2E `e2e/follow-title-mobile-size.spec.ts` で、計算後の `font-size`(`getComputedStyle`)を確かめる。幅は 360px / 480px(境目の内側)/ 481px(境目の外側)/ 1280px。文字 200% は 046 の E2E と同じく `document.documentElement.style.fontSize = '200%'` で作る。シード・ログインは 046 の `e2e/simplify-titles.spec.ts` と同じ helpers(`seedUser`・`seedFollow`・`signInAs`、`uniqueHandle`)を使う。
- **期待値**:
  - 360px・480px: 5つの h2 がすべて `18px`、h1 が `20px`
  - 481px・1280px: 5つの h2 がすべて `24px`(変更前と同じ。UA の既定 1.5em)、h1 が `32px`
  - 360px と 1280px で、一覧の中の名前のリンク・`small`(ID)・ボタン・空のときの文言(`.hint`)の大きさが同じ(FR-005)
  - 360px で、プロフィール(`/profile` の「データ」)・セキュリティ設定(`/settings/security`)・プライバシーの説明(`/privacy`)の h2 が 1280px と同じ(US1-6)
  - 360px・文字 200% で h2 が本文より大きく、`document.documentElement.scrollWidth <= clientWidth`(SC-003)
- **Rationale**: Requirements Analyst・Spec Lead の指定、spec.md Assumptions。jsdom は CSS のメディアクエリと計算後の大きさを扱えないため、大きさは E2E で確かめる。単体テストは CSS が前提とする DOM の構造だけを確かめる。
- **補足(文字 200% の横スクロール)**: 046 では、プロフィールと日付のみんなの日記で 046 より前から画面全体の横スクロールが出ていたため、見出しの右端で確かめた。フォローの画面で同じことが起きた場合(048 の CSS を外しても失敗する場合)は、実装を止めて、この節に原因を追記し、Issue で相談する。その場合でも、h2 の右端が 360px に収まることは確かめる。

## §5 依存

- **Decision**: 追加しない。
- **Rationale**: CSS の規則1つで済む。脆弱性の確認の対象も増えない。

## §6 既存テストへの影響

| テスト | 影響 | 扱い |
|---|---|---|
| `e2e/simplify-titles.spec.ts` US2「does not change the text size of the body and the buttons」(h2 の大きさが 360px と 1280px で同じ) | なし。対象はコメントのページ(`.diary-page h2`)で、`.connections` ではない | 変えずに通す |
| `e2e/simplify-titles.spec.ts` US2 の h1 の大きさのテスト(`/connections` を含む) | なし。h1 の規則は変えない | 変えずに通す |
| `e2e/social.spec.ts`・`e2e/accessibility.spec.ts`(`/connections`) | なし。文言・構造・役割を変えない | 変えずに通す |
| `apps/web/tests/social.test.tsx` `describe('ConnectionsPage')` | なし(jsdom は CSS を当てない) | テストを追加するだけ。既存のテストは変えない |

上の一覧にない既存テストが失敗した場合は、実装を止めて、この表に追記してから進める。
