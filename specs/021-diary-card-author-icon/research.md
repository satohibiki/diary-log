# Research: 日記の見出しに書き手のプロフィール画像を表示

## §1 アイコンの取得経路と閲覧の範囲

- **Decision**: 既存の `GET /api/v1/users/:handle/avatar`(`apps/server/src/profile/avatar.ts`)をそのまま使う。サーバーのコード・API の契約は変えない。登録の有無は、日記の応答の `author.hasAvatar`(`summaryOf`、`apps/server/src/diaries/routes.ts`)で判断する。
- **Rationale**:
  - 6つの対象画面の応答(`GET /users/:handle/diaries/:date`、`GET /feed`、`GET /users/:handle/diaries`、`GET /me/favorites`、`GET /me/reactions/unread`)は、どれも `summaryOf` で作った `author: { handle, nickname, hasAvatar }` を持つ。新しい項目は不要。
  - アイコンのエンドポイントは `canSeeProfile`(本人、またはどちらの向きにもブロックがない)を満たせば返す。日記の閲覧の条件 `viewableOwnerCondition`(本人、または公開・承認済みのフォロー・どちらの向きにもブロックがない)はこれを含む。よって、日記を閲覧できる利用者は必ずアイコンを取得でき、アイコンを見られる人の範囲は広がらない(spec FR-004、憲章 III)。
  - 応答は同じ配信元・`image/webp`・`Cache-Control: no-store`(`apiGuard`)。画像は登録時に長辺 400px にし、埋め込み情報を除去済み(001)。
- **Alternatives considered**:
  - 反応の書き手と同じく、日記に紐づく専用のエンドポイント(`…/diaries/:date/author-avatar`)を作る: 反応の書き手は閲覧者からプロフィールが見えない場合があるため専用の経路が必要だったが、日記の書き手は閲覧できる時点でプロフィールが見えるため不要。エンドポイントが増え、閲覧の判定の重複にもなる(憲章 VI・VII)。
  - 応答に `avatarUrl` を加える: API の契約の変更が要り、`UserSummary` を使う他の応答(フォロー・ブロックの一覧)にも影響する。画面で `handle` から組み立てられるため不要。

## §2 既定のアイコン

- **Decision**: `apps/web/src/components/icons.tsx` に `DefaultAvatarIcon` を加える。人の形(既存の `PersonIcon` と同じ図柄: 頭の円と肩の弧)を円の中に描いた SVG で、`aria-hidden="true"`・`focusable="false"`。大きさ・枠・円形は画像のアイコンと同じ `.avatar.small` に合わせ、`.avatar--default` で背景色と線の色(文字色の `--muted`)を付ける。
- **Rationale**: SVG は JS バンドルの中の要素で、画像の取得自体が発生しない。同じ配信元からの提供(FR-006、憲章 III)を最も単純に満たし、CSP を変えずに済む。014 のアイコンと同じ作り方で、リポジトリで描いた図柄のため権利の問題もない。
- **Alternatives considered**:
  - `apps/web/public/` に画像ファイルを置く: 取得が1回増え、その取得の失敗にもフォールバックが要る。利点がない。
  - サーバーで既定の画像を返す(404 の代わりに既定の画像): API の意味を変え、既存のテスト(未登録で 404)と UserPage・ProfilePage の動作も変わる。スコープ外。
  - CSS の擬似要素や頭文字で表す: 頭文字はニックネームの一部を重複して見せ、spec の「共通の画像」と合わない。

## §3 変更前のアイコンを残さない(FR-010)

- **Decision**: `apps/web/src/lib/avatar.ts` に、画面のメモリの中で増える連番 `nextAvatarVersion()` を置く。日記を読み込むたびに(`DiaryList` はページの読み込みごと、`DiaryView` は閲覧画面の読み込みごと)番号を1つ採り、その読み込みで得た日記の見出しのアイコンの URL を `/api/v1/users/<handle>/avatar?v=<番号>` にする。
- **Rationale**:
  - API の応答は `no-store` で HTTP のキャッシュには残らない。しかし HTML の仕様の「利用可能な画像の一覧(list of available images)」により、ブラウザは同じ文書の中で同じ URL の画像を、キャッシュの指示にかかわらず再利用できる。SPA では文書が続くため、URL が同じだと、プロフィールで変えた後に開いた日記に変更前の画像が出うる。プロフィール画面はすでに `?v=` を付けて同じ問題を避けている。
  - 番号を読み込みごとに変えれば、書き手が本人でも他人でも、読み込みの後の取得は必ずサーバーに届く。`hasAvatar` も読み込みのたびにサーバーの応答から得るため、削除の後は既定のアイコンになる。
  - 同じ読み込みの中では同じ書き手の URL が一致するため、取得は書き手ごとに1回で済む(T10)。
  - 「もっと見る」で読み込んだページは新しい番号を使う。そのため同じ一覧の中で同じ書き手の URL が2種類になることがあるが、表示中の部分は自動更新しない(FR-010)という規則のとおりで、問題はない。
