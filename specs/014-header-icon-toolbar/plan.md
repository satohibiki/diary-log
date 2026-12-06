# Implementation Plan: ヘッダーのアイコン化と、画面下部ツールバー(新しい反応の件数つき)

**Branch**: `014-header-icon-toolbar` | **Date**: 2026-12-06 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/014-header-icon-toolbar/spec.md`

## Summary

ログイン後の共通レイアウト(`apps/web/src/components/Layout.tsx`)を作り直す。ヘッダーにはロゴ「絵日記」と、アイコンだけの4つのリンク(書く・カレンダー・お気に入り・プロフィール)を残し、「みんなの日記」「フォロー」「新しい反応」を画面下部のツールバーへ移す。「新しい反応」のアイコンの右上に、本人の未読の「いいね」・コメントの件数を表示する。

設計の中心は次の3点である(Spec Lead・Requirements Analyst の申し送り)。

1. **件数は新しい本人専用のエンドポイント `GET /me/reactions/unread-count` で返す**(`{ count }`)。本人の日記に付いた「いいね」・コメントを結合で読み、既存の `readLike` / `readComment` で復号して `unread` の行を数える。未読の判定・保存形式・既読化の条件(011)は変えない。件数は保存せず、端末にも保存しない(research.md §1〜§3)。
2. **ツールバーは `position: sticky; bottom: 0` で共通レイアウトの末尾に置く**。ページの末尾ではツールバーが本文の後ろに収まるため、保存ボタンなど最後の内容が隠れない(FR-005)。ホームバーは `viewport-fit=cover` + `env(safe-area-inset-*)`、ソフトウェアキーボードはタッチ端末で入力欄にフォーカスがある間ツールバーを隠すことで避ける。モーダルの共有ダイアログは最上位の層に出るため重ならない(research.md §5)。
3. **アイコンはこのリポジトリで描くインライン SVG の React コンポーネント**(`currentColor`)。依存を増やさず、外部から読み込まない(FR-016)。新しい実行時依存はない(research.md §7)。件数を本人に返すことは ADR-0013 の「残るリスク」の記述(正規の応答から件数の集約は得られない)を変えるため、**ADR-0015 を追加し、ADR-0013 には一部置き換えの注記だけを足す**(research.md §11)。

保存形式・テーブル・マイグレーション・依存関係の変更はない。

## Technical Context

**Language/Version**: TypeScript 6.0(strict)、Node.js 26(既存と同じ)

**Primary Dependencies**:
- 既存: React 19、react-router 8(`NavLink` の `aria-current`)、Vite(Web)、Hono、drizzle-orm、Zod 4
- 追加: なし(research.md §7、§11)

**Storage**: PostgreSQL(既存)。**DDL・保存形式の変更なし**。011 の `diary_likes`・`diary_comments` を読むだけ。件数・件数を見た日時は保存しない。端末にも保存しない(状態は React のメモリのみ)

**Testing**:
- Vitest(サーバーの結合): `countUnreadReactions` と `GET /me/reactions/unread-count` — 「いいね」・コメントを1件ずつ数える、既読・本人の返信・外した「いいね」・削除したコメント・削除した日記を数えない、他人の日記の未読を数えない(本人の分だけ)、未認証・step-up 前は既存の本人専用 API と同じ拒否、改ざんした行で 500、応答のキーが `count` だけ、ログに件数が出ない
- Vitest(jsdom): `unreadBadge` の表示規則(0・1・99・100・失敗)、`UnreadProvider` の確認の時機と古い応答の破棄、`Layout` のヘッダー(4項目・アイコンのみ・名前・Esc)とツールバー(3項目・順序・ラベル・件数・失敗の印)、`aria-current`、プライバシー画面の文言
- Playwright(Chromium、WebKit): 件数の増減の一連の流れ(4 → 1 → 消える)、一覧を開くだけでは減らない、ページ末尾の保存ボタンがツールバーに隠れない、360px・文字拡大 200% で横スクロールなし、キーボード操作、axe、ログイン前の画面にツールバーがない

**Target Platform**: Chrome、Edge、Firefox、Safari の最新安定版。幅 360px 以上

**Project Type**: Web アプリ(既存の npm workspaces: `apps/web`、`apps/server`、`packages/shared`)

**Performance Goals**: 件数の確認1回あたり、本人の日記に付いた反応をすべて復号する(011 の未読の一覧と同じ量)。反応 10,000 件で 500 ms 以内(ADR-0013・ADR-0015 の見積もり。011 の `limit=1` の実測は 26〜33 ms)。今の `limit=1` は未読が見つかった時点で走査を終えることがあるが、件数は毎回全件を読むため、実装後に計測して ADR-0015 と tasks.md の「実装結果」に記録する(tasks.md T022)。呼ぶ頻度は今の未読の印と同じで増えない(置き換えるため)

**Constraints**:
- CSP・セキュリティヘッダー・`Cache-Control: no-store` を変えない(既存の `apiGuard` のまま)
- 外部への通信・新しいログ項目を加えない
- 011・012 の規則(未読の印、既読になる条件、提供範囲)を変えない
- 既存の配色の変数・ダークモードをそのまま使う

**Scale/Scope**: 005 により許可された端末の少数の利用者。変更する画面は共通レイアウトとプライバシー画面。追加するエンドポイントは1つ

## 扱うデータ・想定される脅威・対策(憲章 I)

### 扱うデータ

| データ | 新規/既存 | 扱い |
|--------|-----------|------|
| 未読の印(011、反応1件ごとの暗号文の中の `unread`) | 既存 | 読んで数えるだけ。書き込み・既読化の条件は変えない |
| 未読の件数 | 既存の情報から導出 | 要求のたびに数え、本人にだけ返す。サーバー・端末に保存しない。ログに出さない |
| ナビゲーションの項目・現在の画面 | 既存 | 移動先は変えない。操作の履歴を記録しない |

新しい個人情報・保存項目・利用履歴(件数を見た日時、ツールバーの操作)は扱わない(憲章 II)。

### 想定される脅威と対策

| # | 脅威 | 対策 | 検証 |
|---|------|------|------|
| T1 | 他人の未読の件数(反応の量・本人が見たかどうか)が漏れる(011 FR-014d、FR-012) | エンドポイントは `:handle` などの対象を受け取らず、セッションの本人の日記だけを `diaries.user_id = 本人` で数える。応答は `{ count }` だけ | 他人の日記に未読があっても本人の `count` に入らない。反応した B の `count` に A の日記の分が入らない。応答のキーの集合が `count` だけ |
| T2 | 未認証・本人確認前の利用者が件数を得る | 既存の本人専用 API と同じ `requireAuth('full')` を通す | 未ログイン・パスワードのみで step-up が必要な状態で、既存の `/me/reactions/unread` と同じ状態コード・本文 |
| T3 | 件数のために未読の状態・件数が平文で保存される(011 FR-014c) | 件数・集計を保存しない。未読は既存の暗号文の中だけ。DDL の変更なし | スキーマのテスト(既存)が変わらない。新しいテーブル・列がない |
| T4 | 改ざん・復号できない行があっても 0 件と表示され、気付けない(憲章 VIII) | `readLike` / `readComment` の `invalidStored()` を伝播させて 500。画面は失敗の印を出す | 行の `author_tag` を書き換えると 500。画面のテストで 500 のとき「!」と読み上げの文字が出る |
| T5 | 確認に失敗したのに前回の件数を出し続け、未読がないように見える(FR-011) | 失敗したら件数を消して失敗の印に切り替える。古い応答は連番で捨てる | 画面のテスト(成功 → 失敗で数字が消え「!」になる、遅れて届いた古い応答で上書きされない) |
| T6 | 件数が端末に残り、端末を共有したときに見られる(憲章 II) | React のメモリだけに置く。Web Storage・IndexedDB を使わない。`Cache-Control: no-store` | コードレビュー。応答ヘッダーの既存のテスト |
| T7 | 件数がログに残る(憲章 III) | 新しいログを加えない。アクセスログはルートのパターンだけ(既存) | 既存の log-safety のテストに新しいエンドポイントを加える |
| T8 | アイコン・フォントの外部読み込みで、利用者の情報が外部へ送られる(FR-016、憲章 III) | アイコンはバンドル内のインライン SVG。CSP を変えない(`img-src 'self' blob:`) | E2E で外部オリジンへの要求がない(既存の CSP の違反がない) |
| T9 | ツールバーがページ末尾の操作(保存ボタン)を隠し、日記を保存できない(憲章 IV) | sticky の配置で末尾は本文の後ろに収まる。タッチ端末で入力中は隠す。モーダルは最上位の層 | E2E: 日記の編集画面を最後までスクロールして保存ボタンが押せる(要素の矩形がツールバーと重ならない) |
| T10 | 件数の確認が高頻度に呼ばれ、サーバーの負荷になる | 呼ぶ時機は今の未読の印と同じ(置き換え)。定期的な問い合わせをしない | `UnreadProvider` のテストで、画面の移動1回につき1回 |

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| 原則 | 判定 | 根拠 |
|------|------|------|
| I. セキュリティ最優先 | ✅ | 上の「扱うデータ・想定される脅威・対策」。本人専用・認証必須・CSP の変更なし。提供範囲の変更(本人への件数の提供)は ADR-0015 に記録 |
| II. サーバー保存とデータの最小化 | ✅ | 新しい保存項目・個人情報なし。件数は数えるだけで保存しない。共通レイアウトが受け取るデータは、日記1件の内容から件数の数字だけに減る |
| III. プライバシー保護 | ✅ | 件数は本人にだけ返す。外部送信・新しいログなし。アイコンは同じ配信元。プライバシー画面を更新(FR-017) |
| IV. データの保全と可搬性 | ✅ | 保存形式・エクスポートを変えない。ツールバーが保存ボタン・入力欄を隠さない(research.md §5) |
| V. TDD | ✅ | tasks.md で各実装の前にテストのタスクを置く。既存テストの期待値の変更は理由を tasks.md に記録する。見た目だけの CSS の調整は TDD の対象外だが、重なり・横スクロールは E2E で確かめる |
| VI. シンプルさ | ✅ | 依存の追加なし。アイコンはインライン SVG、ツールバーは CSS の sticky、キーボード対策は CSS の `:has()` で、JavaScript の計測を持たない。エンドポイントは1つだけ追加 |
| VII. DRY | ✅ | 未読の判定は `readLike` / `readComment` の1箇所のまま。「99+」の規則は `unreadBadge` の1箇所。各リンクはヘッダーかツールバーの一方にだけ定義する |
| VIII. 明示的なエラー処理 | ✅ | 復号・改ざんの失敗は 500 で伝播し、画面は失敗の印を出す。0 件や前回の件数で隠さない |
| Web プラットフォーム要件 | ✅ | 360px〜デスクトップ・文字拡大 200% で横スクロールなし、キーボード操作、現在の画面を色以外でも示す、読み上げの名前と件数 |

**ADR**: `docs/adr/0015-unread-reaction-count.md` を追加した(tasks.md T001)。ADR-0013「影響 › 残るリスク」の「アプリの正規の応答からは、件数の集約・既読・書き手の ID は得られない」は、本人にだけ件数の合計を返す本機能と食い違うため、採択済みの ADR-0013 は書き換えず、ADR-0015 でこの一文を置き換え、ADR-0013 の Status に一部置き換えの注記だけを足した(憲章「ADR」)。実行時依存の追加・保存形式の変更はない(research.md §11)。番号は、013 が ADR-0014 を使用済みのため 0015。

**Phase 1 後の再確認**: data-model.md・contracts/ の設計でも違反なし。Complexity Tracking は空。

## Project Structure

### Documentation (this feature)

```text
specs/014-header-icon-toolbar/
├── plan.md              # この計画
├── research.md          # Phase 0
├── data-model.md        # Phase 1
├── quickstart.md        # Phase 1
├── contracts/
│   ├── api.md           # GET /me/reactions/unread-count
│   └── ui.md            # Layout(ヘッダー・ツールバー)・UnreadProvider・UnreadBadge・プライバシー画面
├── checklists/requirements.md
└── tasks.md             # /speckit-tasks
```

### Source Code (repository root)

```text
packages/shared/src/
└── api.ts                         # UnreadCount 型を追加

