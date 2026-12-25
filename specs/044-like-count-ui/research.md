# Research: 「いいね」のアイコンと件数の見た目を整える

**Feature**: `044-like-count-ui` | **Date**: 2026-12-25

spec.md に `[NEEDS CLARIFICATION]` は残っていない。ここでは、実装の方式の判断を記録する。

## §1 ハートの描き方

- **Decision**: `apps/web/src/components/icons.tsx` に `HeartIcon({ filled })` を加え、既存の `Icon`(線 2px、`currentColor`、`aria-hidden`、`focusable="false"`)で描く。付けているときは `filled`(塗りつぶし)、付けていないときは線だけ。
- **Rationale**: spec の「色と描き方がそろっていない」(今のハートは文字の ♥/♡、コメントは線のアイコン)を解く。コメントの `CommentIcon` と同じ線幅・大きさになる。`StarIcon`(032)と同じ `filled` の作りで、形で状態を区別する(FR-002、WCAG 1.4.1)。テストは `StarIcon` と同じく `fill` 属性(`none` / `currentColor`)で確かめられる。
- **Alternatives considered**: 文字の ♥/♡ のまま色だけ変える → フォントによって形・大きさがそろわず、線のアイコンと並ばない。却下。

## §2 見た目の規則の共有

- **Decision**: `styles.css` の `.comment-link, .like-link` の規則(幅は中身に合わせる、`min-width: 44px`、`gap: 0.25rem`、`padding-inline: 0.25rem`、`color: var(--accent)`)を、`.comment-link, .like-button__toggle, .like-count` に改める。アイコンの大きさは既存の `.card-reactions .icon`(1.25em)がそのまま効く。件数の要素(`.like-tally__count`)には独自の装飾を付けない。コメントの件数(`.comment-link__count`)はリンク(`a`)の中にあるためリンクの既定の下線が付くが、「いいね」の件数はボタン・`span` の中にあるため下線が付かない。この違いは意図したもので、下線はリンクだけに付ける(spec FR-002・SC-002・Clarifications Q10。数字がリンクに見えて「押すと付ける」と「押すと移る」の見分けが弱まるのを防ぐ)。そろえるのは件数の文字の大きさ・太さ・色だけとし、E2E では、これに加えて「いいね」の件数に下線がない(`text-decoration-line` が `none`)ことを確かめる。ボタンは既存の `button.icon-link`(余白・枠・角丸・背景を打ち消す)で枠をなくす。
- **Rationale**: SC-002(件数の文字の見た目が 100% 一致)を、同じ規則を共有することで満たす(憲章 VII)。ハートと件数のあいだ(0.25rem)は、列の項目のあいだ(`.card-reactions` の `gap: 1rem`)より狭い(FR-001)。
- **Alternatives considered**: 「いいね」用に別の値を書く → 2か所に同じ知識を持つことになる。却下。
- **注意**: `button.icon-link` の `padding: 0` は `.like-button__toggle` より詳細度が高い。左右の余白をコメントのリンクとそろえるため、セレクターは `button.like-button__toggle` のように詳細度を合わせる(実装で確認)。

## §3 付けられる日記のボタン(`LikeButton`)

- **Decision**: 今の `LikeButton` を残し、ボタンの中身を `LikeTally`(ハート + 件数)にする。ボタンに `icon-link like-button__toggle` の class を付ける。名前「いいね N件(target)」・`aria-pressed`・`disabled`(送信中)・フォーカスの戻し・`friendlyError` は変えない。`white-space: nowrap` で「♥ 件数」が途中で折り返さないようにする(Edge Cases)。
- **Rationale**: 付け外しの振る舞い(011・020)は変えない(FR-003)。部品を作り直さず、見える中身だけを変えるのが最も小さい変更(憲章 VI)。名前に見える文字(件数)が含まれる(WCAG 2.5.3)。
- **Alternatives considered**: 新しい `LikeToggle` を作る → 振る舞いを二重に持つ。却下。

## §4 付けられない日記の表示(`LikeCount`)

- **Decision**: 新しい `LikeCount` を `apps/web/src/features/reactions/LikeCount.tsx` に置く。`<span class="icon-link like-count">` の中に、見える `LikeTally`(`aria-hidden="true"`)と、隠し文字 `<span class="visually-hidden">いいね N件(target)</span>` を置く。ボタン・リンクにしない。ハートは常に線だけ(付けられない閲覧者は付けていない)。
- **Rationale**: FR-004(操作できない表示で、読み上げは「いいね N件」)。隠し文字は既存の `.visually-hidden` を使う。`role="img"` + `aria-label` も候補だが、読み上げで「画像」と付くため、件数の表示には隠し文字の方が自然。
- **Alternatives considered**: 042 の「♡ と件数のリンク」を残す → spec Q8 で却下済み。`role="img"` → 上記のとおり。
- **`LikeTally` の置き場所**: ボタンと表示の両方が使う「ハート + 件数」を `LikeCount.tsx` から `LikeTally` として export し、`LikeButton` が import する(憲章 VII。別ファイルにするほどの大きさではない)。

