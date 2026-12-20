# Research: 自分のノートの日記のページに4つの操作のアイコンを置き、「コメントを見る」をアイコンと件数だけにする

**Feature**: 039-notebook-page-actions | **Date**: 2026-12-20

spec.md で plan に委ねられた点(4つのアイコンの出し分け、削除後の表示、ページ送り中の操作の対象、表示専用の星の同期、公開中の注記の位置)と、既存のコードに合わせた作り方を決める。調べた既存のコード:

- `apps/web/src/features/reactions/CommentLink.tsx` / `CardReactions.tsx`: 日記カードの下の1行(020)。全一覧(自分・他人のノート、お気に入り・検索・新しい反応の一覧、カレンダーのみんなの日記)が `DiaryListItem` → `CardReactions` で共通に使う
- `apps/web/src/features/diary/DiaryActions.tsx`: 032 の操作の列(お気に入りのボタン + `children`、公開中の注記、失敗の表示)
- `apps/web/src/features/diary/DiaryView.tsx`: 閲覧画面。編集・削除・共有のアイコンと `ShareDialog` を `DiaryActions` の `children` として自分で描く
- `apps/web/src/components/use-dismissible-names.ts`: 名前の吹き出しを Esc で消す(イベントの委譲)
- `apps/web/src/features/notebook/Notebook.tsx` / `notebook-state.ts` / `input.ts`: ノート(023〜031)。1度に1ページだけを描き(`notebook__page` を `sheetKey(sheet)` で key 付け)、めくりの動きの紙(`SheetCopy`)は `aria-hidden` かつ `inert` で `DiaryCard` だけを描く

## §1 置き場所: `CardReactions` に「操作」の差し込み口を足す

- **Decision**: `CardReactions` に省略できる `actions?: ReactNode` を足し、`CommentLink` の直後(同じ `.card-reactions` の行の中)に描く。`DiaryListItem` は `actions` をそのまま渡すだけ。`Notebook` が、自分のノート(`own`)の日記のページのときだけ `actions` に `OwnDiaryActions`(§2)を渡す。ほかの一覧は `actions` を渡さないので、4つのアイコンは出ない(FR-016、FR-019)。
- **Rationale**: FR-001・FR-002 は「コメントのリンクの右隣」「いいね → コメント → 4つ」の DOM・見た目・フォーカスの順を求める。同じ行の要素にすれば、3つの順が自然にそろう(020 FR-008a と同じ考え方)。表示の条件(本人のノートか)は `Notebook` の1か所(`own`)に置く。`own` は `UserPage` が `user.handle === me.handle` で決めている(029)。
- **Alternatives considered**:
  - `Notebook` で `DiaryListItem` の下に別の行として描く → 「コメントを見る」の横にならず、要望に合わない。
  - `CardReactions` に `own: boolean` を渡し、中で操作を組み立てる → `CardReactions`(020 の反応の部品)が日記の削除・共有・お気に入りの知識を持つことになり、責務が混ざる(憲章 VII の「変更理由が異なるものを共通化しない」)。

## §2 4つの操作の部品: `OwnDiaryActions` を切り出し、閲覧画面とノートで共有する

- **Decision**: `DiaryView` の中にある「お気に入り(`DiaryActions`)+ 編集のリンク + 削除のボタン(確認・`DELETE`・失敗の表示)+ 共有のボタン + `ShareDialog`(閉じたら共有のボタンにフォーカスを戻す)」を、新しい部品 `apps/web/src/features/diary/OwnDiaryActions.tsx` に移す。違いは props で受ける:
  - `onDeleted: () => void | Promise<void>`: 削除の成功の後にすること。閲覧画面は今のまま `navigate('/calendar', { replace: true })`、ノートは §6 の「ページを取り除く」
  - `onFavoriteChange: (favorite: boolean) => void`: お気に入りの成功の応答の後
  - `target?: string`: 読み上げ用の「どの日記の操作か」(§3)。閲覧画面では渡さない(032 の名前を変えない。FR-019)
  - `diary: Diary`、`visibility: Visibility`
