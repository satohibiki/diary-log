# 画面の約束: お気に入り

既存の画面(001・008 の閲覧画面、カレンダー、みんなの日記、ユーザーページ)からの差分を記す。文言は日本語で、ここに書いたものを使う。

## 共通メニュー(`components/Layout.tsx`)

- ログイン後のメニューに「お気に入り」(`/favorites`)を加える。位置は「カレンダー」の次。
- 現在の画面のとき `aria-current="page"`(既存の `NavLink` の動作)。
- 360px で横スクロールが発生しない(既存のメニューの折り返しに従う)。

## 星マーク `FavoriteStar`(表示専用、新規)

- `favorite === true` の日記にだけ表示する。`false` のときは何も描画しない(空の要素も置かない)。
- 構造: `<span className="favorite-star" role="img" aria-label="お気に入り">★</span>`
- 置き場所: `DiaryCard` の見出し(`diary-page__heading`)の日付の隣。これにより、みんなの日記・ユーザーページ・閲覧画面・お気に入り画面のすべてで、本人・フォロワーの区別なく同じ表示になる(FR-006、FR-013)。
- 色だけに頼らない(記号 `★` と読み上げのラベル)。クリックできない(操作を持たない。US4-3)。

## 切り替えボタン `FavoriteToggle`(本人の閲覧画面のみ、新規)

- 表示条件: `diary.author.handle === me.handle`(既存の「編集する」「削除する」「共有する」と同じ条件)。他人の日記では描画しない(FR-003a)。
- 構造: `<button type="button" aria-pressed={favorite}>`
  - `favorite === false`: 「☆ お気に入りに登録」
  - `favorite === true`: 「★ お気に入り」
  - 記号は `aria-hidden="true"`、読み上げはボタンの名前「お気に入り」と押下状態(押されている / 押されていない)で伝える
- 操作:
  - 押すと `PUT /api/v1/me/diaries/:date/favorite` に `{ favorite: !favorite }` を送る。確認は挟まない(FR-002)。
  - 送信中は `disabled`(二重送信の防止)。
  - **成功の応答を受けてから** 表示を応答の `favorite` に変える。失敗(通信の切断・5xx・401 など)では表示を変えず、既存の `ErrorMessage` で失敗を示す(US1-5、FR-015、憲章 VIII)。接続がない場合は既存の文言(接続が必要)を使う。
  - `DiaryCard` の星マークも同じ状態(閲覧画面が持つ `diary` の `favorite` を更新する)に合わせる。
- 公開中の注意書き(FR-013b): `me.visibility === 'public'` のとき、ボタンの直後に次の文を表示し、ボタンの `aria-describedby` で結ぶ。
  - 「公開中は、承認済みのフォロワーにもお気に入りの星マークが表示されます。」
  - 非公開のときは表示しない。
- Tab で到達でき、Enter / Space で切り替えられる(ボタンの標準の動作。FR-003)。

## お気に入り画面 `FavoritesPage`(`/favorites`、新規)

- 見出し: 「お気に入り」(`h1`)
- 本体: `DiaryList` を `path="/me/favorites"` で使う。各日記は `DiaryCard`(保存されたスタイルの見た目)で、日付の新しい順。「もっと見る」で続きを読み込む(既存)。
- 日記を開く: 既存の `DiaryList` の項目には閲覧画面へのリンクがないため、`DiaryList` に任意の prop `linkToView`(既定 `false`)を加える。`true` のとき、各 `DiaryCard` の直後に `<Link to="/users/<handle>/diaries/<日付>">この日記を開く</Link>`(`aria-label`「<◯年◯月◯日>の日記を開く」)を置く。お気に入り画面だけが `true` にし、みんなの日記・ユーザーページの表示は変えない(FR-005、US2-2)。
- 空のとき: 「お気に入りの日記はまだありません。日記を開いて「お気に入りに登録」を押すと、ここに表示されます。」
- 読み込みの失敗: 既存の `ErrorMessage` を表示し、空の文言は表示しない(US2-7)。
- 未ログイン: 既存の `RequireAuth` でログイン画面へ(US2-6)。
- 解除してから戻ったときは、画面を開くたびに読み込み直すため表示されない(US2-4)。

## カレンダー(`features/calendar/CalendarPage.tsx`)

- `GET /me/diaries?month=` の `favoriteDates` を読む。
- 日記がありお気に入りの日(`favoriteDates` に含まれる日)のリンクに、日付の数字に加えて `★`(`aria-hidden="true"`)を表示し、クラス `favorite` を加える。「日記がある日」の表示(`has-diary`)は残す(置き換えない。FR-006)。
- `aria-label`: 「<既存のラベル> 絵日記あり お気に入り」(既存の「絵日記あり」の後ろに「お気に入り」を加える)。
- 選ぶと、その日の日記の閲覧画面を開く(既存)。
- 360px で、星マークがあっても日付が読め、横スクロールが発生しない(SC-006)。星は日付の数字の右上に小さく置き、セルの幅を広げない。
- 月の移動で、その月の `favoriteDates` を読み込み直す(既存の読み込みに含まれる)。

## 共有ダイアログ(006)

- 変更なし。共有の画像・テキストに星マークや印を含めない(`ShareFields` に `favorite?: never`)。

## 端末での保持

- 印を localStorage・IndexedDB・書きかけに保存しない。
