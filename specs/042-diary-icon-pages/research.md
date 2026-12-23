# Research: 042-diary-icon-pages

Phase 0 の調査と判断。spec.md の要件は変えない。spec が plan に委ねた「URL の形、今のページの印の見た目、見出しの文言、戻るリンクの置き方」は §1・§5・§9 で決める。

## §1 3つのページの URL

- **Decision**: 閲覧画面の URL の下に置く。
  - 「いいね」のページ: `/users/:handle/diaries/:date/likes`
  - コメントのページ: `/users/:handle/diaries/:date/comments`
  - みんなの日記のページ: `/users/:handle/diaries/:date/friends`(`:handle` が本人のときだけ内容を出す)
- **Rationale**:
  - 「どの日記のページか」が URL で決まり、閲覧画面(`/users/:handle/diaries/:date`)と同じ `:handle`・`:date` の組で権限を判定できる。サーバーの既存の `GET …/likes`・`GET …/comments` と同じ形で、読み手が対応を追いやすい。
  - ブラウザーの戻る操作で直前のページに戻れる(spec Edge Cases)。
  - みんなの日記のページは、サーバーの `GET /feed?date=` が**常にセッションの本人のフォロー先だけ**を返し、他人を指定する入力を持たない(013 FR-005)。クライアントの判定を誤っても、他人(A)のフォロー先は返らない(T2)。そのうえで、`:handle` が本人でない URL は要求を出さずに「見つかりません」を表示し、存在の有無を区別させない(FR-020、US8-1)。
- **Alternatives considered**:
  - `/diaries/:date/friends`(`:handle` なし): 他人の URL という概念がなくなり単純だが、他の2つのページ・閲覧画面と形がそろわず、戻るリンクの組み立てが分かれる。安全性は上の二重の対策で同等のため採らない。
  - クエリ(`?tab=likes`): 1つの画面の切り替えに見え、「別のページ」(要望)と合わない。

## §2 アイコンの列に必要な件数を、閲覧画面と各ページでどう得るか

閲覧画面の列には、「いいね」の件数・コメントの件数・閲覧者の「いいね」の状態(`liked`・`canLike`)が要る。今の `GET /users/:handle/diaries/:date` は `Diary`(件数なし)を返す。

- **Decision**: `GET /users/:handle/diaries/:date` の応答を `ListedDiary`(`Diary` + `likeCount`・`commentCount`・`liked`・`canLike`)にする。サーバーは一覧と同じ `toListedItems`(012・020)を、1つの読み取り専用トランザクションで日記1件に使う。提供場所を広げるため ADR-0027 を作る(ADR-0019 決定2「返す場所」の置き換え)。
- **Rationale**:
  - 件数は、同じ閲覧者が同じ日記のカード(020)と `GET …/likes`・`GET …/comments` ですでに得られる値で、提供範囲は広がらない。数え方は閲覧画面の一覧と同じ関数(`reactions/visibility.ts`)で、カードと値がそろう(憲章 VII)。
  - フィールドを足すだけで、既存の利用側(編集画面・共有など)は壊れない。
  - 閲覧判定(`resolveViewableDiary`)を通った後にだけ件数を求めるため、閲覧できない日記は今と同じ 404 になる(FR-019)。
- **Alternatives considered**:
  - クライアントで `GET …/likes` と `GET …/comments` から数える: コメントはページ分け(最大 50 件)で総数が分からない。全ページを読むと要求が増える。
  - 件数だけを返す新しいエンドポイント: ADR-0019 決定2が「件数だけを返すエンドポイントは作らない」としている。日記 ID などの新しい入力が増える。
  - 一覧から画面へ `state` で渡す: URL を直接開いたとき・再読み込みで値がない。古い値が残る。

## §3 7つのアイコンの列を1か所で組み立てる

- **Decision**:
  - 列は既存の `CardReactions`(020・039。「いいね」・コメントのリンク・`actions` の差し込み口)を、閲覧画面・各ページ・ノート・一覧のすべてで使う。
  - 本人の日記だけに付く後ろの5つ(みんなの日記・お気に入り・編集・削除・共有)は、新しい部品 `OwnDiaryIcons`(`FriendsDiariesLink` + 既存の `OwnDiaryActions`)にまとめ、`actions` に渡す。渡すのは「本人の日記」のときだけ(ノートの `own`、閲覧画面・各ページの `diary.author.handle === me.handle`)。
  - `CardReactions` に `withTarget`(読み上げ用の名前に対象の日記を含めるか。一覧・ノートは含める、閲覧画面・各ページは1件の日記なので含めない)と `current`(今のページ)を加える。