- **Rationale**: 削除前の確認の文言、`DELETE /me/diaries/:date`、送信中の無効化、共有のダイアログとフォーカスの戻し、は同じ知識である(001・006・032)。ノート用に写すと、確認の文言や失敗の扱いが2か所に分かれる(憲章 VII)。FR-011〜FR-014 の「閲覧画面と同じ」を、同じ部品を使うことで保証する。
- **確認の文言**: 今の `「${formatJapaneseDate(date)}の絵日記を削除しますか? 削除すると元に戻せません。」` を変えずに移す(1行日記でも同じ文言。FR-012「閲覧画面と同じ確認」)。
- **閲覧画面の見た目と振る舞い**: 描く要素と順(操作の列 → 共有のダイアログ → 削除の失敗)は今と同じ。`apps/web/tests/diary-view.test.tsx`(032 の回帰テストを含む)を**変えずに**通すことで確かめる。
- **Alternatives considered**: `DiaryView` を残してノート用に別の部品を作る → 上のとおり知識が重複する。`DiaryActions` に編集・削除・共有まで入れる → 032 で `DiaryActions` は「お気に入り + children」と決めており、`children` の差し込みで足りる。`DiaryActions` 自体の変更は §3 の `target` だけにする。

## §3 読み上げ用の名前に「どの日記か」を加える(FR-008)

- **Decision**: `DiaryActions` と `OwnDiaryActions` の各アイコンの中に、今の `<span class="icon-link__name">お気に入り</span>` に続けて、`target` があるときだけ `<span class="visually-hidden">({target})</span>` を置く。名前は「お気に入り(ありすさんの2026年12月20日(日)の日記)」のようになる。`target` の文字は 020 の `CardReactions` の `diaryTarget()`(「〇〇さんの〇月〇日の日記」)を export して使う(1か所で定義。憲章 VII)。
- **Rationale**:
  - 032 は名前を DOM の文字で持ち、`aria-label`・`title` に頼らないと決めている(032 plan T6)。同じ方式で足す。
  - 吹き出し(`.icon-link__name`)には「お気に入り」などの名前だけが出る(032 FR-009 の見た目のまま)。対象の日記は、見た目では同じページの中にあることで分かる。
  - 閲覧画面は `target` を渡さないので、名前は「お気に入り」「編集する」「削除する」「共有する」のまま。`exact: true` で探す既存の E2E(`diary-favorites.spec.ts` など)はそのまま通る。
  - お気に入りの名前は状態で変えない(010)。押下状態は `aria-pressed`。
- **Alternatives considered**: `aria-describedby` で日記の見出しに結び付ける → お気に入りのボタンはすでに公開中の注記を `aria-describedby` に持ち、説明が混ざる。また一覧の他の操作(020 の「いいね」「コメントを見る」)は名前に対象を含めており、それにそろえる。

## §4 「コメントを見る」をアイコンと件数だけにする(FR-022〜FR-026)

- **Decision**:
  - `CommentLink` の中身を `<CommentIcon /> <span>{count}</span><span class="icon-link__name">コメントを見る</span>` にし、`<Link>` に `className="icon-link comment-link"` を付ける。`aria-label`「コメントを見る N件(〇〇さんの〇月〇日の日記)」は変えない(FR-023)。`aria-label` が名前になるため、吹き出しの文字は名前の計算に入らない。見える文字は件数だけで、件数は名前に含まれる(WCAG 2.5.3)。
  - 吹き出しと Esc は 032 と同じ仕組み: `.icon-link` の CSS と `useDismissibleNames()`。フックは `CardReactions` の行(`.card-reactions`)に付ける(イベントの委譲で、行の中のすべての `.icon-link` に効く)。自分のノートでは行の中に `DiaryActions` の行もあり、そちらも同じフックを付けているため、Esc の処理が2回動くが、同じ属性を付けるだけで結果は同じ(副作用なし)。
  - CSS: `.comment-link` は `.icon-link` の固定幅(44px)を外し、`width: auto; min-width: 44px; gap: 0.25rem; padding-inline: 0.25rem;`(縦は `.icon-link` の 44px のまま。FR-025)。色はリンクとして今の `var(--accent)` を保つ。名前の吹き出しは**左端にそろえる**(`inset-inline-start: 0`)。行の左寄りに置かれ、右端にそろえると狭い幅・文字拡大で画面の左へはみ出すため(032 research §4 と同じ判断)。
  - 対象は全一覧(人間の回答「全一覧に適用」、FR-022)。`CommentLink` は全一覧で共通の部品なので、この1か所の変更で全一覧に効く。
