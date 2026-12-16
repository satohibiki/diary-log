# Research: 閲覧画面の「お気に入り」「編集」「削除」「共有」をアイコンにして横一列に並べる

spec に [NEEDS CLARIFICATION] はない。以下は、既存の実装(`apps/web/src/features/diary/DiaryView.tsx`・`FavoriteToggle.tsx`、`apps/web/src/components/Layout.tsx`・`icons.tsx`、`apps/web/src/styles.css`)と 014 の research.md §7・§8 を読んだうえでの設計上の決定である。

## §1 4つの操作の列と、公開中の注記の配置(FR-005、FR-012)

- **Decision**: `FavoriteToggle.tsx` を `DiaryActions.tsx` に置き換え、`DiaryActions` を「閲覧画面の操作の列」の部品にする。`DiaryActions` は 010 のお気に入りの知識(切り替えの送信・送信後のフォーカスの戻し・公開中の注記・失敗の表示)をそのまま持ち、編集・削除・共有の3つは `children` として星の後ろに受け取る。

  ```text
  <div class="diary-actions">                 … 列と注記・失敗の入れ物
    <div class="diary-actions__row">          … 横一列(flex、折り返さない)
      <button 星 aria-pressed aria-describedby=注記の id>   … DiaryActions が描く
      {children}: <Link ペン> <button ごみ箱> <button 共有>  … DiaryView が渡す
    </div>
    <p id=注記の id class="diary-actions__note">公開中は、…</p>   … 公開中だけ
    <ErrorMessage お気に入りの失敗 />
  </div>
  ```

  - 注記は列の**下**に置き、お気に入りのボタンの `aria-describedby` で今と同じく結び付ける(`useId()` の id)。`aria-describedby` は DOM の位置に依存しないため、列の外に置いても読み上げの結び付きは保たれる。
  - お気に入りの失敗(`role="alert"`)も列の下に置く。列の中に置くと横一列が崩れる。
  - 削除の失敗(`remove.error`)は今と同じ位置(`DiaryView` の共有のダイアログの後ろ)のまま変えない。
  - DOM の順(= Tab の順・読み上げの順)は「星 → ペン → ごみ箱 → 共有 → 注記」で、見た目の順と一致する(WCAG 1.3.2、FR-005)。
- **Rationale**:
  - 010 の知識(注記を出す条件・文言・`aria-describedby`・送信中の無効化・フォーカスの戻し・失敗の表示)を1つの部品に残せる(憲章 VII)。
  - 削除(確認と画面の移動)と共有(ダイアログの開閉とフォーカスの戻し)の処理は `DiaryView` に残り、振る舞いのコードを動かさない(FR-014、憲章 VI)。
  - 既存の単体テスト(`favorite-toggle.test.tsx`)の確認内容(名前・`aria-pressed`・注記の結び付き・失敗の表示)をほぼそのまま使える。
- **Alternatives considered**:
  - `FavoriteToggle` を今の形(ボタン・注記・失敗を1つの `div` で描く)のまま、その後ろに `.diary-actions` を置き、CSS(`display: contents` と `order`)で注記を下へ移す: 見た目の順と DOM の順がずれ(WCAG 1.3.2)、`display: contents` は一部のブラウザーで読み上げの不具合の歴史がある。却下。
  - お気に入りの処理を `useFavoriteToggle()` のフックと、ボタン・注記の部品に分け、`DiaryView` で組み立てる: 部品の数が増え、010 の知識が3か所に散る。却下(憲章 VI・VII)。
  - `FavoriteToggle` の名前のまま `children` を受け取る: 部品が列全体を描くのに名前が「お気に入りの切り替え」のままになり、読み手を誤らせる。名前を `DiaryActions` に改める。

## §2 アイコンの描き方と、追加するアイコン(FR-002、FR-003、FR-011、FR-016)

- **Decision**: 014 research.md §7 と同じく、`apps/web/src/components/icons.tsx` のインライン SVG(`viewBox 0 0 24 24`、`stroke="currentColor"`、`stroke-width` 2、`aria-hidden="true"`、`focusable="false"`)を使う。
  - **星**: 既存の `StarIcon` に任意の引数 `filled` を加え、`Icon` の `fill` を `filled ? 'currentColor' : 'none'` にする。登録済み=塗りつぶし、未登録=線だけ。形(塗りの有無)で区別し、色に頼らない(WCAG 1.4.1)。ヘッダーの星(引数なし)は今のまま線だけ。
  - **ペン**: 既存の `PenIcon` をそのまま使う(ヘッダーの「書く」と同じ絵柄。spec Clarifications で許容)。
  - **ごみ箱**: `TrashIcon` を新しく描く(ふた・取っ手・本体・縦線2本)。
  - **共有**: `ShareIcon` を新しく描く(上が開いた箱と、箱から上向きの矢印)。
  - 4つとも同じ `Icon` の枠(24px、線の太さ 2)を使い、大きさ・線をそろえる(FR-002)。
