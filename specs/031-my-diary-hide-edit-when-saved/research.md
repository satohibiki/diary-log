# Research: 自分のノートで、今日の日記を保存済みなら「今日の日記を編集」のページを置かない

spec に [NEEDS CLARIFICATION] はない。以下は、029 の実装(`apps/web/src/features/notebook/`)を読んだうえでの設計上の決定である。

## §1 今日のページを置く条件を1か所にする

- **Decision**: `notebook-state.ts` に `todayPageIn(items, newerEnd, todayDate)` を置き、「`todayDate` があり、新しい側の端を確認でき、最後の日記の日付が `todayDate` でない」ときだけ真にする。`hasTodayPage(s)` は `todayPageIn(s.items, s.newer === 'end', s.todayDate)`、`openIndex()` は `todayPageIn(items, !hasNewer, todayDate)` を使う。ただし `todayWritten`(保存できたが読み直せなかった)のときは、`items` に今日の日記がまだないため、条件は自然に真のまま(§5)。
- **Rationale**: 029 では `backIndex`・`sheetAt`・`canFlip`・`jump`・`jumpLoaded`・`turnLayers` がすべて `hasTodayPage()` から導かれている。条件を1つ足すだけで、今日の日記があるときは今日のページのない並び(027・028)になり、めくり・裏表紙へ・先読みのコードは変えなくてよい(憲章 VI)。029 では `openIndex()` が同じ条件(`todayDate !== null && !hasNewer`)を別に書いていたため、ここで1か所にまとめる(憲章 VII)。
- **Alternatives considered**:
  - `Notebook.tsx` で `todayMode() === 'edit'` のときに `TodayPage` を描かない: 位置(`backIndex`)は今日のページの分だけ残り、空の位置ができる。却下。
  - 状態に「今日の日記がある」フラグを持つ: `items` から導けるものを二重に持つことになる(憲章 VII)。却下。
- **最後の日記が今日より後(端末の日付の遅れ、`clock-behind`)**: 029 のまま今日のページ(理由の表示)を置く。最後の日記が今日でないため、条件は真のまま。

## §2 編集の分岐と、それだけが使っていたものを消す

- **Decision**: `todayMode()` の戻り値を `'new' | 'saved' | 'clock-behind' | null` にする(`edit` を削除、`saved` を追加。§5)。`TodayPage` の `DiaryForm` の `target` は `{ kind: 'new', date, fixedDate: true }` だけ。次を削除する:
  - `TodayPage` の `version`(保存のたびに `DiaryForm` を作り直して保存済みの内容を読み直す)・`saveHadFocusRef`・`saved`(「保存しました」。§4 で Notebook へ移す)
  - `DiaryForm` の `focusSaveWhenReady`・`onEdit`(呼び出し元は `TodayPage` だけで、どちらも編集の今日のページのために足したもの)
  - `todaySaved()` の置き換えの分岐、`todayAnnouncement()` の編集の文
- **Rationale**: 保存に成功すると今日のページはなくなる(§3)ため、同じ部品を作り直して続けて入力させる仕組みは要らない。使われないコードを残さない(憲章 VI)。`DiaryForm` の新規・編集の振る舞い(記入画面・編集画面)は変えないため、`diary-editor.test.tsx` は変えずに通る。
- **Alternatives considered**: `focusSaveWhenReady`・`onEdit` を残す: 呼び出し元がなくなり、テストもできない。却下。

## §3 新しく書いて保存したあとの並びと位置

- **Decision**: 029 と同じく、保存の成功のあと既存の `GET /users/<me>/notebook?date=<今日>&limit=1` で今日の日記を読み直し、`todaySaved(s, item)` で `items` の最後に加える。**`index` は変えない**。
  - 今日のページを表示していた(`index = items.length`)→ その位置が今日の日記のページになる。裏表紙は `items.length + 1` のまま(位置は同じ)。
  - 離れていた(監査 M1)→ 日記のページ・表紙ならそのまま。裏表紙(`index = items.length + 1`)なら、加わったあとも `backIndex = items.length(新)` と同じ値で裏表紙のまま。
  - `turn`・`seq` は変えないので、めくりの動きは出ない(FR-004)。
  - 表示中が今日のページだったときは、029 と同じく URL を書き直す。`positionOf()` が `{ kind: 'date', date: <今日> }` を返すので、URL は `?date=<今日>`(`replace`)になる(FR-004)。
- **Rationale**: 029 の `index + 1` は「今日のページが後ろに残る」ための補正だった。今日のページがなくなるので、補正をなくすだけで全ての位置が正しく残る。
- **Alternatives considered**: 読み直さず、保存の応答から日記のページを作る: いいね・コメントの件数・お気に入りなどがノートの応答と同じ形にならない。029 research §6 のとおり、読み直しを残す。