- **Alternatives considered**:
  - サーバーが画像の版(更新日時、または暗号文のハッシュ)を `UserSummary` に返す: 版が変わらない限り再取得しないため取得が減るが、API と応答の型の変更が要り、更新日時はプロフィールを更新した時刻を閲覧者に渡すことになる(憲章 III)。現状の規模(少数の利用者、長辺 400px)では取得の削減の利点が小さい(憲章 VI)。
  - 日記ごと(カードごと)に番号を採る: 同じ書き手の日記が50件並ぶと取得が50回になる。
  - 番号をプロフィール画面の変更のときだけ増やす(本人用): 他人がアイコンを変えた場合に効かない。

## §4 読み込みの失敗(FR-009)

- **Decision**: `AuthorIcon` は `<img>` の `onError` で、失敗した URL を状態に記録し、その URL のときは既定のアイコンを描く(`img` 要素は描かない)。新しい URL(次の読み込み)では再び画像を試す。`console`・記録・通知は行わない。
- **Rationale**: spec FR-009 がフォールバック(既定のアイコン)と通知の不要を定めているため、憲章 VIII に沿う。`img` を残したまま隠すのではなく既定のアイコンに置き換えるため、壊れた画像の印も代替テキストも出ない。失敗した URL を記録する方式なら、URL の変化に合わせた状態の消去(effect)が要らない。
- **Alternatives considered**: CSS で壊れた画像を隠す: ブラウザごとに表示が違い、代替テキストが出ることがある。既定のアイコンも出ない。

## §5 大きさと配置(FR-007)

- **Decision**: 画像・既定のアイコンとも `.avatar.small`(2.5rem 四方、円形、`object-fit: cover`、既存の枠)を使う。見出しでは、アイコンと名前を `<p className="diary-page__author">` にまとめ、`display: inline-flex; align-items: center; gap: 0.5rem; min-width: 0;` とし、名前には `overflow-wrap: anywhere` を付ける。見出し全体の `flex-wrap: wrap` は既存のまま。
- **Rationale**: 反応の書き手のアイコン(011)と同じ大きさにそろえる(spec の Clarifications)。画像は登録時に長辺 400px にしてあり、`object-fit: cover` で縦横比を保ち中央を基準に切り抜く。アイコンと名前をまとめることで、狭い画面で見出しが折り返してもアイコンと名前が離れず、長い名前は名前の中で改行されて横スクロールにならない(SC-007)。
- **Alternatives considered**: アイコンを見出しの独立した要素にする: 折り返しでアイコンだけが前の行に残ることがある。より小さい寸法(1.5rem など)にする: 反応の書き手のアイコンとそろわない。

## §6 DRY の確認(憲章 VII)

- アイコンの URL のパス(`/api/v1/users/<handle>/avatar`)は現在 `UserPage.tsx`・`ProfilePage.tsx` に直接書かれている。本機能で3箇所目になるため、`lib/avatar.ts` の `avatarPath(handle)` にまとめ、既存の2箇所も同じ関数で組み立てる。生成される URL は同じで、2画面の動作は変わらない(`UserPage` に番号を付けることや既定のアイコンを出すことは、spec のスコープ外のため行わない)。
- 反応の書き手の `Author`(`features/reactions/Author.tsx`)は、URL をサーバーから受け取り(反応ごとの専用の経路)、未登録時は画像を出さない(011 の規則)。取得経路も規則も変更理由も異なるため、`AuthorIcon` と共通化しない。未登録時の扱いの差は spec のスコープ外に記録済み。

## §7 ADR の要否

- **Decision**: ADR を作成しない。
- **Rationale**: 憲章が ADR を求める「技術スタックや実行時依存の選定」「保存形式やデータ構造の決定」「セキュリティに関わる設計判断」「本憲章からの逸脱」のいずれにも当たらない。新しいエンドポイント・保存項目・依存はなく、アイコンを見られる人の範囲も変わらない(§1)。020 の ADR-0019 のような「正規の応答から得られる情報の範囲を広げる」変更もない。

## §8 依存関係

- **Decision**: 追加なし。React の `<img>`・SVG・CSS だけで実現できる。脆弱性の状況の変化もない。

## §9 プライバシーの説明(`/privacy`)

- **Decision**: 変更しない。
- **Rationale**: プロフィール画像を扱うこと(保存・暗号化)はすでに記載されている。日記を読める人は書き手のユーザーページでアイコンを見られるため、提供範囲の説明に変わりはない。spec にも説明の変更の要求はない。