- **プライバシーの説明のページ**(`PrivacyPage.tsx` の「一覧の『コメントを見る』から開く閲覧画面で読み書きします」): **変えない**。名前の吹き出しと読み上げに「コメントを見る」が残り、説明として正しいため(spec Q16。憲章 VI)。`privacy.test.tsx` もそのまま通す。
- **Alternatives considered**: `title` 属性で名前を出す → タッチ・キーボードで出ず、Esc で消せない(WCAG 1.4.13)。032 の方式にそろえる。

## §5 行の並びと折り返し(FR-002、FR-004、FR-005、SC-008)

- **Decision**:
  - 自分のノートの行は `.card-reactions` の中に「いいね」の件数 → `CommentLink` → `OwnDiaryActions` の順に置く。`OwnDiaryActions` が返す `.diary-actions` は、`.card-reactions` の中では `display: contents` にして、その子(アイコンの行 `.diary-actions__row`、注記 `.diary-actions__note`、失敗 `.error`)を `.card-reactions` の flex の要素にする。
  - `.diary-actions__row` は今のまま `flex-wrap: nowrap`(4つのまとまりの途中で折り返さない)。`.card-reactions` は今のまま `flex-wrap: wrap` なので、収まらないときはまとまりごと次の行の左端へ移る(FR-004)。
  - 注記と失敗の表示は `flex-basis: 100%` にして、アイコンの行の下に1行で出す(§7)。
  - 360px 幅で1行に収める(SC-008)ため、`.card-reactions` の中では `.diary-actions__row` の間隔を `0.25rem` にする(各アイコンは 44px の箱で重ならない。FR-005)。目安の幅: 「いいね」の件数 約 3rem + 間隔 1rem + コメントのリンク 約 3rem + 間隔 1rem + アイコン 44px×4 + 間隔 0.25rem×3 ≒ 324px。収まるかは E2E で `boundingBox` の `y` を比べて確かめる(quickstart.md)。収まらない場合は `.card-reactions` の列の間隔を `0.5rem` に詰めることを実装のときに選べる(見た目の調整。TDD 対象外)。
- **Rationale**: 部品の構造(`DiaryActions` の DOM)を閲覧画面と同じに保ったまま、置き場所の違いを CSS だけで吸収できる。`display: contents` は役割を持たない `div` にだけ使う(読み上げの意味を失わない)。
- **Alternatives considered**: `DiaryActions` に「横並び用」の別の DOM を持たせる → 同じ部品に2つの構造ができ、032 のテストの前提が崩れる。

## §6 ノートでの削除の後の表示(FR-012、SC-006)

- **Decision**: `notebook-state.ts` に副作用のない関数 `diaryRemoved(s, date)` を足す。規則:
  1. `items` に `date` がなければ何もしない。
  2. `date` の日記を `items` から取り除き、めくりの動き(`turn`)を消す(取り除いた日記を紙として描かない)。
  3. 位置(`index`):
     - 取り除いた位置が表示中より前(古い側)なら、`index - 1`(表示中の日記を保つ)。後ろなら変えない。
     - 表示中の日記を取り除いたとき:
       - 次の日記(新しい側)が読み込み済み → 同じ `index`(そこに次の日記が来る)
       - 新しい側がまだ読み込まれていない(`newer` が `end` でない) → 同じ `index`(新しい側の仮のページになり、既存の先読みが次の日記を読む)
       - 新しい側が `end`(次の日記がない)で、前の日記がある → `index - 1`(前の日記)
       - 前の日記もまだ読み込まれていない(`older` が `end` でない) → `-1`(古い側の仮のページになり、先読みが前の日記を読む)
       - 日記が1件もなくなった → 029 の「0件の自分のノート」と同じ: 今日のページがあればそれ(`index = 0`)、なければ `-1`
  4. `latestDate` が取り除いた日付なら、残りの最後の日記の日付(なければ `null`)にする(表紙の「最新」の表示を古くしない)。