## §5 「いいねした人」のリンク(`LikersLink`)

- **Decision**: `LikeLink.tsx` を削除し、`LikersLink.tsx` を新規に作る。`<Link class="likers-link" to={diaryPath(handle, date, 'likes')} aria-label="いいねした人を見る N件(target)">いいねした人</Link>`。`current` のとき `aria-current="page"`。
  - 見た目: `font-size: 0.8125rem`(件数より小さい)、`text-decoration: underline`、`color: var(--accent)`、`display: inline-flex; align-items: center; min-height: 44px; min-width: 44px; padding-inline: 0.25rem`、`white-space: nowrap`。
  - 今いるページ: 042 の示し方(`.icon-link[aria-current='page']` の下の線 3px)を共有するため、`border-block: 3px solid transparent` を持ち、`aria-current` の規則のセレクターに `.likers-link[aria-current='page']` を加える。
  - `.icon-link` の class は付けない(見える文字があるため、名前の吹き出し `.icon-link__name` は不要。`.icon-link` の固定幅 44px も合わない)。
- **Rationale**: FR-005・FR-006・FR-007。名前は見える文字「いいねした人」で始まる(WCAG 2.5.3)。文字のリンクで、アイコン+数字のボタンと見分けがつく(042 Q12 の方針)。新しい名前にするのは、役割が「件数のリンク」から「文字のリンク」に変わり、`showSymbol` などの props が不要になるため。
- **Alternatives considered**: `LikeLink` を改造して残す → 名前と中身が合わなくなり、042 の `showSymbol` の分岐が残る。却下。

## §6 「いいねした人」を出す条件

- **Decision**: `CardReactions` で `diary.likeCount > 0 || current === 'likes'` のときだけ `LikersLink` を描く。DOM の順は `LikeButton | LikeCount` → `LikersLink` → `CommentLink` → `actions`。
- **Rationale**: FR-006・FR-008(Tab の順 = 見た目の順)。条件を列の1か所に置く(憲章 VII)。付け外しの成功で親が `likeCount` を更新すると、同じ描画でリンクが現れる・消える(Edge Cases)。`LikeButton` は同じ位置に描かれ続けるため再マウントされず、今のフォーカスの戻しがそのまま効く。
- **Alternatives considered**: `LikersLink` の中で 0 件のとき `null` を返す → 「いいね」のページの例外を部品が知る必要があり、`current` との組み合わせが分かりにくい。却下。

## §7 付け外しのエラーの位置

- **Decision**: `LikeButton` の外枠 `.like-button` を、列の中では `display: contents` にする。ボタンとエラー(`p.error`)が列(`.card-reactions`、flex)の直接の項目になる。列の中のエラーは `flex-basis: 100%; order: 1` で列の最後の行に出す(既存の `.card-reactions > .error` などの規則を `.card-reactions .error` にまとめ、`order: 1` を加える)。
- **Rationale**: Edge Cases「エラーの文言は、アイコンの列の見た目を崩さない位置に出す」。今は `.like-button` の中でボタンの下に出るため、「いいね」の項目だけが縦に伸びる。`display: contents` にしないと、エラーが「♥ 件数」と「いいねした人」のあいだに挟まり、リンクが次の行へ押し出される。エラーは操作できない要素で、`role="alert"` で読み上げられるため、見た目の順を DOM と変えても Tab の順・読み上げの意味は損なわれない。
- **Alternatives considered**: エラーの状態を `CardReactions` に持ち上げる → 状態と props が増える(憲章 VI)。却下。
- **影響**: e2e `diary-reactions.spec.ts:74` は `.like-button` を「いいね」の範囲として使っている。`display: contents` の要素は大きさを持たないため、この箇所は E6 で置き換える。

## §8 依存

- **Decision**: 依存を追加しない。
- **Rationale**: 既存の React・React Router・インライン SVG で足りる。脆弱性の状況の変化なし。

## §9 既存テストの変更(憲章 V)

`git grep` で、件数のリンク(「いいねを見る」・`.like-link`・`.like-link__count`・`LikeLink`)、ボタンの見える文字(`♡`/`♥`)、`.like-button` に依存する箇所を洗い出した(Web 単体 15 ファイル・E2E 12 ファイル。申し送りの「約48か所」はこのうち件数のリンクに関するもの)。