- **Rationale**: 「どの画面でも同じ7つ・同じ順」(FR-001・FR-002、SC-001)を、列を1つの部品にすることで構造的に保証する(憲章 VII)。表示の条件(本人の日記か)を部品の外の1か所にする(039 の T1 と同じ)。
- **Alternatives considered**: 閲覧画面用の別の列の部品を作る — 順や名前が画面ごとにずれる(今の 4つ/6つの不一致の原因)。

## §4 「いいね」の操作と、「いいね」のページへのリンクを分ける

- **Decision**:
  - 新しい部品 `LikeLink`: 「いいね」のページへのリンク。名前(`aria-label`)は `いいねを見る N件`(`withTarget` のとき `いいねを見る N件(〇〇さんの…の日記)`)。
    - 閲覧者が付けられないとき(本人の日記、012 で付ける操作を出さない一覧): 見える内容は `♡ N`(今の `LikeCount` と同じ見た目)。
    - 閲覧者が付けられるとき: `LikeButton` の右に置き、見える内容は件数 `N` だけ。
  - `LikeButton` の見える内容は記号(♡ / ♥)だけにする。名前 `いいね N件(…)`・`aria-pressed`・送信中の無効化・失敗の表示は変えない(spec Q12「♡は今の名前のまま」)。
  - `LikeCount` は `LikeLink` に置き換えて削除する(押せない件数の表示はもうない)。
- **Rationale**: 「押すと付ける」と「押すと一覧へ移る」を1つの操作に混ぜない(WCAG 2.5.3・4.1.2。spec Q12)。見た目は `♡ N` のまま(020 の見た目を変えない)。
- **Alternatives considered**: ボタンの長押し・2回目のクリックで一覧へ — 発見しにくく、キーボード・読み上げで操作しにくい。

## §5 今いるページの示し方

- **Decision**: 今いるページのアイコン(リンク)に `aria-current="page"` を付ける。見た目は既存の `.icon-link[aria-current='page']`(色に加えて下線。WCAG 1.4.1。014 の下部メニューと同じ)を使う。`LikeLink` も `.icon-link` の一種として同じ規則に乗せる。
- **Rationale**: 新しい CSS の仕組みを作らない(憲章 VI)。読み上げで「現在のページ」と伝わる(FR-006)。
- **Alternatives considered**: 今いるページのアイコンをリンクでなくす — 列の要素の種類が画面ごとに変わり、フォーカス順・数がずれる。

## §6 未読の印を、各ページで表示した反応だけで消す(FR-018)

今は `ReactionsPanel` が「いいね」の一覧とコメントの両方を読み込み、**両方がそろってから**表示したすべての ID を既読にしている。閲覧画面を開くだけで両方が既読になる。

- **Decision**:
  - 既読にする処理(1000 件ずつ分けて送る、同じ ID を二重に送らない、送れなかった ID を送り直せるようにする、送った後に件数を確認し直す、失敗の表示)を、フック `useMarkReactionsRead(date, enabled)` に切り出す(1か所。憲章 VII)。
  - 「いいね」のページの `LikesPanel` は、読み込んだ「いいね」の ID だけを渡す。コメントのページの `CommentsPanel` は、`CommentSection` の `onShown`(読み込んだコメントの ID)だけを渡す。`enabled` は本人の日記のときだけ真。
  - `ReactionsPanel` は削除し、閲覧画面は既読の要求を出さない。
  - 新しい反応の一覧(011 FR-014a)のカードは他の一覧と同じ `CardReactions` を使い、「いいね」の件数は「いいね」のページへ、コメントのアイコンはコメントのページへ移る(FR-016。2026-12-23 の人間の回答「A」で、当初の「閲覧画面のまま」から改めた)。移った先のページが表示した反応だけを既読にするため、新しい反応の一覧から移れば未読の印を消せる(§15 E4・E5・E17 と一致)。