- 呼び出し側(`Notebook`): `OwnDiaryActions` の `onDeleted` で `update((s) => diaryRemoved(s, date))` を行い、`interactedRef.current = true` として、既存の効果で URL の `?date=` を新しい位置に `replace` で書き換える(削除した日付を URL・履歴に残さない)。フォーカスはノートの領域(`section.notebook`。`tabIndex={-1}` を足す)へ移す。削除したボタンは消えるため、フォーカスを `body` に落とさず、ノートの中に留める。新しいページは既存の `aria-live` の文(「〇月〇日のページ」)で読み上げられる。←/→ のキーは、ノートの領域にフォーカスがあるときも今のまま効く(`flipForKey` の `target === region`)。
- 失敗(別の端末で削除済みの 404 を含む): ページを取り除かず、`OwnDiaryActions` の失敗の表示を出す(FR-012、憲章 VIII、spec Edge Cases)。
- **Rationale**: spec Q10 の「次の日記のページ、なければ前、どちらもなければ日記がないときの表示」を、読み込み済みでない場合も含めて状態の関数だけで決める。既存の先読み(`wantsPrefetch`)・仮のページの仕組みを再利用する(憲章 VI)。単体テストで規則を確かめられる(023 の方針)。
- **Alternatives considered**: 削除の後にノートを開き直す(`openState` を取り直す) → 要求が増え、めくりの位置がずれ、読み込み中の表示がはさまる。閲覧画面と同じくカレンダーへ移る → spec Q10 で否定された。

## §7 公開中の注記の位置(FR-010、spec Q9)

- **Decision**: 自分のノートでは、注記をその日記のページの反応の行の**すぐ下**(アイコンの行の次の行。`flex-basis: 100%`)に置く。結び付けは 032 と同じ `aria-describedby`(お気に入りのボタン → 注記の `id`。`useId()` でページごとに一意)。文言・表示の条件(`visibility === 'public'`)は変えない。
- **Rationale**: 注記はお気に入りのボタンのある場所で示す(032 FR-012)。ページごとに1か所にまとまり、他のページの操作と混ざらない。ノートは1度に1ページだけを描くので、注記が重複して並ぶことはない。
- `visibility` は `UserPage` が `useMe()` から `Notebook` の新しい prop `visibility` として渡す(`Notebook` は今 `useMe()` を使っておらず、テストでも `UserPage` 経由で描かれている)。

## §8 表示専用の星の同期(FR-010、US4-1・US4-2)

- **Decision**: `notebook-state.ts` に `favoriteChanged(s, date, favorite)` を足す(`likeChanged` と同じ形。該当する日付の日記の `favorite` だけを書き換える)。`Notebook` は `OwnDiaryActions` の `onFavoriteChange` で `update((s) => favoriteChanged(s, date, favorite))` を呼ぶ。お気に入りのアイコン(`aria-pressed`・星の形)と、ページの表示専用の星(`DiaryCard` → `FavoriteStar`)は、どちらも同じ `items` の `favorite` から描かれるので、1回の状態の変更でそろう。
- 成功の応答を受けてから変える(楽観的な更新はしない。010 FR-015)。失敗では状態を変えない。
- めくりの動きの紙(`SheetCopy`)は動き始めの時点の写しなので、動きの間(最長で `LEAF_TIMEOUT_MS`)だけ古い星が見えることがある。動きは装飾で `aria-hidden` のため、許容する。
- **Alternatives considered**: `OwnDiaryActions` の中に状態を持つ → ページの星と食い違い、めくって戻ったときに古い状態に戻る。