| # | ファイル | 依存の内容 | 置き換え | 理由 |
|---|---|---|---|---|
| E1 | `apps/web/tests/like-link.test.tsx` | `LikeLink` の名前・リンク先・`showSymbol`・`aria-current` | **ファイルを削除**し、リンク先・名前・`aria-current` の確認を `likers-link.test.tsx` に移す。`showSymbol` の確認は `like-count.test.tsx`(付けられない日記の表示)に置き換える | FR-005・FR-007(部品の置き換え) |
| E2 | `apps/web/tests/like-button.test.tsx` | 見える文字 `♡`/`♥`(`textContent`) | `aria-pressed` と `svg` の `fill` で状態を、`.like-tally__count` で件数を確かめる。送信中・フォーカス・失敗・429 の確認は変えない | FR-002・FR-003(中身がハート+件数になる) |
| E3 | `apps/web/tests/card-reactions.test.tsx` | 「いいねを見る N件」・ボタンの `♡`・付けられない日記の ♡ リンク | 付けられる日記: ボタン(ハート+件数)と「いいねした人を見る N件」。付けられない日記: `LikeCount` とリンク。0件でリンクなし、`current='likes'` で 0件でもリンクあり・`aria-current`。0 → 1 の成功の後にリンクが現れる | FR-003〜FR-008 |
| E4 | `apps/web/tests/diary-view.test.tsx`・`diary-subpage.test.tsx`・`diary-with-icons.test.tsx`・`friends-page.test.tsx`・`likes-page.test.tsx`・`new-reactions-page.test.tsx`・`notebook.test.tsx`・`social.test.tsx` | アイコンの名前の並び・「いいねを見る N件」・`.like-link__count`・ボタンの `♡`/`♥` | 名前の並びは「いいねした人を見る N件」(1件以上)に、0件の並びからは取り除く(「いいね」のページを除く)。件数は `.like-tally__count`、状態は `aria-pressed`・`fill`。`favorites-page`・`notebook-covers`・`notebook-today` の「ボタンがない」確認は変えずに通す | FR-005〜FR-007・FR-010 |
| E5 | `e2e/diary-card-reactions.spec.ts` | `listLikes`・`viewLikes`(「いいねを見る」)、`likeCountOf`(`.like-link__count`)、`toHaveText('♡'/'♥')`、付けられない日記の ♡ リンク | 件数は `.like-tally__count`、状態は `aria-pressed`。一覧へ移る確認は「いいねした人」で。付けられない日記は `LikeCount` の表示 | FR-002〜FR-007 |
| E6 | `e2e/diary-reactions.spec.ts`・`e2e/list-likes.spec.ts` | 「いいねを見る」で一覧へ移る、`.like-button` を「いいね」の範囲として使う(`diary-reactions.spec.ts:74`) | 一覧へは「いいねした人を見る」で移る。範囲の確認はボタン(`.like-button__toggle`)の大きさで行う | FR-005・FR-007、research.md §7 |
| E7 | `e2e/diary-icon-pages.spec.ts`・`e2e/my-notebook-actions.spec.ts`・`e2e/diary-content-on-pages.spec.ts`・`e2e/diary-favorites.spec.ts` | `ICON_NAMES` の先頭・`likesLink`・「いいねを見る」での移動と `aria-current` | 「いいねした人を見る」に置き換える。0件の日記で件数のリンクを前提にした確認は、「いいねした人」がない確認と、「いいね」のページでは出る確認に分ける | FR-006・FR-007 |
| E8 | `e2e/accessibility.spec.ts` | 「いいねを見る」が現れるのを待つ | 「いいねした人を見る」または「いいね」のボタンを待つ。axe の検査は変えずに通す | FR-007・FR-009 |

| E9 | `e2e/notebook-covers.spec.ts`(640 行付近) | めくる矢印が、内容の範囲(`.diary-page__*`・`.card-reactions`・`.like-button`)と重ならないことの確認 | セレクターの `.like-button` を `.like-button__toggle, .like-count, .likers-link` に置き換える。理由: §7 で `.card-reactions .like-button` を `display: contents` にすると、この要素の範囲は 0×0 になり、何も確かめないまま通ってしまう(失敗しないので、実装中に気づけない)。実際に押せる・見える「♡ 件数」と「いいねした人」の範囲で確かめる(Spec Auditor の M1) | FR-007・FR-008、§7 |