- **Rationale**: 011 の「表示した反応だけを既読にする」(監査 M1)をページ単位で保つ。閲覧画面にはもう反応が表示されないため、既読にしてはならない(US5-2、SC-006)。
- **Alternatives considered**: サーバーに「いいねだけ既読」「コメントだけ既読」の種類を足す — 既存の `POST /me/diaries/:date/reactions/read` が ID の指定で足りるため不要(サーバーは変えない)。

## §7 各ページでの件数の同期

- **Decision**: 各ページは `ListedDiary`(§2)を状態に持ち、列はそれから描く。
  - 「いいね」の切り替えの成功(`LikeState`)で `liked`・`likeCount` を書き換える。「いいね」のページでは、あわせて一覧を読み直す(今の `reloadLikes` の追い越し対策をそのまま `LikesPanel` に移す)。
  - コメントの投稿・削除の成功の後、コメントのページは日記を読み直して件数を更新する(画面を空にせず読み直す。失敗したら `ErrorMessage` で示し、古い件数を正しいものとして扱わない。憲章 VIII)。
- **Rationale**: US3-2「アイコンの件数が増える」。件数はサーバーの値だけを表示する(020 FR-012)。
- **Alternatives considered**: クライアントで +1/-1 する — 他人のコメントが同時に増えた場合などにサーバーの値とずれ、020 FR-012 に反する。

## §8 閲覧画面(`DiaryView`)の形

- **Decision**:
  - 本人の日記: `DiaryCard` + 7つの列(`CardReactions` + `OwnDiaryIcons`。`withTarget={false}`)+ 公開中の注記(`DiaryActions` のまま)。「いいね」・コメント・みんなの日記の欄は出さない(FR-017)。
  - 他人の日記: `DiaryCard` + 2つの列(`CardReactions` のみ)。「いいね」・コメントの欄は出さない(FR-024a)。
  - 本人の URL で、日記が 404、日付が正しい: `FriendsDiariesLink` だけの列を出す。今日以前なら、その上に「この日の日記を書く」(013 FR-011 のまま)も出す。未来の日付では書くリンクを出さず、アイコンだけを出す(FR-025、spec Q17)。他の6つ・欄は出さない。
    - みんなの日記があるかを確かめるための要求は出さない。カレンダーは、みんなの日記がない日にはこの画面ではなく記入画面を開く(013 FR-012)ため、この画面に来るのは原則としてみんなの日記がある日である。URL を直接開いてみんなの日記がない日だった場合も、ページで「この日のみんなの日記はありません。」と分かる(013 FR-016)。
  - それ以外の失敗: 今のまま `ErrorMessage`(「見つかりません」)。アイコンは出さない。
- **Rationale**: spec の FR-017・FR-024・FR-025 のとおり。要求を増やさない(憲章 VI)。
- **Alternatives considered**: 404 の日にも `/feed?date=` を読んで、みんなの日記がなければアイコンを隠す — 要求が1つ増え、結果を待つ間の表示が揺れる。FR-025 の対象の日(みんなの日記がある日)の振る舞いは同じ。

## §9 各ページの枠・見出し・戻るリンク

- **Decision**: 3つのページに共通の枠 `DiarySubpage` を作る。上から順に:
  1. 戻るリンク: 日記があれば「日記に戻る」、みんなの日記のページで本人の日記がない日は「この日の画面に戻る」。どちらも `/users/:handle/diaries/:date`。
  2. 見出し `<h1>`:

     | ページ | 本人の日記 | 他人の日記 |
     |---|---|---|
     | 「いいね」 | `{日付}の日記の「いいね」` | `{ニックネーム}さんの{日付}の日記の「いいね」` |
     | コメント | `{日付}の日記のコメント` | `{ニックネーム}さんの{日付}の日記のコメント` |
     | みんなの日記 | `{日付}のみんなの日記` | (本人だけ) |

     `{日付}` は `formatJapaneseDate`(例: `2026年12月23日(水)`)。
  3. アイコンの列(今のページを `current` で示す)。
  4. ページの中身(`LikesPanel` / `CommentsPanel` / `FriendsDiaries`)。