## §9 ページ送り中・送信中の操作の対象(FR-015、spec Edge Cases)

- **Decision**: 対象の日記は**props で受け取った日付で固定**し、位置(`index`)から求めない。
  - `Notebook` は表示中の日記(`sheet`)ごとに `OwnDiaryActions` を描き、`onFavoriteChange`・`onDeleted` を `sheet.date` に結び付けたコールバック(`favoriteFor(date)`・`removedFor(date)`。`likeFor` と同じ形)で渡す。状態の関数は日付で日記を探すので、送信中にページをめくっても、結果は送信した日記にだけ反映され、表示中の別の日記を変えない。
  - ページは `sheetKey(sheet)` で key 付けされているので、めくると部品が作り直され、前のページの操作が次のページに残らない。
  - めくりの動きの紙は `inert`・`aria-hidden` で、`DiaryCard` だけを描き、操作のアイコンを描かない。動きの途中に押せるのは、動かない層にある「表示中のページ」のアイコンだけで、それは新しいページの日記に結び付いている。
  - デスクトップでも、ノートは1度に1ページだけを描く(見開きはない)。spec Edge Cases の「見開き」は今の作りでは起きない。
- **送信中にめくって部品が消えたとき**: 応答は日付で反映される。失敗の表示はその部品と一緒に消える。これは今の「いいね」(`LikeButton`)と同じ扱いで、spec Edge Cases「めくりの途中に押された操作の扱いは今の『いいね』と同じ」に従う。お気に入りは楽観的に変えないので、失敗しても画面の状態は正しいまま(誤った状態を見せない)。
- **削除の重複**: 送信中はごみ箱のボタンを無効にする(既存)。めくって戻ると部品が作り直されて押せるようになるが、`DELETE` は同じ日記に対して冪等で、2回目は 404 の失敗を表示するだけでデータは失われない。最初の成功でページは取り除かれる。追加の状態は持たない(憲章 VI)。

## §10 ノートの中で共有のダイアログを開いたとき

- **Decision**: `apps/web/src/features/notebook/input.ts` に `startsInDialog(target)`(押し始めが `dialog` 要素の中か)を足し、`Notebook` の `onPointerDown` で、`dialog` の中で始まったタッチをスワイプにしない。
- **Rationale**: `ShareDialog` は `showModal()` の `<dialog>` で、DOM 上はノートのステージの中に描かれる。ダイアログの中で横に指を動かすと、ポインターのイベントがステージまで届き、裏のページがめくれて共有のボタンが消える(閉じた後にフォーカスを戻す先がなくなる。006 FR-014)。キーボード(←/→)は、フォーカスがダイアログの中にあると `flipForKey` が無視するので問題ない。
- **Alternatives considered**: `ShareDialog` をノートの外(ポータル)に描く → 閲覧画面と描き方が分かれ、`OwnDiaryActions` を共有できない。

## §11 依存・サーバー・ADR

- 新しい依存はない(脆弱性の確認の対象が増えない)。
- サーバー(`apps/server`)・API・DDL・共有の型(`packages/shared`)・保存形式・エクスポートは変更しない。使う API は既存の `PUT /me/diaries/:date/favorite`(010)と `DELETE /me/diaries/:date`(001)だけで、どちらもログイン中の本人の日記だけを対象にする(`/me/...`)。本人以外が操作できないことは、表示の条件ではなくサーバーのこの検証で保たれる(FR-017)。
- 技術の選定・保存形式・セキュリティに関わる新しい判断はないため、ADR は作らない。

## §12 既存のテストの変更(憲章 V)

見える文字「コメントを見る」を消す(FR-022、020 FR-005・FR-006 の一部変更)ため、次の既存のテストの**見える文字の期待値**を「件数だけ」に置き換える。名前(`aria-label`)・移動先・件数の確認は残す(削除・無効化・緩和はしない)。各テストのコメントとコミットメッセージに「039 FR-022 による仕様変更」と書く。