- **Rationale**: アイコンは JavaScript のバンドルに含まれ、同じ配信元から届く。外部への通信・CSP の変更・`style` 属性はない(FR-016、憲章 I・III)。`currentColor` で文字色・ダークモード・強制カラーに追従する。依存を増やさない(憲章 VI)。
- **共通化の判断(憲章 VII)**: 線画の枠(`Icon`)と星・ペンの図形は「このアプリのアイコンの描き方」という同じ知識なので、既存の部品を使う。閲覧画面の見出しの `FavoriteStar`(文字の ★、`role="img"`)は意味のある画像で役割が違うため、014 と同じく共通化しない。
- **Alternatives considered**:
  - 星を塗りつぶし用と線用の2つの部品にする: 同じ図形を2回書くことになる(憲章 VII)。却下。
  - 今の文字の記号(☆ / ★)をそのまま使う: 端末のフォントで大きさ・線がそろわず、他の3つ(SVG)と見た目がそろわない(FR-002)。却下。
  - アイコン集のライブラリ: 014 §7 と同じ理由で却下。

## §3 名前の吹き出しと、Esc で消す処理の再利用(FR-008、FR-009)

- **Decision**: 014 research.md §8 の仕組みをそのまま使う。
  - 4つの操作に、ヘッダーと同じ class `icon-link` を付け、中にアイコンと `<span class="icon-link__name">名前</span>` を置く。名前は DOM の文字なので、読み上げの名前と見える名前が一致する(WCAG 2.5.3)。`title`・`aria-label` は使わない。
  - 吹き出しの表示(`:hover`・`:focus-visible` のときだけ見せる、子要素なのでマウスを吹き出しへ動かしても消えない)は、`styles.css` の既存の `.icon-link__name` の規則をそのまま使う。
  - Esc で消す処理は、`Layout.tsx` の中の `useDismissibleNames()` を `apps/web/src/components/use-dismissible-names.ts` へ移して export し、`Layout` と `DiaryActions` の両方で使う。編集・削除・共有は `DiaryView` が `children` として描くため、`DiaryActions` はハンドラーを4つの操作に個別に付けるのではなく、**列の入れ物(`.diary-actions__row`)にイベントの委譲で付ける**(§3.1)。
- **Rationale**: 「アイコンだけの操作の名前を、どう見せ、どう消せるようにするか」は 014 FR-007a と同じ知識であり、1か所で定義する(憲章 VII、spec Assumptions「014 のヘッダーのアイコンにそろえる」)。
- **Alternatives considered**:
  - 閲覧画面用に別の class と CSS を書く: 同じ規則の重複。却下。
  - `title` 属性: キーボードのフォーカス・タッチでは出ない(014 §8 と同じ)。却下。

### §3.1 Esc の処理を列に付ける方法

- **Decision**: `useDismissibleNames()` の戻り値を、要素ごとではなく**入れ物に付けても動く**形に改める。
  - `onMouseOver`(バブリングする)で、`event.target` から最も近い `.icon-link` を `hoveredRef` に記録する。
  - `onMouseOut` で、離れた先(`relatedTarget`)がその `.icon-link` の外なら記録を消し、`data-name-dismissed` を外す。
  - `onBlur` は React の `onBlur`(フォーカスの外れはバブリングする)で、`event.target` の `.icon-link` から `data-name-dismissed` を外す。
  - Esc の受け方(`document` の `keydown`、ホバー中とフォーカス中の `.icon-link` に `data-name-dismissed` を付ける)は今のまま。
  - `Layout` はこれまでどおり各リンクに付けても、`<ul>` に付けてもよい。014 の既存テスト(`app-shell.test.tsx` の Esc の2件)を変えずに通すことを条件にする。
- **Rationale**: `DiaryActions` の `children`(編集・削除・共有)に個別のハンドラーを渡さずに済み、`DiaryView` は列の中身だけを書けばよい。014 の Esc の受け方・消える条件(ホバーが外れる・フォーカスが外れる)は変わらない。
- **Alternatives considered**:
  - `DiaryView` でも `useDismissibleNames()` を呼び、3つに個別に付ける: 同じフックの呼び出しが列の部品の内と外に分かれる。却下。
  - `document.querySelector('.icon-link:hover')` で Esc のときにホバー中の要素を探す: jsdom が `:hover` を扱えず、単体テストで確かめられない。却下。