- **Rationale**: どの日記のどのページかが見出しで分かる(FR-011)。枠を1か所にして3つのページの見出し・戻るリンク・列の並びをそろえる(憲章 VII)。日記の本文は出さない(閲覧画面の役割。データの露出を増やさない)。
- **Alternatives considered**: 各ページにも `DiaryCard` を出す — 要望の「別ページで表示」と合わず、ページが長くなる。

## §10 「みんなの日記」の中身の部品

- **Decision**: 既存の `FriendsDiaries`(`DiaryList path=/feed?date=` `likes`)をページの中身に使う。ページの `<h1>` が名前を表すため、`FriendsDiaries` の中の `<h2>みんなの日記</h2>` は外し、`<section aria-label="みんなの日記">` は残す。範囲・並び順・カードの見た目と操作・続きの読み込み・空の文言は変えない(FR-014)。
- **Rationale**: 013 の中身を作り直さずに移す(憲章 VI・VII)。
- **Alternatives considered**: なし。

## §11 権限と入力の検証

- **「いいね」・コメントのページ**: 日記(`GET /users/:handle/diaries/:date`)・`GET …/likes`・`GET …/comments` はすべてサーバーの `resolveViewableDiary` を通る(既存)。`:handle`・`:date` の形式の不正、利用者がいない、閲覧を許されない、日記がない、をすべて同じ 404「見つかりません」にする(FR-019・FR-021)。クライアントは 404 のとき見出し・列・中身を出さず、`ErrorMessage` だけを出す(spec Edge Cases)。
- **みんなの日記のページ**: クライアントで `:handle === me.handle` と `diaryDateSchema`(共有の検証。サーバーと同じ規則)を確かめ、満たさなければ要求を出さずに 404 と同じ「見つかりません」を出す(FR-020・FR-021)。サーバーの `/feed` は本人のフォロー先だけを返す(既存。§1)。
- **ログイン**: 新しいページはすべて `RequireAuth` の下のルートに置く(FR-020 の「ログイン画面へ案内」。既存の仕組み)。
- **Rationale**: 権限の判定をサーバーの既存の1か所(`resolveViewableDiary`、`feedOwnerCondition`)に任せ、新しい判定を作らない。

## §12 入力中のコメントとページの移動

- **Decision**: 変えない。`CommentSection` の `useLeaveGuard`(011 research.md §12)が、入力中にアイコンでページを移るときにも確認を出す。
- **Rationale**: spec Edge Cases「011 の入力中の内容の扱いを変えない」。

## §13 削除の後の移動

- **Decision**: 各ページの削除のアイコンは、閲覧画面と同じく削除の後に `/calendar` へ `replace` で移る(`OwnDiaryActions` の `onDeleted`)。ノートは 039 FR-012 のまま。
- **Rationale**: spec Edge Cases。削除した日記の URL を履歴に残さない(039 T9 と同じ考え方)。

## §14 依存・保存・性能

- **依存**: 追加なし。アイコンは既存の `BookIcon`(下部メニューと同じ開いた本。インライン SVG)を使う(FR-003・FR-022)。新しい依存がないため、脆弱性の状況の記載対象はない。
- **保存**: DDL・保存形式・エクスポート・マイグレーションの変更なし。閲覧履歴・アイコンの操作を記録しない(FR-023)。
- **性能**: `GET /users/:handle/diaries/:date` に、日記1件分の件数の計算(「いいね」・コメント・ブロック・書き手の存在の最大4回の問い合わせと、その日記の反応の復号)が加わる。一覧1ページ(最大 50 件)で計測済みの ADR-0019 の範囲に収まる。閲覧画面からは「いいね」とコメントの一覧の2つの要求がなくなるため、閲覧画面の要求の合計は減る。

## §15 既存のテストの変更(憲章 V)

仕様の変更に伴い、次の既存テストの期待を変える。テストの削除・無効化・期待値の緩和はしない。移すテストは、同じ確認を新しいページで行う。実装中に見つかった追加の変更は、この表に E13 以降の番号を足して理由を書く。

