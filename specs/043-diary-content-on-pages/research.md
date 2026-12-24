# Research: 「いいね」・コメント・みんなの日記のページに、その日記の内容も表示する

Technical Context に NEEDS CLARIFICATION はない。以下は、コードを読んで確かめたことと設計の判断。

## §1 新しい API の項目は要らない

- **Decision**: サーバー・API・`packages/shared` の型を変更しない。
- **Rationale**: 3つのページはすべて `useViewedDiary(handle, date)`(`apps/web/src/features/diary/DiarySubpage.tsx`)で `GET /users/:handle/diaries/:date` を呼び、`ListedDiary` を受け取っている。閲覧画面(`DiaryView`)も同じフックで同じ要求を出し、その値を `DiaryCard` に渡している。`ListedDiary` は `Diary` を含む型なので、`DiaryCard` に必要な項目(`date`・`style`・`body`・`imageUrl`・`weather`・`tags`・`favorite`・`author`)はすでにすべて受け取っている。`avatarVersion` も同じフックが返している(今は各ページで使っていない)。
- **Alternatives considered**: ページ用に本文の抜粋だけを返す項目を加える → 新しい規則と API が増え、spec の Q3(全文)にも合わない。却下。

## §2 「日記 + アイコンの列」を `DiaryWithIcons` にまとめる

- **Decision**: 新しい部品 `DiaryWithIcons`(`apps/web/src/features/diary/DiaryWithIcons.tsx`)を作り、`DiaryCard` とその下のアイコンの列(`.diary-view__icons` の中の `CardReactions`。本人の日記なら `OwnDiaryIcons`)を描く。閲覧画面・`DiarySubpage`・`DayFriendsPage`(日記がある日)の3か所から使う。
- **Rationale**:
  - FR-002 は「閲覧画面と同じ見た目・内容」を求める。3か所が同じ部品を使えば、見た目のずれが構造上起こらない(憲章 VII)。
  - 今のコードでも、`CardReactions` + `OwnDiaryIcons` + お気に入りの更新 + 削除後に `/calendar` へ移る処理は、3ファイルにほぼ同じ形で書かれている(同じ知識の重複)。日記を加えるとさらに3か所で同じ組み立てが増えるため、この変更の中で解消する。
  - 違いは「今のページ」の渡し先だけ(`likes`・`comments` は `CardReactions` の `current`、`friends` は `OwnDiaryIcons` の `current`)。`current?: DiaryPageKind` を1つ受けて振り分ける。
- **Alternatives considered**:
  - 各ページに `<DiaryCard>` を直接置く → 最小の差分だが、「日記 + 列」の組み立てが3か所に残り、閲覧画面と並び・包みの要素がずれやすい。却下。
  - `DiarySubpage` を `DayFriendsPage` でも使う → みんなの日記のページは 404 のときの表示・見出しの文言・権限の前提(本人だけ)が違い、変更理由が異なる(憲章 VII の「偶然似ているだけ」)。却下。

## §3 `DiaryCard` を別のファイルへ移す

- **Decision**: `DiaryCard` を `DiaryView.tsx` から `apps/web/src/features/diary/DiaryCard.tsx` へ中身を変えずに移し、import している `DiaryView.tsx`・`features/social/DiaryListItem.tsx`・`features/notebook/Notebook.tsx`・`tests/diary-view.test.tsx` の import 先を変える。
- **Rationale**: `DiaryView.tsx` は `DiarySubpage.tsx` から `useViewedDiary` を import している。`DiarySubpage.tsx`(または `DiaryWithIcons.tsx`)が `DiaryView.tsx` から `DiaryCard` を import すると循環 import になる。部品を1ファイル1部品に分ければ循環しない。
- **Alternatives considered**: `DiaryView.tsx` から再 export を残す → 参照先が2つになり分かりにくい。利用箇所は4つだけなので、すべて直す。

## §4 見た目(間隔・左右の端)

