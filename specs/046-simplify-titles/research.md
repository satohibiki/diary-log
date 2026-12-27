# Research: 画面の見出しを簡素にし、スマートフォンでは小さくする

spec.md の Clarifications で要件上の未決事項はない。ここでは実装の方式を決める。

## §1 「いいね」・コメントの見出しの文言

- **Decision**: `DiarySubpage.tsx` の `TITLES` を `{ likes: 'いいね', comments: 'コメント' }` にし、`<h1>{TITLES[kind]}</h1>` とする。`isOwn`・`fullDate`・ニックネームの組み立てと、それだけに使っていた `useMe`・`formatJapaneseDate` の import を取り除く。
- **Rationale**: FR-001〜FR-003 は本人・他人で同じ固定の文言を求める。分岐が要らなくなる(憲章 VI)。
- **Alternatives considered**: 見出しを画面に出さず読み上げ用の名前にする案 → 要望は「「いいね」と「コメント」のみ」で、見出しは表示する。却下。
- **補足**: コメントのページには、043 のコメントの欄の見出し `<h3>コメント</h3>` がある。h1 と h3 が同じ「コメント」になるが、h3 はコメントの一覧・入力欄のまとまりの見出しで、変更理由が異なる。FR-003 は「ページの中身は変更前と同じ」とし、spec はこの h3 を変更の対象にしていないため変えない。既存テストで `getByRole('heading', { name: 'コメント' })` を使う箇所は、コメントの欄だけを描く単体テスト(`comment-section.test.tsx`)と、0件を確かめる箇所だけで、重複による失敗は起きない(§7 で確認済み)。

## §2 スマートフォンの幅での見出しの大きさ

- **Decision**: `styles.css` の末尾近く(042 の `h1 { overflow-wrap: anywhere; }` の直後)に次の1つの規則を足す。

  ```css
  /* 046: スマートフォンの幅(30rem = 480px 以下。024 と同じ境目)では、ページの見出しをカレンダーの見出しと同じ 1.25rem にする(FR-004〜FR-006) */
  @media (max-width: 30rem) {
    h1 {
      font-size: 1.25rem;
    }
  }
  ```

- **Rationale**:
  - 境目は 024 の `@media (max-width: 30rem)` と同じ値。メディアクエリの `rem` はブラウザーの初期の文字の大きさ(標準 16px)で決まるため、標準で 480px。新しい基準を増やさない(FR-004、憲章 VI)。
  - `1.25rem` は `.calendar-nav h1` と同じ大きさ(FR-005)。`rem` なので文字の大きさの設定(200%)に従い、本文(1rem)より常に大きい(FR-006)。
  - 要素セレクター `h1` は詳細度が最も低く、`.calendar-nav h1`(1.25rem で同じ)などすでに大きさを決めている規則を上書きしない(FR-005 の「すでに決めている見出しは変えない」)。`.visually-hidden` の見出しには影響がない。
  - h1 だけを対象にし、h2・h3 や本文・ボタンは変えない(FR-007)。今の画面で本文の 2 倍で表示されているページの見出しは h1 だけ(各画面の `h1` を `rg '<h1'` で確認: カレンダー・ログイン・アカウント作成・復旧・お気に入り・検索・新しい反応・プロフィール・みんなの日記・フォロー・日付のみんなの日記・日記の編集・データの取り扱い・表紙の編集・「いいね」・コメント)。
- **補足(セキュリティ設定)**: spec US2-1 の例に挙がる「セキュリティ設定」(`/settings/security`)には h1 がなく、最上位の見出しは h2「パスワード、パスキー、メールアドレス」(ブラウザー既定の 1.5em = 24px)である。FR-005 の対象は h1 なので、この画面の見た目は変わらない。h2 まで対象を広げると FR-007・ほかの画面の h2(043 のコメントの欄など)に影響するため、広げない。
- **Alternatives considered**:
  - `clamp()` で幅に応じて連続的に変える → 481px 以上の見た目が変わり FR-004 に反する。却下。
  - 画面ごとにクラスを付けて大きさを決める → 規則が画面の数だけ増える(FR-005・憲章 VII に反する)。却下。
  - カレンダーの見出しの値と CSS 変数で共通化する → カレンダーは PC の幅でも 1.25rem で、本規則はスマートフォンの幅だけ。変更理由が異なるため共通化しない(憲章 VII の「偶然似ているだけ」)。
- **確認**: 見た目のみの調整で TDD の対象外(憲章 V)。ただし SC-002 を E2E で確かめる(360px で計算後の `font-size` が 20px、1280px で 32px。カレンダーは両方で 20px)。

## §3 戻るアイコンの部品