| # | 対象 | 今の期待 | 変更後の期待 | 理由(spec) |
|---|---|---|---|---|
| E1 | `apps/web/tests/reactions-panel.test.tsx` | 閲覧画面の `ReactionsPanel` が「いいね」・コメントを読み込み、表示した反応を既読にする | `LikesPanel`・`CommentsPanel`・`useMarkReactionsRead` のテストへ移す。既読は「いいね」のページでは「いいね」の ID だけ、コメントのページでは読み込んだコメントの ID だけを送る。1000 件ずつの分割・失敗時の送り直し・追い越された読み直しを捨てる確認は、そのまま移す | FR-012・FR-013・FR-017・FR-018 |
| E2 | `apps/web/tests/diary-view.test.tsx`(013 の「friends diaries」、032 の「actions row」) | 日付の画面の下に「みんなの日記」の欄が出る。列は4つ | 本人の日記では7つの列、欄なし。自分の日記がない日は「この日の日記を書く」と「みんなの日記を見る」だけ。他人の日記では2つ。4つの操作の名前・振る舞い(032)の確認は残す。**未来の日付の 404**: 今までの「エラーを残し、書くリンクを出さない」(`keeps the error and does not offer to write on a future date`)を、「エラーを出さず、書くリンクなしで『みんなの日記を見る』だけを出す」(`shows the friends icon without the write link on a future date`)に置き換える。理由: 日付の画面から「みんなの日記」の欄を取り除いた後、本人の日記がない日にみんなの日記へ移る手段は FR-025 のアイコンだけになる。みんなの日記の有無を確かめる要求は出さない(§8)ため、日付によってアイコンを出し分けず、正しい日付の 404 では常に出す(spec Q17)。書くリンクを今日以前に限る確認(013 FR-011)は残しており、期待値の緩和ではない | FR-001・FR-017・FR-024・FR-025(Q17) |
| E3 | `apps/web/tests/card-reactions.test.tsx` | 本人の日記の「いいね」は押せない `♡ N`(`LikeCount`)。`LikeButton` の見える内容は `♡ N`。コメントのリンクは閲覧画面へ | 本人の日記は `いいねを見る N件` のリンク(見た目は `♡ N`)。他人の日記は `♡` のボタンと件数のリンク。コメントのリンクはコメントのページへ | FR-008・FR-009・FR-024b〜d |
| E4 | `apps/web/tests/social.test.tsx`・`favorites-page.test.tsx`・`new-reactions-page.test.tsx`・`notebook*.test.tsx` のうち、コメントのリンクの `href`・`LikeCount` の文字を確かめる箇所 | 移動先が閲覧画面、押せない件数 | 移動先がコメントのページ、件数のリンク | FR-009・FR-024d |
| E5 | `e2e/diary-reactions.spec.ts`(011) | 閲覧画面で「いいね」・コメントを操作し、閲覧画面を開くと未読が消える | 「いいね」・コメントの操作は各ページで行う(`goto` 先・クリックの対象を変える)。US6 の未読は、閲覧画面ではなく各ページを開いて消えることを確かめる | FR-017・FR-018・FR-024 |
| E6 | `e2e/diary-card-reactions.spec.ts`・`e2e/list-likes.spec.ts`(020・012) | カードのコメントのリンクから閲覧画面へ移り、そこでコメント一覧・いいねした人を見る。閲覧画面の「いいね」ボタンの見える内容は `♡ N` | 移動先はコメントのページ。いいねした人は「いいね」のページで見る。ボタンの見える内容は記号だけ、件数はリンク | FR-009・FR-013・FR-024 |
| E7 | `e2e/calendar-friends.spec.ts`・`e2e/diary-author-icon.spec.ts`・`e2e/notebook.spec.ts`・`e2e/notebook-look.spec.ts`・`e2e/performance.spec.ts`(013・021・023・024) | 日付の画面の `<h2>みんなの日記</h2>` の欄で、みんなの日記を確かめる | 「みんなの日記を見る」から、その日付のみんなの日記のページへ移って確かめる。欄の見出しは `<h1>{日付}のみんなの日記</h1>` | FR-010・FR-014・FR-017・FR-025 |
| E8 | `e2e/diary-favorites.spec.ts`(010) | 閲覧画面に `region '反応'` の「いいね」の見出しがある | 閲覧画面に7つの列がある(「反応」の欄はない) | FR-017 |
| E9 | `e2e/accessibility.spec.ts`(axe) | 閲覧画面でコメント一覧が出るのを待って検査する | コメントのページで待って検査する。3つのページと、7つの列のある閲覧画面を検査の対象に加える | FR-012・Web プラットフォーム要件 |
| E10 | `e2e/my-notebook*.spec.ts`・`e2e/notebook.spec.ts`・`e2e/toolbar.spec.ts` のうち、コメントのリンクを押して閲覧画面でコメントを書く箇所 | 閲覧画面でコメントを書く | コメントのページでコメントを書く。列のアイコンの数を確かめる箇所は 6 → 7 | FR-001・FR-009 |
| E11 | サーバー `apps/server/tests/integration/*` のうち、`GET /users/:handle/diaries/:date` の応答全体を `toEqual` で比べる箇所(あれば) | `Diary` のフィールドだけ | `likeCount`・`commentCount`・`liked`・`canLike` を加えた値 | ADR-0027(research.md §2) |
| E12 | `apps/web/tests/privacy.test.tsx`(と `PrivacyPage.tsx` の文言) | 「コメントは、一覧の「コメントを見る」から開く閲覧画面で読み書きします。」 | 「コメントは、コメントのページで読み書きします。「いいね」を付けた人は「いいね」のページで見られます。」(文言を確かめる箇所があれば置き換える) | FR-009・FR-012・FR-013(説明と実際の画面を一致させる。憲章 III) |
| E13 | `apps/web/tests/like-button.test.tsx` | `LikeButton` の見える内容は `♡ N` / `♥ N` | 記号だけ(`♡` / `♥`)。件数は `LikeLink` に移る。押せる名前(`いいね N件(対象)`)・`aria-pressed`・44px は変えない | FR-024b(`LikeButton` は記号だけ) |
| E14 | `apps/server/tests/integration/favorite-visibility.test.ts` | `GET /users/:handle/diaries/:date` の応答のキーが `Diary` のフィールドだけ | `canLike`・`commentCount`・`likeCount`・`liked` を加える(E11 の該当箇所) | FR-017・ADR-0027(閲覧画面が `ListedDiary` を使う) |
| E15 | `e2e/diary-actions.spec.ts` | 本人の日記の操作の列の左端が日記のページの左端にそろう(最初の要素は4つの操作) | 最初の要素は「いいね」(`.card-reactions` の先頭のアイコン)。そろえる位置は変えない。閲覧画面の列を `.diary-view__icons` で囲み、日記のページと同じ余白にそろえた | FR-001・FR-006(7つの列に変わった) |
| E16 | `e2e/my-notebook-actions.spec.ts`(039) | 360px で6つが1行(縦の中心の差が4px以内) | 7つになり1行に収まらないときは折り返してよい。はみ出し・重なり・横スクロールがないことを確かめる。200% 文字・キーボードの順(コメントの次に「みんなの日記」)・名前の吹き出しも7つに合わせた | FR-006(収まらないときは折り返してよい。039 FR-004 と同じ考え方) |
| E17 | `e2e/toolbar.spec.ts`(未読の件数)・`e2e/diary-author-icon.spec.ts`・`e2e/diary-card-reactions.spec.ts`・`e2e/performance.spec.ts`・`e2e/notebook-look.spec.ts`・`e2e/notebook.spec.ts` | 閲覧画面を開くと既読になる。日付の画面に「みんなの日記」の欄がある(見出し h2) | 既読は「いいね」・コメントのページを開いたとき。「みんなの日記」は `/friends` のページ(見出しは h1) | FR-010・FR-017・FR-018(E7・E10 の実施分) |