apps/server/src/reactions/
├── repository.ts                  # countUnreadReactions を追加
└── routes.ts                      # GET /me/reactions/unread-count を追加

apps/server/tests/integration/
├── reactions-unread.test.ts       # 件数の数え方・提供範囲・改ざんのテストを追加
└── log-safety.test.ts             # 新しいエンドポイントを対象に加える

apps/web/index.html                # viewport に viewport-fit=cover を加える

apps/web/src/
├── components/icons.tsx           # 新規: 7つのインライン SVG アイコン
├── components/Layout.tsx          # ヘッダー(アイコン4つ)とツールバー(3項目)
├── features/reactions/unread.tsx  # 件数の取得・unreadBadge・UnreadBadge(UnreadMark を置き換え)
├── features/legal/PrivacyPage.tsx # 「新しい反応」の説明を更新
└── styles.css                     # ヘッダー・ツールバー・バッジ・吹き出し・sticky・safe-area

apps/web/tests/
├── app-shell.test.tsx             # Layout・件数のテスト(既存の期待値の変更あり)
├── unread-badge.test.ts           # 新規: unreadBadge の表示規則
├── reactions-panel.test.tsx       # 既読化後の件数の再確認の URL を更新
└── privacy.test.tsx               # 説明の文言

e2e/
├── toolbar.spec.ts                # 新規: 件数の流れ・重なり・360px・200%・キーボード・axe
├── diary-reactions.spec.ts        # 未読の印の確認を件数の表示に更新
├── list-likes.spec.ts             # 同上
└── accessibility.spec.ts          # 同上
```

```text
docs/adr/
├── 0013-diary-likes-comments.md   # Status に「一部を ADR-0015 で置き換え」の注記だけを追加
└── 0015-unread-reaction-count.md  # 新規: 本人への未読の反応の件数の提供
```

**Structure Decision**: 既存の npm workspaces の構成(`apps/web`、`apps/server`、`packages/shared`)にそのまま追加する。新しいディレクトリは作らない。

## Complexity Tracking

> 違反なし。