- **Decision**: 新規 `apps/web/src/features/diary/BackLink.tsx`。

  ```tsx
  export function BackLink({ to, name }: { to: string; name: '日記に戻る' | 'この日の画面に戻る' }) {
    const nameHandlers = useDismissibleNames();
    return (
      <p className="back-link-row">
        <Link to={to} className="icon-link back-link" {...nameHandlers}>
          <ArrowLeftIcon />
          <span className="icon-link__name">{name}</span>
        </Link>
      </p>
    );
  }
  ```

  - アイコンは既存の `ArrowLeftIcon`(027 の左向きの山形)。新しいアイコンを描かない。
  - 名前は `.icon-link__name`(読み上げ用に常に持ち、マウス・フォーカスで吹き出しに出す。014・032・042 と同じ)。アクセシブルな名前は「日記に戻る」「この日の画面に戻る」になり、既存テストの `getByRole('link', { name: '日記に戻る' })` はそのまま使える。
  - `useDismissibleNames` で Esc で吹き出しを消せる(WCAG 1.4.13。`CardReactions`・`DiaryActions` と同じ)。
  - `name` は2つの文言の型で受け、呼び出し元での書き間違いを型検査で防ぐ。
- **Rationale**: 3か所で同じ形・大きさ・位置(FR-011、憲章 VII)。既存の仕組みの再利用で、新しい振る舞いを作らない(憲章 VI)。リンクのままなので、ブラウザーの戻る・新しいタブで開く操作は今と同じ(Edge Cases)。
- **Alternatives considered**:
  - `aria-label` だけで名前を付ける → マウス・キーボードで名前を表示する FR-010 を満たさない。却下。
  - `history.back()` のボタンにする → 移動先が「変更前と同じ」(FR-008)でなくなり、直接開いたときに外へ出る。却下。
  - `components/` に汎用の `IconLink` を作る → 今の仕様で使うのは戻るアイコンだけ(憲章 VI)。却下。

## §4 戻るアイコンの見た目

- **Decision**: `styles.css` に次を足す。

  ```css
  /* 046: 戻るアイコンは見出しの上の左端。名前の吹き出しは左端にそろえ、画面の左へはみ出さない(FR-010・FR-011) */
  .back-link-row {
    margin: 0;
  }
  .back-link:is(:hover, :focus-visible):not([data-name-dismissed]) .icon-link__name {
    inset-inline-start: 0;
    inset-inline-end: auto;
  }
  ```

  - 大きさ・色・フォーカス・強制カラーは `.icon-link` の既存の規則(44px × 44px、`--muted`、`currentColor`)に従う。
  - `.icon-link` の既定の吹き出しは右端にそろえる(ヘッダー用)ため、左端に置く戻るアイコンでは左へはみ出す。032 の `.diary-actions .icon-link:not(:last-child)` と同じ打ち消しをする。詳細度は表示の規則(`.icon-link:is(...):not(...) .icon-link__name`)と同じで、後に書くので上書きできる。
  - `p` の既定の上下の余白は、アイコンの高さ(44px)が加わるため 0 にし、見出しの余白だけで間を取る。具体的な値は実装で 360px・1280px の見た目を確かめて決めてよい(見た目のみ)。
- **Alternatives considered**: `.diary-actions` の規則にセレクターを追加する → 032 の閲覧画面の規則と変更理由が異なる。却下。

## §5 相手のページの上部

- **Decision**: `UserPage.tsx` の `<header className="user-header">…</header>` を `<h1 className="visually-hidden">{user.nickname}</h1>` に置き換える。`avatarPath` の import を取り除く。`styles.css` の `.user-header` と `.user-header h1` を削る。
- **Rationale**:
  - FR-013: プロフィール画像・ニックネーム・「ID: 〇〇」を画面に出さない。
  - FR-014: ページの見出しを1つ、`.visually-hidden`(既存。読み上げでは分かる)で残す。見出しの文言はニックネームのまま(今の h1 と同じ)。ノートの領域の名前「〇〇さんのノート」(023)と合わせて誰のページか分かる。文言を変えないので、既存の単体テスト(`notebook.test.tsx:57`、`social.test.tsx:261` の `heading { name: 'きゃろる' }`)は変えずに通る。
  - 自分のページ(「自分の日記」)と相手のページは同じ `UserPage` なので、両方に効く(US4-1・US4-2)。閲覧できない・日記がないときのお知らせは `Notebook` の中で、変えない(FR-015)。
  - `/profile`(`ProfilePage`)は別の部品で、触れない(FR-016)。
  - `.user-header` を使うのは `UserPage` だけ(`rg user-header apps/web/src` で確認)。残すと使われない CSS になるため削る(憲章 VII)。
- **Alternatives considered**:
  - 見出しの文言を「〇〇さんのノート」にする → ノートの領域の名前と重複し、既存テストを変える理由が増える。却下。
  - `header` を残して `hidden` にする → 見出しも読み上げから消え FR-014 に反する。却下。