## §4 「保存しました」とフォーカス

- **Decision**:
  - 「保存しました」は `Notebook` の state(`todayNotice`)にし、矢印の行の下(`awayError` と同じ場所)の `role="status"` に出す。表示中が今日のページで読み直しに成功したときだけ立て、めくる・表紙へ・裏表紙へ・開き直すときに消す。離れていたとき(監査 M1)は 029 と同じく出さない。
  - 読み直しに成功したときに、フォーカスが今日のページの中にあった、または `body` に落ちていたら、反映のあとに「次のページ」(その次の裏表紙へ進める)へ移す。
  - 読み上げ(`aria-live`)は、位置の文が「2026年1月5日(月)のページ」に変わる(既存の規則のまま)。
- **Rationale**: 保存に成功すると `TodayPage` が外れ、その中の `role="status"` とフォーカスのある「保存する」も消える。フォーカスを body に落とさない(Web プラットフォーム要件)。028 の「押したボタンが使えなくなったら反対側の矢印へ」と同じ考え方で、矢印の行へ移す。日記のページの中の要素(リンク・いいね)へ移すと、日記ごとに要素が違い、決め打ちになる。
- **Alternatives considered**: 日記のページの紙に `tabIndex=-1` を足してフォーカスする: 既存の日記のページの部品を変えることになる(025 FR-009、FR-007 の「変えない」に近い部品)。却下。

## §5 保存できたが読み直せなかったとき

- **Decision**: 029 の `todayWritten()`(`todayWritten: true`)を残し、`todayMode()` は `saved` を返す。`TodayPage` は `saved` のとき入力欄を描かず、見出し「今日のページ」、「保存しました。ノートのページを更新できませんでした」と「再試行」だけを出す(029 の文と同じ)。「再試行」で読み直せたら §3 と同じく今日の日記のページに置き換える。読み上げは「今日のページ。今日の日記は保存しました」。
- **Rationale**: 保存は成功しているので、もう一度新しく書かせると `diary-exists` になる。編集の入力欄に変えることは FR-004 で禁じられている。失敗を隠さず(憲章 VIII)、やり直す手段を残す。
- **Alternatives considered**: 今日のページを消して裏表紙を詰める: 今日の日記のページを描けず、保存した内容がノートのどこにもない状態を成功に見せることになる。却下。

## §6 `?page=today` を、今日の日記の保存後に開いたとき

- **Decision**: `openIndex({ kind: 'today' }, …)` は、`todayPageIn()` が真なら `items.length`(今日のページ)、偽なら `items.length - 1`(今日の日記のページ)を返す。開く効果で、URL の指定が `today` で、開いた位置が今日のページでないときは、029 の保存後と同じ仕組み(`interactedRef` と `urlWriteTick`)で `?date=<今日>` を `replace` で書く。自分で書いた URL なので、`ownWritesRef` により開き直さない。
- **Rationale**: 再読み込み・「戻る」「進む」・ブックマークのどれでも同じ表示になり、`replace` なので「戻る」で `?page=today` に戻り続けない(FR-005)。他人のノート・不正な値の検証は 029 FR-018 のまま、要求の前に行う。
- **Alternatives considered**: `?page=today` のまま今日の日記のページを表示する: URL と表示がずれ、共有・再読み込みで意味が変わる。却下。

## §7 表示中に別の端末で今日の日記が保存されたとき(FR-011)

- **Decision**: 変更しない。今日のページを表示している間、新しい側は `end` なので読み込みは起きず、`items` は変わらない。保存は `POST` の `diary-exists` で失敗し、029 と同じく入力を残して編集画面への案内を出す。開き直すと §1 により今日のページは出ない。
- **Rationale**: 表示中に入力欄を消さない(憲章 IV)。

## §8 依存・ADR

- 依存の追加なし。サーバー・API・DDL・共有の型・保存形式・エクスポートの変更なし。
- ADR は不要(技術スタック・保存形式・セキュリティに関わる新しい判断・憲章からの逸脱がない)。

## §9 既存テストへの影響の洗い出し

- `apps/web/tests/` と `e2e/` で `今日の日記を編集`・`todayMode`・`todaySaved`・`editHeading` を使う箇所を洗い、plan.md「既存テストの変更」の表にまとめた。
- 029 以外の E2E(`my-notebook.spec.ts` など)は、seed の日記の日付がテストを実行する日でないため、自分のノートは今日のページ(新規)で開く。今日の日記を持つ状態を作らないので、本変更の影響を受けない。
