# UI Contract: ヘッダー・ツールバー・新しい反応の件数(014)

## Layout(`apps/web/src/components/Layout.tsx`)

ログイン後の共通レイアウト。`RequireAuth` の内側だけで使う(ログイン前の画面には出ない。FR-001)。

```text
<UnreadProvider>
  <div class="app">                      ← min-height: 100dvh、縦の flex
    <header class="app-header">
      <NavLink to="/" class="brand">絵日記</NavLink>
      <nav aria-label="メイン">            ← 名前は変えない(既存の E2E が使う)
        <ul> 書く / カレンダー / お気に入り / プロフィール </ul>   ← アイコンだけのリンク
      </nav>
    </header>
    <main class="app-main"> <Outlet /> </main>   ← flex: 1; width: 100%(幅は変更前と同じ min(48rem, 画面の幅))
    <nav aria-label="ツールバー" class="toolbar">   ← position: sticky; bottom: 0
      <ul> みんなの日記 / フォロー / 新しい反応 </ul>
    </nav>
  </div>
</UnreadProvider>
```

### ヘッダーのアイコンのリンク(FR-007、FR-007a)

```text
<a href="/diaries/new" class="icon-link" [aria-current="page"]>
  <PenIcon />                                  ← aria-hidden="true" focusable="false"
  <span class="icon-link__name">書く</span>     ← ふだんは見えない。:hover / :focus-visible で吹き出しとして表示
</a>
```

- リンクの名前は `icon-link__name` の文字(「書く」「カレンダー」「お気に入り」「プロフィール」)。`title`・`aria-label` を付けない
- 選べる範囲は 44×44px 以上
- 吹き出しはリンクの子要素(ホバー可能)。右端にそろえ、画面からはみ出さない
- Esc キーで吹き出しを消せる。消したリンクには `data-name-dismissed` が付き、`mouseleave`・`blur` で外れる(WCAG 1.4.13)
- 現在の画面: `aria-current="page"`(`NavLink` が付ける)。見た目は色 + アイコンの下の 3px の下線

### ツールバーの項目(FR-001、FR-002、FR-006)

```text
<a href="/reactions" class="toolbar__link" [aria-current="page"]>   ← position: relative
  <BellIcon />
  <span class="toolbar__label">新しい反応</span>
  <UnreadBadge />                          ← ラベルの後ろに置く(読み上げが「新しい反応 3件」の順になる)
</a>
```

- `UnreadBadge` は DOM ではラベルの後ろに置き、見た目の数字だけを `position: absolute` でベルのアイコンの右上に配置する。DOM の順をアイコンの直後にすると、リンクの名前が「3件 新しい反応」の順になるため

- 順序: みんなの日記(`/feed`、本)→ フォロー(`/connections`、2人の人)→ 新しい反応(`/reactions`、ベル)
- アイコン(24px)の下にラベル。項目は等間隔(`flex: 1`)、高さ 56px 以上、幅 44px 以上
- 項目のリストは `max-width: 30rem` で中央寄せ。帯は画面の幅いっぱいで、上端に境界線(FR-004、FR-006)
- 下端の余白に `env(safe-area-inset-bottom)`、左右に `max(1rem, env(safe-area-inset-left/right))`(FR-005)
- タッチ端末(`pointer: coarse`)で、文字を入力する欄(チェックボックス・ラジオボタン・ファイル・ボタンなどを除く `input`、`textarea`、`[contenteditable]`)にフォーカスがある間は表示しない(ソフトウェアキーボード。research.md §5、tasks.md T008)
- 現在の画面: `aria-current="page"`。見た目は色 + 項目の上端の 3px の線 + ラベルの太字
- 「みんなの日記」「フォロー」「新しい反応」はヘッダーに置かない(FR-003)

### 文字拡大・狭い幅(FR-015)

- 360px・文字拡大 200% で、ヘッダー・ツールバーとも横スクロールが出ない。ヘッダーは収まらない場合に次の行へ折り返す。ツールバーのラベルは折り返しを許す

## UnreadProvider / useUnread(`apps/web/src/features/reactions/unread.tsx`)

- 状態: data-model.md §2 の `UnreadState`
- `refresh(): Promise<void>` — `GET /api/v1/me/reactions/unread-count` を呼ぶ。最後に出した要求より古い応答は捨てる
- 呼ぶ時機: マウント時、`pathname` が変わるたび、`refresh()` が呼ばれたとき(`ReactionsPanel` の既読化の成功後。既存のまま)
- 例外を握りつぶさない: 失敗は `failed` として表示に反映する(憲章 VIII)
- 端末に保存しない

## unreadBadge(count)(純粋な関数)

data-model.md §3 の表を返す: `{ visible: string; spoken: string } | null`(0 と `unknown` は `null`)。失敗の表示は `UnreadBadge` が `failed` のときに出す。

## UnreadBadge

- `UnreadMark` を置き換える(`UnreadMark` は削除する)
- `<span class="unread-badge" aria-hidden="true">{visible}</span><span class="visually-hidden">{' '}{spoken}</span>`
- 見た目の数字の位置はベルのアイコンの右上(リンクを基準にした `position: absolute`)。ツールバーの高さを変えず、隣の項目にはみ出さない。「99+」まで収まる幅(`min-width` + 左右の余白)
- 文字と背景のコントラスト比 4.5:1 以上(ライト・ダーク)
- 失敗の印は `!`。読み上げ「件数を確認できませんでした」

## PrivacyPage(`apps/web/src/features/legal/PrivacyPage.tsx`、FR-017)

「メニューの印」と書いている段落を、次の内容が分かる文に変える。

- 画面下部のツールバーの「新しい反応」に、まだ見ていない「いいね」とコメントの件数を表示する
- 件数はあなた(日記を書いた人)にだけ表示し、件数や見た日時は保存しない
- 「見たかどうか」は反応1件ごとの「まだ見ていない」という印だけを暗号化して保存する(既存の説明を残す)
- 反応した人や他のフォロワーには、見たかどうかを知らせない(既存の説明を残す)