## §6 依存

- **Decision**: 依存を追加しない。
- **Rationale**: React・React Router・既存の CSS と部品だけで実現できる。脆弱性の状況は変わらない(`npm audit` は品質ゲートで確認)。

## §7 既存テストへの影響

`rg` で「日記に戻る」「この日の画面に戻る」「の日記の「いいね」」「の日記のコメント」「user-header」「heading」を検索して洗い出した。

**変えずに通る(名前で探しているため)**: `getByRole('link', { name: '日記に戻る' | 'この日の画面に戻る' })` を使う箇所(`diary-subpage.test.tsx`・`likes-page.test.tsx:178`・`friends-page.test.tsx`・`e2e/diary-icon-pages.spec.ts:187,226`・`e2e/diary-favorites.spec.ts:116` の `tabTo`)。日付のみんなの日記の見出しの文言の確認(`friends-page.test.tsx:45,124`・`e2e/diary-icon-pages.spec.ts:186`)。`heading { name: 'きゃろる' }`(`notebook.test.tsx:57`・`social.test.tsx:261`)。`diary-content-on-pages.spec.ts:56`(見出しが日記より上)。

**変える**(各箇所のコメントに「046 FR-xxx による仕様変更」と理由を書く):

| # | ファイル | 依存 | 置き換え |
|---|---|---|---|
| E1 | `apps/web/tests/diary-subpage.test.tsx:63` | 見出し `${FULL}の日記の「いいね」` | `いいね`(FR-001・FR-003) |
| E1 | 同 `:176` | 見出し `<b>ボブ</b>さんの${FULL}の日記の「いいね」`(ニックネームを文字のまま描く確認) | 見出しは `いいね`。ニックネームを文字のまま描く確認は、見出しの下の日記(`.diary-page__nickname` の `textContent` が `<b>ボブ</b>`)に移す(042 の確認の意図を保つ) |
| E1 | 同 `:189` | 見出し `ボブさんの${FULL}の日記のコメント` | `コメント`(FR-002) |
| E3 | `e2e/diary-reactions.spec.ts:41,74` | `toContainText('の日記の「いいね」')` | `toHaveText('いいね')` |
| E3 | 同 `:168` | `toContainText('の日記のコメント')` | `toHaveText('コメント')` |
| E4 | `e2e/diary-favorites.spec.ts:115` | `toContainText('の日記のコメント')` | `toHaveText('コメント')` |
| E5 | `e2e/notebook-covers.spec.ts:561` 付近 | `header.user-header` の下端より矢印の行が下 | 046 FR-013 で header がなくなる。`header.user-header` の数が 0 で、矢印の行(`.notebook__controls`)の上に `img.avatar`・「ID:」の文字がないことの確認に置き換える。矢印と紙・表紙が交わらない確認はそのまま |
| E6 | `e2e/notebook-cover-jump.spec.ts:526` 付近 | ボタンが `header.user-header` と交わらない | header がなくなるため、その比較だけを取り除き、ボタンがアプリのヘッダー(`.app-header`)と交わらない確認に置き換える。紙・横スクロールの確認はそのまま |

| E7 | `e2e/diary-icon-pages.spec.ts:66`(「いいね」)・`:113`(コメント) | `toContainText('の日記の「いいね」')`・`toContainText('の日記のコメント')`(Spec Auditor M1) | `toHaveText('いいね')`・`toHaveText('コメント')`(FR-001・FR-002) |
| E8 | 同 `:472`(FR-006 の長いニックネーム) | 見出しに `owner.handle` が入る | 見出しの下の日記(`.diary-page__nickname`)に `owner.handle` が入る確認に置き換える。横スクロールがない確認(042 FR-006 の意図)は緩めず残す |
| E9 | `apps/web/tests/diary-subpage.test.tsx` の「does not keep the previous diary…」 | `findByText(/^ボブさんの/)` など、見出しのニックネームで日記の入れ替わりを確かめる | 見出しにニックネームが入らないため、`.diary-page__nickname` の `textContent`(ボブ → キャロル)で同じ入れ替わりを確かめる(013 FR-011 の意図を保つ) |
| E10 | `e2e/notebook-cover-jump.spec.ts` の「360px, scrolled down: …」(`:916`) | 画面の高さ 740px で、文書の一番下までスクロールできる(`scrollY > 0`)ことが前提。`header.user-header`(約 100px)がなくなると、文書が画面に収まりスクロールできない(実装中に発見) | 画面の高さだけを 600px にして、スクロールできる前提を保つ。確認の中身・期待値は変えない |

E2 は欠番(`friends-page.test.tsx` は追加だけで変更なし)。上の表にない既存テストが失敗した場合は、実装を止めて本節に追記してから進める。