| # | ファイル | 変更する期待値 |
|---|---|---|
| E1 | `apps/web/tests/card-reactions.test.tsx:33-50` | `textContent` が `'コメントを見る 2'` → `'2'`(吹き出しの `svg` は残す)。テスト名の「コメントを見る and the count in this order」を「the bubble icon and the count」に |
| E2 | `apps/web/tests/favorites-page.test.tsx:48` | `'コメントを見る 2'` → `'2'` |
| E3 | `apps/web/tests/new-reactions-page.test.tsx:41` | `['コメントを見る 4', 'コメントを見る 4']` → `['4', '4']` |
| E4 | `apps/web/tests/social.test.tsx:156, 272, 441` | `'コメントを見る 0'` → `'0'`、`'コメントを見る 12'` → `'12'` |
| E5 | `e2e/diary-card-reactions.spec.ts:162, 166, 177, 216, 243` | `toHaveText('コメントを見る N')` → `toHaveText('N')` |

`getByRole('link', { name: /^コメントを見る/ })` で探す既存のテスト(`notebook.test.tsx`、`notebook-today.test.tsx`、`diary-view.test.tsx`、`e2e/my-notebook*.spec.ts` など)は、名前が変わらないので変えずに通す。`apps/web/tests/diary-view.test.tsx` の 032 の回帰テストと、`e2e/diary-actions.spec.ts`・`e2e/diary-favorites.spec.ts` は、閲覧画面の名前が変わらないので変えずに通す。上の一覧にない既存のテストが失敗した場合は、実装を止めて plan.md に追記してから進める。

### 実装中に見つかった追加(E6・E7)

実装(T014)で `apps/web/tests/notebook-today.test.tsx` の2件が、「自分のノートの日記のページに編集・削除がない」という029・031の期待で失敗した。039 FR-001(自分の日記のページに4つの操作を置く)が直接置き換える仕様のため、期待値を「4つの操作がある」に置き換える(削除・無効化はしない。ほかの確認は残す)。

| # | ファイル | 変更する期待値 |
|---|---|---|
| E6 | `apps/web/tests/notebook-today.test.tsx` 「saves today and the today page becomes the diary page ...」 | 最後の `queryByRole('button', { name: /編集|削除/ })` が null → 「削除する(…)」「編集する(…)」が日記のページにある |
| E7 | 同「has no edit or delete on the diary pages, and keeps the counts, the star and the link as before (US1-8)」 | 日記のページの `queryByRole(... /編集|削除/)` が null → 4つの操作がある。「いいね」のボタンがない・件数・コメントのリンクの確認は残す |
| E8 | `e2e/my-notebook-today.spec.ts` 「keeps the counts, the link and the star of the diary page, and has no edit or delete there (US1-8)」 | 日記のページで `編集する`・`削除する` が 0 件 → 1 件ずつある(039 FR-001)。件数・コメントのリンクの確認は残す |
| E9 | `e2e/diary-card-reactions.spec.ts` 「shows a non-interactive like count before the link ... (US3-1〜5)」 | 行の `getByRole('button')` が 0 件 → 自分のノートの行には4つの操作のボタンが付くため、「いいね」のボタンが 0 件であることに置き換え |

実装中に分かったこと: ノートの中のアイコンの名前は、ブラウザの名前の計算で「お気に入り (〇〇さんの…の日記)」のように、名前と対象の間に空白が入る(jsdom では入らない)。E2E は `^お気に入り\s*\(` のように空白を許す。
コメントのリンクの子の順は、axe の `label-content-name-mismatch`(WCAG 2.5.3)を避けるため、吹き出しのアイコン・名前の吹き出し(`.icon-link__name`)・件数の順にした(contracts/ui.md §1 の「件数 → 名前」を改める。見た目の順は変わらない。吹き出しは絶対配置)。