### E1 の照合表(T041。`reactions-panel.test.tsx` の各テスト → 移し先)

`reactions-panel.test.tsx` の28件を、削除の前に1件ずつ移し先と照合した。移し先のない確認はない。LikeButton の見える内容(記号だけ)に変えたのは 042 FR-024b による仕様変更で、件数の確認は列の `LikeLink`(`.like-link__count`)で行う。

| 元のテスト(`describe` › `it`) | 移し先 |
|---|---|
| likes › shows a loading message, then the like button and the list with nicknames and avatars | `likes-page.test.tsx` › lists the people who liked…(一覧・アバター)、toggles with the keyboard…(ボタンの名前)、`diary-subpage.test.tsx` › shows a loading message… |
| likes › does not show the like button on your own diary (US2-10) | `diary-subpage.test.tsx` › puts the 7 icons in order…(本人の日記に「いいね」のボタンがない)、`diary-view.test.tsx` › shows the 7 icons of your own diary… |
| likes › says there are no likes yet, without any number | `likes-page.test.tsx` › says there are no likes yet… |
| likes › shows an error instead of "no likes yet" when loading fails | `likes-page.test.tsx` › shows an error with a retry button… |
| likes › reloads when the retry button is pressed | 同上(再読み込みで2回目の要求) |
| likes › presses the button, then switches the display to the response and reloads the list | `likes-page.test.tsx` › toggles with the keyboard, changes the count… |
| likes › keeps the display and shows an error when the toggle fails | `likes-page.test.tsx` › keeps the display and shows an error when the toggle fails |
| likes › can toggle with the keyboard | `likes-page.test.tsx` › toggles with the keyboard… |
| likes › never shows a handle or an email address | `likes-page.test.tsx` › lists the people who liked…(`@|bobby` を含まない) |
| owner and load failures › shows both the likes and the comments on the owner's screen | `likes-page.test.tsx`(一覧)、`comments-page.test.tsx` › shows the comments, the writing field and the owner's note(注意書き)、`diary-subpage.test.tsx`(本人の列) |
| owner and load failures › … when loading %s fails(いいね・コメント・両方) | `likes-page.test.tsx`・`comments-page.test.tsx` の各 shows an error with a retry button(各ページは独立に失敗する) |
| owner and load failures › loads both again with the retry button | 同上(各ページの再読み込み) |
| owner and load failures › switches to the error when reloading the comments fails after a post | `comments-page.test.tsx` › switches to the error when reloading the comments fails after a post |
| owner and load failures › never shows a handle or an email address | `comments-page.test.tsx` › shows the comments…(`@|bobby|alice` を含まない) |
| marks as read › sends the ids of the shown likes and comments once, then checks the mark again | `use-mark-reactions-read.test.tsx` › sends only the ids it has not sent yet…、`likes-page.test.tsx` › sends only the ids of the shown likes…、`comments-page.test.tsx` › sends only the ids of the shown comments… |
| marks as read › splits more than 1000 shown ids | `use-mark-reactions-read.test.tsx` › splits more than 1000 ids |
| marks as read › sends only the newly shown ids when もっと見る | `comments-page.test.tsx` › …only the new ones after もっと見る |
| marks as read › does not send anything when there are no reactions | `use-mark-reactions-read.test.tsx` › sends nothing for an empty report |
| marks as read › never sends it for a follower's screen | `use-mark-reactions-read.test.tsx` › sends nothing when it is not enabled、`likes-page.test.tsx`・`comments-page.test.tsx` の他人の日記 |
| marks as read › shows an error without changing the display when marking as read fails | `likes-page.test.tsx`・`comments-page.test.tsx` › shows an error without changing the display when marking as read fails、`use-mark-reactions-read.test.tsx` › reports a failure through error… |
| like button symbol › shows the number of listed likes, without the diary in the name | `diary-subpage.test.tsx`(名前に日記を含まない)、`card-reactions.test.tsx` › leaves the target out of every name with withTarget false |
| like button symbol › shows the count of the response right after success, then follows the reloaded list | `likes-page.test.tsx` › toggles with the keyboard, changes the count in the icons from the response and reloads the list |
| like button symbol › keeps the symbol and the count when the toggle fails | `likes-page.test.tsx` › keeps the display and shows an error when the toggle fails(記号と件数の維持) |
| like button symbol › adds neither a button nor a count to the owner's screen | `diary-subpage.test.tsx`(本人の列に「いいね」のボタンなし)、`diary-view.test.tsx` › …7 icons of your own diary |
| overtaken › keeps the latest state, count and people when the older reload arrives last | `likes-page.test.tsx` › ignores a likes reload that was overtaken › keeps the latest state… |
| overtaken › does not switch to the error view when the older reload fails last | `likes-page.test.tsx` › … does not switch to the error view when the older reload fails last |

変えないこと: 011 の権限・文字数・回数制限・ブロックのサーバーのテスト(`reactions-access`・`comments`・`likes`・`reactions-blocks`・`reactions-unread`)、013 の範囲のテスト(`feed-date`・`calendar-following`)、032・039 の4つの操作の振る舞いのテストは、期待を変えずに通す。
