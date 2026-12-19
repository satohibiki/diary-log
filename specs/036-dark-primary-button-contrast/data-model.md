# Data Model: ダークテーマの主ボタンの文字コントラスト

本件は保存するデータ・API の型・DB を変更しない。ここでは、色のトークン(CSS のカスタムプロパティ)とその使われ方をまとめる。

## 色のトークン(`apps/web/src/styles.css`)

| トークン | ライト(`:root`) | ダーク(`@media (prefers-color-scheme: dark)` の `:root`) | 変更 |
|---|---|---|---|
| `--accent` | `#b5482b` | `#f08a68` | なし |
| `--on-accent` | `#ffffff` | `#1d1a16` | **新規** |
| `--bg` | `#fbf8f1` | `#1d1a16` | なし |
| `--fg` | `#2b2620` | `#eee6d8` | なし |
| `--paper` | `#fffdf7` | `#26221c` | なし |

- **`--on-accent`**: アクセント色(`--accent`)を背景にしたときの文字の色。
  - 規則: `contrast(--on-accent, --accent) >= 4.5`(ライト・ダークとも。文字の大きさに依らない)
  - 規則: ライトの値は `#ffffff`(修正前の主ボタンの文字色と同じ。FR-005)
  - 値の書き方: `#rrggbb`(既存のトークンと同じ。テストが読み取る)

## 規則とトークンの対応

| セレクター | `background` | `border-color` | `color` |
|---|---|---|---|
| `button.primary` | `var(--accent)` | `var(--accent)` | `#fff` → **`var(--on-accent)`** |
| `.style-tabs__tab[aria-selected='true']` | `var(--accent)` | `var(--accent)` | `#fff` → **`var(--on-accent)`** |
| `.unread-badge` | `var(--accent)` | — | `var(--paper)`(変えない) |

ほかの規則は変えない。`button.primary` に `:hover`・`:active` の規則を加えない。

## 確かめるコントラストの規則(すべてライト・ダークの両方)

| # | 組み合わせ | 基準 | 対応する要件 |
|---|---|---|---|
| C1 | `--on-accent` × `--accent` | 4.5 以上 | FR-001、FR-002、FR-009 |
| C2 | `--accent`(フォーカスの枠)× `--bg` | 3 以上 | FR-003 |
| C3 | `--accent`(主ボタン・選択中のタブの背景)× `--paper`(通常のボタン・選択していないタブの背景) | 3 以上 | FR-007 |
| C4 | `--accent`(リンクの文字)× `--bg`、× `--paper` | 4.5 以上 | FR-008 |
| C5 | `--paper`(未読の件数の文字)× `--accent` | 4.5 以上 | FR-008 |
| C6 | ライトの `--accent` が `#b5482b`、`--on-accent` が `#ffffff` | 値が一致 | FR-005、SC-004 |

## 状態

主ボタンの状態(通常・ホバー・フォーカス・押下中・無効)と見た目は research.md §3 のとおり。新しい状態は加えない。