**変えずに通す E2E(L1)**: 名前「いいね N件」でボタンを探すだけの `e2e/notebook.spec.ts`・`e2e/calendar-friends.spec.ts`・`e2e/my-notebook.spec.ts` は変更しない(ボタンの名前・`aria-pressed` は変わらないため)。`e2e/notebook-covers.spec.ts` はこの 1 か所(E9)だけを置き換え、ほかは変えずに通す。E5〜E8 の表と合わせて、洗い出した 12 ファイルすべてを扱った。

上の表にない既存テストが失敗した場合は、実装を止めてここに E9 以降として追記してから進める。サーバーのテスト(011 の権限・020 の件数・042 のページの権限)は**変えずに**通す。

## §10 対比(FR-009)

- **Decision**: ハート・件数・「いいねした人」の色は、コメントのリンクと同じ `var(--accent)` にする。ライト・ダークの `--accent` と背景の対比は 036・039 で 4.5:1 以上を満たしている(既存の axe の E2E で確認済み)。新しい色の値を足さない。
- **Rationale**: 文字の 4.5:1 を満たす色は、アイコン(3:1)の基準も満たす。E2E の axe(color-contrast)をライト・ダークで通すことで確かめる。
- **強制カラー**: SVG は `currentColor`、リンクは下線、ボタンの無効は既存の `@media (forced-colors: active) { .icon-link:disabled { color: GrayText } }` が効く(ボタンに `icon-link` の class を付けるため)。

## §11 E2E の不安定さの診断(PR #52 で人間から依頼)

QA の全件実行(失敗 5 件)と、その前の webkit の 3 件は、本機能の変更に触れない既存のテストだった。原因を確かめた結果を記録する。

- **「長時間の連続実行による負荷」ではない**: 失敗した 4 つのテスト(`diary-author-icon.spec.ts:322`・`:103`、`toolbar.spec.ts:597`、`diary-reactions.spec.ts:29`)を、新しい DB で `--repeat-each=8`(4 つのブラウザ)実行しただけで、128 件中 4 件が失敗した。別の実行では `:322` が 16 件中 5 件、続けて 16 件中 4 件・2 件失敗した(chromium・mobile-360)。
- **失敗の形**: 画面が「読み込んでいます」のまま 5 秒たち、`expect` の既定の待ち(5 秒)で落ちる。API サーバーのログでは、`GET /api/v1/users/:handle/diaries/:date` の 2 回目の要求だけが、1 回目より**ちょうど 5.0 秒遅れて**届いていた(3 回の観察、すべて 5.0 秒)。サーバーの処理時間は 20ms 前後で、遅れはサーバーの手前(ブラウザ〜開発サーバー〜転送)で起きている。
- **本番用にビルドした画面(`vite preview`)では起きない**: 同じ `:322` を 32 回実行して 32 件成功した。開発サーバー(Vite 8、HTTP/2 + 転送)に固有の問題と見ている。
- **確かめて外れた仮説**: 転送の keep-alive(`agent: { keepAlive: false }`)、開発サーバーの `keepAliveTimeout` の延長、API 応答への `Cache-Control: no-store` の追加は、どれも失敗を減らさなかった。`page.route` による画像の中止も原因ではない(別のテストでも起きる)。遅れが生じる層(Chrome・Vite の HTTP/2・転送のどれか)までは特定できていない。
- **本機能・アプリのコードとの関係**: なし。アプリのコードに 5 秒の待ちや再試行はない。`like-count-ui.spec.ts` は、この遅れの影響を受けた記録がない。

### 直し方

- `playwright.config.ts`: `expect.timeout` を 15 秒にした(既定 5 秒が、観察した遅れ 5.0 秒と同じ長さだったため)。これは待ちの上限だけを広げるもので、各テストが待つ状態(表示・属性・件数)は変えていない。状態に達しなければ、15 秒後に今までどおり失敗する。再試行(`retries`)は増やしていない。
- `diary-author-icon.spec.ts:322`: 絵の読み込みの待ちを、`expect.poll` から、画像の表示を待ってから `decode()` で読み込み完了を明示的に待ち、`naturalWidth > 0` を確かめる形にした(壊れた画像なら `decode()` が拒否されて失敗する)。
- `toolbar.spec.ts:597`: Firefox は、`expect`・`evaluate` の後に axe を実行するとページが落ちることがある(`accessibility.spec.ts` に同じ注記がある)。リポジトリの既存の書き方に合わせ、`waitFor()` で表示を待ち、axe を先に実行してから、ほかの確認を行う。
- 開発サーバー側の遅れの原因は未特定。直すなら別の Issue で、Vite の HTTP/2 とブラウザの組み合わせを調べる必要がある。
