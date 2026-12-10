# Implementation Plan: 日記の見出しに書き手のプロフィール画像を表示

**Branch**: `021-diary-card-author-icon` | **Date**: 2026-12-10 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/021-diary-card-author-icon/spec.md`

## Summary

日記の見出し(`DiaryCard` の `header.diary-page__heading`)を「日付 → お気に入りの印 → 書き手のアイコン → 書き手の名前」の順にする。6つの対象画面は、どれも `DiaryCard` を1箇所で使っている(閲覧画面は `DiaryView` から直接、ほかの5画面は `DiaryList` 経由)ため、見出しの変更は `DiaryCard` の1箇所で済む(憲章 VII)。

設計の中心は次の4点である(research.md)。

1. **サーバーの変更はない。** 日記の応答の `author`(`UserSummary`)はすでに `hasAvatar` を持ち、画像は既存の `GET /api/v1/users/:handle/avatar`(001。同じ配信元、WebP、`Cache-Control: no-store`)で取得できる。このエンドポイントの閲覧の条件(本人、またはどちらの向きにもブロックがない)は、日記の閲覧の条件(`viewableOwnerCondition`)に含まれるため、日記を閲覧できる利用者は必ずアイコンを取得でき、見られる人の範囲は広がらない(research.md §1)。
2. **アイコンの表示は新しい `AuthorIcon` の1箇所で決める。** `hasAvatar` が真なら `<img alt="">`、偽なら既定のアイコン、画像の読み込みに失敗したら(`onError`)既定のアイコンに切り替える(FR-003・FR-008・FR-009)。既定のアイコンは `apps/web/src/components/icons.tsx` に描く SVG(JS バンドルの中の要素)で、画像の取得自体が発生しない(FR-006。research.md §2・§4)。
3. **変更前のアイコンが残らないよう、読み込みのたびに URL を変える。** API は `no-store` だが、ブラウザは同じ文書の中で同じ URL の画像を再利用できる(HTML の「利用可能な画像の一覧」)。そのため、日記(一覧のページ・閲覧画面)を読み込むたびに新しい番号を採り、`?v=<番号>` を付けた URL にする。同じ読み込みの中では同じ書き手の URL が同じになり、取得は書き手ごとに1回で済む(FR-010。research.md §3)。
4. **大きさは反応の書き手のアイコンと同じ `.avatar.small`(2.5rem 四方、円形、`object-fit: cover`)を使う。** アイコンと名前を1つのまとまり(`.diary-page__author`)にして、狭い画面でも離れずに折り返す(FR-007。research.md §5)。

保存形式・テーブル・マイグレーション・API・依存関係・CSP の変更はない。ADR は不要と判断した(research.md §7)。

## Technical Context

**Language/Version**: TypeScript 6.0(strict)、Node.js 26(既存と同じ)

**Primary Dependencies**:
- 既存: React 19、react-router、Vite(Web)。サーバーは変更しない
- 追加: なし(research.md §8)

**Storage**: 変更なし。既存の `users.avatar_enc`(001。暗号化済み)を既存のエンドポイントで読むだけ。端末にも保存しない(画面のメモリだけ)

**Testing**:
- Vitest(サーバーの結合): 既存の動作の確認テスト。4つの一覧と閲覧の応答の `author.hasAvatar` が登録・削除の直後の状態を返すこと、日記を閲覧できる利用者がその書き手のアイコンを取得できること、閲覧できない利用者(ブロック)には 404 であること
- Vitest(jsdom): `lib/avatar.ts`(URL と番号)、`AuthorIcon`(画像・既定・読み込みの失敗・読み上げ)、`DiaryCard`(見出しの並び・お気に入り・名前の無害化)、`DiaryList`(書き手ごとのアイコン・ページごとの番号)、`DiaryView`(読み込みごとの番号)
- Playwright(Chromium、Firefox、WebKit、mobile-360 と 320px): 6画面での表示、取り違えなし、未登録の既定のアイコン、変更・削除の反映、閲覧できない日記、外部への通信なし、読み込みの失敗、axe、横スクロールなし

**Target Platform**: Chrome、Edge、Firefox、Safari の最新安定版。幅 320px 以上(SC-007)

**Project Type**: Web アプリ(既存の npm workspaces: `apps/web`、`apps/server`、`packages/shared`)

**Performance Goals**: アイコンの取得は、1回の読み込み(一覧の1ページ、または閲覧画面)で、アイコンを登録している書き手1人につき1回。一覧の1ページ(最大50件)でも、取得の回数は書き手の人数を超えない。画像は登録時に長辺 400px の WebP にしてある(001)

**Constraints**:
- CSP(`img-src 'self' blob:`)・セキュリティヘッダー・`Cache-Control: no-store` を変えない
- 外部への通信・新しいログ項目を加えない。アイコンの読み込みの失敗を記録・表示しない(FR-009)
- 閲覧の規則・アイコンの登録の規則・共有・エクスポートを変えない(FR-004・FR-011)

**Scale/Scope**: 005 により許可された端末の少数の利用者。変更する画面の部品は `DiaryCard`・`DiaryList`・`DiaryView` と新規の `AuthorIcon`

## 扱うデータ・想定される脅威・対策(憲章 I)

### 扱うデータ

| データ | 新規/既存 | 扱い |
|--------|-----------|------|
| 書き手のプロフィール画像 | 既存(001 FR-024・FR-025。`users.avatar_enc`、暗号化済み、埋め込み情報は除去済み) | 既存の `GET /users/:handle/avatar` で取得して表示するだけ。保存形式・取得の条件を変えない |
| アイコンの登録の有無(`author.hasAvatar`) | 既存(日記の応答の `UserSummary`) | 変えない。画像を要求するか既定のアイコンを出すかの判断にだけ使う |
| 書き手の ID(`author.handle`)・ニックネーム | 既存 | ID は画像の URL を組み立てるためにだけ使い、画面の文字には出さない(spec のスコープ外)。ニックネームは既存どおり文字として出す |
| 読み込みの番号(`?v=<番号>`) | 新規(画面のメモリだけ) | 画面の中で増やす連番。個人の情報を含まず、保存しない。サーバーは読まない |

新しい個人情報・保存項目・利用履歴は扱わない(憲章 II)。端末に画像も番号も保存しない。

### 想定される脅威と対策

| # | 脅威 | 対策 | 検証 |
|---|------|------|------|
| T1 | 日記を閲覧できない相手に、日記の見出しとして書き手のアイコンが見える(FR-004、憲章 III) | 見出しは、既存の閲覧の判定を通った日記の応答からだけ描く。新しいエンドポイントや、ハンドルを受け取ってアイコンを返す入力を作らない。既存の `GET /users/:handle/avatar` の条件(ブロックで 404)を変えない | 非公開・未承認・ブロックの相手の日記は、どの画面にも見出しごと出ない(E2E)。ブロックの関係でアイコンの取得が 404(結合) |
| T2 | アイコン・既定のアイコンの取得で外部のオリジンへ接続する(FR-005・FR-006、憲章 I・III) | 画像は同じ配信元の相対 URL `/api/v1/users/<handle>/avatar?v=<番号>` だけ。既定のアイコンはバンドル内の SVG で、画像の取得をしない。CSP を変えない | E2E で、6画面の表示中の要求先が同じ配信元だけ。CSP の既存のテストがそのまま通る |
| T3 | 書き手がアイコンを変えた後も、変更前の画像が表示される(FR-010) | 読み込みごとに新しい番号を付けた URL にし、ブラウザの画像の再利用を避ける。`hasAvatar` は読み込みのたびにサーバーの応答から得る | E2E で、プロフィールで変更・削除した後に日記を開くと、新しい URL で取得し、削除では既定のアイコンになる。単体で、読み込みごとに番号が変わる |
| T4 | 他人のアイコンと取り違える(SC-002) | URL は各日記の応答の `author.handle` から組み立て、一覧の項目ごとに描く。書き手をまたいで共有する状態を持たない | 単体・E2E で、B と C の日記にそれぞれの URL・画像が出る |
| T5 | 画像の URL の組み立てで、ハンドルを使った経路の書き換え(パスの注入) | ハンドルはサーバーで `^[a-z0-9_]{3,20}$` に検証済みだが、画面でも `encodeURIComponent` で包む。番号は画面が作る整数だけ | 単体で、URL の形を厳密に比較する |
| T6 | ニックネームによるスクリプトの実行(憲章 I) | ニックネームは React のテキストとしてだけ渡す(`dangerouslySetInnerHTML` を使わない。既存どおり) | `<script>` を含むニックネームが文字として表示される(単体) |
| T7 | 読み込みの失敗で、壊れた画像・代替テキスト・エラーが表示される、または失敗の内容がログ・外部に出る(FR-009、憲章 III・VIII) | 失敗は spec FR-009 で定めたフォールバック(既定のアイコン、通知なし)だけにする。`console` への出力・記録・外部送信をしない。日記の他の表示は続ける | 単体で `error` を起こすと既定のアイコンになり、`img` も代替テキストも残らない。E2E で画像の要求を失敗させても日記が表示される |
| T8 | アイコンが共有(006)・エクスポート(001)に入る(FR-011) | 共有の型 `ShareFields` は `author` を受け付けない(既存)。エクスポートは変えない。`DiaryCard` を共有の描画に使わない(既存) | 既存の共有のテストがそのまま通る |
| T9 | 読み込みの番号がサーバーのログに残り、閲覧の行動が推測される(憲章 III) | 番号は連番で個人を示さない。要求のログは既存どおりルートのパターン・状態コード・時間だけでクエリを含まない。新しいログを加えない | 既存の log-safety のテストがそのまま通る |
| T10 | 一覧の表示でアイコンの取得が増え、サーバーが重くなる | 同じ読み込みの中では同じ書き手の URL を同じにし、取得を書き手ごとに1回にする。日記ごとに番号を採らない | 単体で、同じページの同じ書き手の URL が一致する |
| T11 | 読み上げで同じ情報が重複する・アイコンが名前の代わりになる(FR-008) | `<img alt="">` と、既定のアイコンの SVG の `aria-hidden="true"`。名前は文字で残す | 単体で、見出しの読み上げにアイコンが含まれない。E2E の axe |

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| 原則 | 判定 | 根拠 |
|------|------|------|
| I. セキュリティ最優先 | ✅ | 上の「扱うデータ・想定される脅威・対策」。新しい入力・エンドポイントなし。CSP を変えない。名前は文字として表示 |
| II. サーバー保存とデータの最小化 | ✅ | 新しい保存項目・個人情報なし。端末に画像を保存しない(API は既存の `no-store`) |
| III. プライバシー保護 | ✅ | アイコンを見られる人の範囲は、日記の閲覧の範囲 ⊂ 既存のアイコンの閲覧の範囲で、広がらない。外部への通信・新しいログなし。既定のアイコンは同じ配信元のバンドル内。共有・エクスポートに含めない |
| IV. データの保全と可搬性 | ✅ | 保存形式・エクスポートを変えない |
| V. TDD | ✅ | tasks.md で各実装の前にテストのタスクを置く。既存のテストの変更(`DiaryCard` の新しい属性の追加など)は tasks.md の「既存のテストの変更」に理由を記録する |
| VI. シンプルさ | ✅ | 新しいエンドポイント・依存・設定項目・保存項目・キャッシュの仕組みなし。版の番号は画面のメモリの連番だけ。アイコンのリンク・自動更新を作らない |
| VII. DRY | ✅ | 見出しの規則は `DiaryCard`、アイコンの出し分けは `AuthorIcon` の1箇所。アイコンの URL のパスは `lib/avatar.ts` の1箇所にまとめ、既存の `UserPage`・`ProfilePage` も同じ関数で組み立てる(URL は同じで、動作は変えない)。反応の書き手の `Author` は URL をサーバーから受け取り、取得経路も未登録時の規則も異なる(011・スコープ外)ため共通化しない(research.md §6) |
| VIII. 明示的なエラー処理 | ✅ | 画像の読み込みの失敗のフォールバックは spec FR-009 で定義され、通知不要と明記されている。それ以外のエラー(日記の読み込みの失敗)は既存どおり表示する |
| Web プラットフォーム要件 | ✅ | 320px で横スクロールなし(アイコンと名前のまとまりで折り返し、名前は途中で改行可能)。装飾として読み上げない。キーボード操作の対象を増やさない |

**ADR**: 作成しない。技術スタック・依存・保存形式の決定はなく、提供範囲も変えないため(research.md §7)。

**Phase 1 後の再確認**: data-model.md・contracts/ui.md の設計でも違反なし。Complexity Tracking は空。

## Project Structure

### Documentation (this feature)

```text
specs/021-diary-card-author-icon/
├── plan.md              # この計画
├── research.md          # Phase 0
├── data-model.md        # Phase 1
├── quickstart.md        # Phase 1
├── contracts/
│   └── ui.md            # 日記の見出しと AuthorIcon の契約(API の変更はない)
├── checklists/requirements.md
└── tasks.md             # /speckit-tasks
```

### Source Code (repository root)

```text
apps/web/src/
├── lib/avatar.ts                     # 新規: avatarPath(handle)・nextAvatarVersion()
├── components/icons.tsx              # DefaultAvatarIcon(既定のアイコンの SVG)を追加
├── features/diary/AuthorIcon.tsx     # 新規: 画像・既定のアイコン・読み込みの失敗の出し分け
├── features/diary/DiaryView.tsx      # DiaryCard の見出しに AuthorIcon。avatarVersion を受け取る。閲覧画面は読み込みごとに番号を採る
├── features/social/DiaryList.tsx     # ページの読み込みごとに番号を採り、項目に付けて DiaryCard に渡す
├── features/social/UserPage.tsx      # avatarPath を使う(URL は同じ)
├── features/profile/ProfilePage.tsx  # avatarPath を使う(URL は同じ)
└── styles.css                        # .diary-page__author、.avatar--default

apps/web/tests/
├── avatar.test.ts                    # 新規: lib/avatar.ts
├── author-icon.test.tsx              # 新規: AuthorIcon
└── diary-view.test.tsx・social.test.tsx(既存の変更と追加)

apps/server/tests/integration/
└── diary-author-avatar.test.ts       # 新規: 既存の動作の確認(サーバーのコードは変えない)

e2e/
└── diary-author-icon.spec.ts         # 新規
```

**Structure Decision**: 既存の npm workspaces の構成のまま。変更は `apps/web` だけで、サーバーにはテストだけを足す。

## Complexity Tracking

違反なし。