## §4 列の大きさ・間隔・吹き出しの位置(FR-005〜FR-007、Edge Cases)

- **Decision**:
  - 各操作は `.icon-link` の 44px × 44px(014 と同じ)。アイコンは 24px。
  - 列は `display: flex; flex-wrap: nowrap; gap: 0.5rem; justify-content: flex-start`(左寄せ)。間隔 0.5rem で、隣の押せる範囲と重ならない(FR-006)。
  - 幅は 44px × 4 + 0.5rem × 3。360px 幅(本文の幅 328px)で 200px、ルートの文字の大きさ 200%(E2E の 014 と同じ測り方)でも 224px で、1行に収まる(FR-007)。
  - 吹き出しは、閲覧画面では**左端にそろえる**(`inset-inline-start: 0; inset-inline-end: auto`。最後のアイコンを除く。下記)。ヘッダーは右端に寄っているため右端そろえだったが、閲覧画面の列は左端に寄っているため、右端そろえでは先頭の「お気に入り」の吹き出しが画面の左へはみ出す。ただし、全部を左端そろえにすると、最も右の「共有する」の吹き出しは、200%・360px 幅で右へ 6px はみ出すことが実測で分かった(実装中の E2E。当初の「左端そろえで共有も収まる」は誤り)。そのため、**最後のアイコン(共有)だけは既存の右端そろえのまま**にし、最後以外を左端そろえにする(`.diary-actions .icon-link:not(:last-child):is(:hover, :focus-visible):not([data-name-dismissed]) .icon-link__name`。詳細度は表示の規則より高くする)。共有の吹き出しは右端そろえで左へ伸び、360px 幅の内側に収まる(Edge Cases)。
  - ボタン(`button.icon-link`)は、既存の `button` の枠・余白・背景を打ち消す(`padding: 0; border-inline: 0; border-radius: 0; background: none`)。`.icon-link` の上下の透明な線(現在の画面の下線の分)は残し、4つの高さをそろえる。
  - 色はヘッダーと同じ `var(--muted)`。お気に入りの登録済みは形(塗りつぶし)で示し、色は変えない(FR-011)。
  - 送信中(`:disabled`)は既存の `button:disabled`(`opacity: 0.6`、`cursor: not-allowed`)で見て分かる。強制カラーのモードでは `color: GrayText` にする(Edge Cases)。
- **Rationale**: 014 の大きさの目安(44px)と、既存の E2E の測り方(360px、ルートの文字 200%)にそろえる。
- **Alternatives considered**: 列の間隔を 1rem(今の `.diary-actions`): 200% で 272px と収まるが、0.5rem で十分離れており、吹き出しの余地を残すため 0.5rem にする。

## §5 SC-002(縦の長さが短くなる)の確かめ方

- **Decision**: E2E で、360px 幅の閲覧画面の4つの操作の中心の高さがすべて同じ(1行)で、列(`.diary-actions__row`)の高さが 60px 以下であることを確かめる。変更前の「お気に入りの行 + 注記 + 編集・削除・共有の行」との比較は quickstart.md の手動確認で行う。
- **Rationale**: 変更前の値はテストの中に持てないため、1行であることと列の高さの上限で代える。

## §6 既存のテストへの影響(FR-008)

- 名前(「お気に入り」「編集する」「削除する」「共有する」)と役割(ボタン・リンク)は変えないため、`getByRole(..., { name })` で探す既存の E2E・単体テストはそのまま通る。
- 変えるもの:
  - `apps/web/tests/favorite-toggle.test.tsx`: 部品の名前の変更(`FavoriteToggle` → `DiaryActions`)と、ボタンの中身(`☆ お気に入り` の文字 → 星の SVG と名前の文字)の確認。
  - `e2e/diary-favorites.spec.ts:77`: お気に入りの失敗を探す入れ物の class(`.favorite-toggle` → `.diary-actions`)。
- 詳細は plan.md「既存テストの変更」。

## §7 依存関係・保存形式・ADR

- 新しい依存なし(実行時・開発時とも)。脆弱性の確認の対象は増えない。
- サーバー・API・DDL・共有の型・保存形式・エクスポートの変更なし。
- 新しい技術・依存の選定、保存形式、セキュリティの設計判断、憲章からの逸脱はないため、**ADR は作らない**。