- **Decision**: `DiaryWithIcons` の列を、閲覧画面と同じ `<div className="diary-view__icons">` で包む。CSS は追加しない。
- **Rationale**: `.diary-view__icons .card-reactions`(`styles.css`)が、列を日記のページ(`.diary-page`)の左右の端にそろえ、上下に 0.5rem の間隔を取る。リングの変数も `.diary-view__icons` に定義済みで、狭い画面(30rem 以下)の調整も効く。閲覧画面と同じ包みを使えば、日記と列の間隔も同じになる(spec Assumptions「見た目の細部は plan に委ねる」)。
- **影響の確認**: 042 の e2e は閲覧画面の列を `.diary-view__icons .card-reactions` で探し、各ページでは `.card-reactions` の先頭を探す。`DiaryCard` は `.card-reactions` を含まないので、各ページの先頭の `.card-reactions` は今と同じくページの列のまま。みんなの日記の一覧(`FriendsDiaries`)の各カードは `.diary-view__icons` を使わない(`DiaryListItem`)ので、セレクターは重ならない。

## §5 状態の更新(FR-004)

- **Decision**: 新しい状態は持たない。`useViewedDiary` の `diary` を `DiaryWithIcons` に渡すだけにする。
- **Rationale**:
  - 「いいね」の切り替え: `likeChanged` が `diary` の `liked`・`likeCount` だけを書き換える。`diary` は null にならないので、日記の表示は残る。
  - コメントの投稿・削除: `reload` は `setDiary(null)` をせずに読み直す。日記の表示は残り、件数が更新される。
  - お気に入り: `setDiary({ ...diary, favorite })` で、`DiaryCard` の `FavoriteStar` も同じ値で描き直される(閲覧画面と同じ)。
- **Alternatives considered**: なし。

## §6 042 の既存テストへの影響(憲章 V の記録)

コードと `apps/web/tests/` ・`e2e/` を読んで確かめた結果:

| テスト | 影響 | 扱い | 理由 |
|---|---|---|---|
| `diary-subpage.test.tsx` 先頭のテスト(名前 "shows … the back link, the heading, the icons and the content …") | 並びに「日記」が加わる | **テスト名と確認を更新**(日記の位置の確認を追加)。既存の確認は消さない | 043 FR-003 で並びが「戻る・見出し・日記・列・中身」に変わるため(仕様変更) |
| `friends-page.test.tsx` 先頭のテスト(名前 "shows the back link, the heading, the 7 icons …") | 同上 | **テスト名と確認を更新** | 同上 |
| `diary-view.test.tsx` | `DiaryCard` の import 先が変わる | **import 文だけ変更** | §3 のファイルの移動(動作は変わらない) |
| その他の 042 の Vitest(`likes-page`・`comments-page`・`friends-page` の残り・`diary-subpage` の残り) | なし。`getByText` で探す文言(`中身 2`・`こんにちは`・`きゃろるの日記` など)は日記の本文(`にっき`・`じぶんの日記`)と重ならず、見出しは `h1` を level で探している(`DiaryCard` は `h2`)。`.card-reactions` の先頭も変わらない | 変更なし。追加の確認だけ加える | — |
| `e2e/diary-icon-pages.spec.ts` ほか 042 の e2e | なし。「見えないこと」を確かめる箇所(L396・L420 など)はすべて閲覧を許されない場合で、043 でも日記は出ない。各ページで本文を `getByText` するとき、同じ本文が2回出る箇所はない(みんなの日記のページの他人の日記は `region` 内で探している) | 変更なし | — |

期待値の削除・無効化・緩和はない。

## §7 依存・脆弱性

新しい依存はない。既存の依存の更新もしない。品質ゲート(`npm run verify`)の `npm audit` で確かめる。

## §8 文字拡大 200% の確認(SC-005・T014(e) との違いの記録。憲章 V)

SC-005・T014(e) は「幅 360px・文字拡大 200% で、各ページの `scrollWidth <= clientWidth`」と書いていたが、e2e では 200% について次の確認に変えた。

- 360px・100%: 各ページで横スクロールがない(`scrollWidth - clientWidth <= 0`)。書いたとおり。
- 360px・200%: 各ページのはみ出しが、同じ文字の大きさの閲覧画面(日記だけ)のはみ出しを超えない。

**理由**: 日記のページの天気欄は、032 より前から 200% で 360px を超える(`e2e/diary-actions.spec.ts` も同じ理由で、200% ではページ全体の横スクロールを確かめず、操作の列が画面に収まることだけを確かめている)。これは `DiaryCard` の既存の見た目で、043 の範囲外(日記の見た目は変えない。FR-002)。043 が新しく加えるはみ出しがないことは、閲覧画面との比較で確かめられる。

SC-005 の文言は変えない。200% の天気欄は別の改善として扱う。
