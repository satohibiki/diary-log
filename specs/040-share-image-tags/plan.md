# Implementation Plan: 「1枚の画像」の共有に、日記のタグを含める

**Branch**: `040-share-image-tags` | **Date**: 2026-12-21 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/040-share-image-tags/spec.md`

## Summary

自分の日記を「1枚の画像」で共有するとき、日記のタグを閲覧画面と同じ付箋の見た目(037)で、罫線の文章欄の下に必ず描く(人間の回答 Q1 = A)。「画像とテキスト」「テキスト」には今までどおり含めない(022 FR-025)。

- **型による締め出し**: `ShareFields`(`tags?: never`)は残し、「画像とテキスト」「テキスト」の入力として使い続ける。「1枚の画像」だけの入力として `PageShareFields = Omit<ShareFields, 'tags'> & { tags: readonly string[] }`(`tags` は必須)を加え、`renderPageImage` の入力をこれにする。`ShareDialog` は `fieldsOf` と新しい `pageFieldsOf` の2つで `Diary` から項目を取り出し、「1枚の画像」の `build` だけに `pageFields` を渡す(research.md §1)。
- **描画前の検証と無害化**: `renderPageImage` の最初に `assertShareableTags(tags)` を呼び、022 の `tagsSchema` を満たし、かつ正規化で値が変わらないことを確かめる。満たさなければ描かずに「共有用の画像を作れませんでした」で失敗させる(タグの文字は出さない)。タグは Canvas の `fillText` に文字列としてだけ渡す(research.md §2)。
- **配置**: 純粋な関数 `layoutTags(tags, measure)` が、付箋を傾けた後の外接の箱を左から右へ並べ、収まらなければ次の行へ送る。箱どうしは間隔を空けて置くため構成上重ならない。タグの欄の高さを `layoutPage` に加え、Canvas の面積の上限を超える場合は 006 と同じく**全体を**縮小する。タグ 0 個なら高さ 0 で、画像は 040 より前と同じ(research.md §3)。
- **色**: 037 の `tagColor(tag)` の番号を使い、明るい配色の6色を `tag-color.ts` の `TAG_NOTE_LIGHT_COLORS` に置く。`styles.css` の `--note-0`〜`--note-5` との一致を単体テストで強制する(research.md §4)。
- **確認**: タグのある日記の「1枚の画像」のプレビューに「タグも画像に含まれます。」を加え、選択肢の説明にも「タグ」を加える。選ぶ操作は置かない(research.md §6)。データの取り扱いの説明も改める(research.md §7)。
- **ADR**: ADR-0026 を作り、ADR-0010 の条件 5 と ADR-0020 の決定 5 の一部を置き換えることを記録する(research.md §8)。
- **変えないもの**: 依存、サーバー、API、DDL、保存形式、エクスポート、CSP、共有の範囲(自分の日記のみ)、確認の手順。

## Technical Context

**Language/Version**: TypeScript 6.0(strict)、Node.js 26

**Primary Dependencies**:
- 既存: React 19、Vite 8(Web)、Canvas 2D、`Intl.Segmenter`(006)、`@diary/shared` の `tagsSchema`・`tagKey`(022)、`apps/web/src/lib/tag-color.ts` の `tagColor`(037)
- 追加: なし

**Storage**: 変更なし。共有用の画像はタブのメモリにだけ作り、共有の後に破棄する(006 FR-014 のまま)

**Testing**:
- Vitest(jsdom): `apps/web/tests/share-content.test.ts`(型・検証・`layoutTags`・`layoutPage`)、`share-dialog.test.tsx`(入力の出し分け・注意書き・説明)、`sticky-note-look.test.ts`(色の一致)、`privacy.test.tsx`(説明の文言)に追加
- Playwright: `e2e/diary-share.spec.ts` に追加(Canvas に渡した文字列・色・寸法)。`e2e/helpers/share.ts` に `fillStyle` の記録を追加

**Target Platform**: Chrome、Edge、Firefox、Safari の最新安定版。ファイルの共有に対応した環境(006)

**Project Type**: Web アプリ(npm workspaces: `apps/web`、`apps/server`、`packages/shared`)。本機能は `apps/web`・`e2e/`・`docs/adr/` だけ

**Performance Goals**: タグ 10 個の配置の計算は付箋1枚につき `measureText` 数回。描画の時間は文章の描画に比べて無視できる。上限の同時の場合でも画像は約 3,300px で、縮小は起きない(research.md §3)

**Constraints**:
- タグを HTML・SVG・DOM・属性・ファイル名・ログ・エラーメッセージに入れない(FR-006、FR-007)
- `ShareFields` の `tags?: never` を外さない(FR-008)
- 画像の配色は端末の配色によらず一定(006)
- CSP を変えない

**Scale/Scope**: 変更 `share-content.ts`・`render.ts`・`ShareDialog.tsx`・`tag-color.ts`・`PrivacyPage.tsx`・`e2e/helpers/share.ts`。新規 ADR 1件。サーバーの変更なし

## 扱うデータ・想定される脅威・対策(憲章 I)

### 扱うデータ

| データ | どこにあるか | 扱い |
|---|---|---|
| 日記のタグ(022、既存) | 自分の日記の応答 → 画面の state | 「1枚の画像」の入力(`PageShareFields.tags`)に写し、Canvas に文字として描く。保存・送信・ログ出力しない |
| タグを含む共有用の画像(JPEG の File) | タブのメモリ、プレビューの Object URL | 006 のまま。共有の完了・取り消し・失敗・閉じる・アンマウントで破棄。サーバーにも端末のストレージにも保存しない(FR-007) |
| 付箋の色の番号(0〜5) | 描画のたびに `tagColor()` で計算 | 保存しない。タグの文字を復元できない |
| 共有の履歴(タグを含めたかどうかを含む) | — | 記録しない(FR-007) |

新しく保存・送信するデータ・個人情報はない(憲章 II)。

### 想定される脅威と対策

| # | 脅威 | 対策 | 確認 |
|---|---|---|---|
| T1 | **タグの文字がスクリプト・マークアップとして解釈される**(`<script>`、`<img onerror>`、SVG の `foreignObject` 経由の描画) | タグは Canvas 2D の `fillText`・`measureText` にだけ文字列として渡す。HTML・SVG・DOM・`innerHTML` を使わない。ダイアログの DOM(注意書き・説明・`alt`)にタグの文字を入れない | E2E: `<b>太字</b>`・`<script>` のタグで `__canvasText` に書いたとおりの文字列が渡り、ダイアログにタグの文字がない(US2-4、SC-006)。単体: ダイアログの `textContent` にタグの文字がない |
| T2 | **守られていない値が描かれる**(保存の経路の不具合や改ざんで、上限超え・制御文字・未正規化のタグが応答に入る) | 描画前に `assertShareableTags`(`tagsSchema` + 正規化で不変)。満たさなければ描かず、一定の文言で失敗を示す。省いたり直したりしない(FR-006、憲章 VIII) | 単体: 11 個・21 文字・空・空白・制御文字・重複・`#旅行`・全角英数字のタグで投げる。投げた `Error` のメッセージにタグの文字がない。`share-dialog.test.tsx`: 失敗で共有されない。`share-render.test.ts`: 不正なタグで `renderPageImage` が一定の文言で拒否し、書体の読み込み・Canvas の作成をしない(tasks.md T011a) |
| T3 | **タグが「画像とテキスト」「テキスト」に混ざる**(022 FR-025 の破れ) | `ShareFields` の `tags?: never` を残し、`buildShareText` は `ShareFields` だけを受け取る。`ShareDialog` は2形式に `fields` だけを渡す | 単体: `PageShareFields` を `buildShareText` に渡すと型エラー(`@ts-expect-error`)。`share-dialog.test.tsx`: 2形式で `shareContent` に渡る内容・`toJpeg` の呼び出しにタグがない。E2E: 共有テキストにタグがない(SC-004) |
| T4 | **「1枚の画像」でタグを渡し忘れる・一部だけ描かれる**(FR-001 の破れ、憲章 VIII) | `PageShareFields.tags` を必須にする。`layoutTags` は全タグを返し、付箋の中で折り返しても文字を切り詰めない | 型検査(省略で型エラー)。単体: `notes.length === tags.length`、各付箋の文字をつなぐと `#` + タグ |
| T5 | **ID・ニックネーム・URL・タグ検索のリンクが画像に入る**(006 FR-008) | `PageShareFields` は `author`・`imageUrl`・`favorite` の `never` を引き継ぐ。タグは文字として描くだけで、リンク・URL を作らない | 既存の E2E(`bytes` と `__canvasText` に handle・id・email・`http` がない)を、タグ付きの日記でも実行 |
| T6 | **タグを含む画像が残る**(憲章 II) | 006 の破棄の仕組みをそのまま使う。新しい保存・キャッシュを作らない。共有の代わりにダウンロードさせない | 既存の E2E の `storageSnapshot` の比較を、タグ付きの日記でも実行(SC-005) |
| T7 | **タグの文字がログ・エラーに出る**(憲章 III、FR-007) | `assertShareableTags` のメッセージは一定。描画の失敗は `failsAsUserFacing` で一定の文言に置き換える。`console` を使わない | 単体: 投げた `Error` の `message` にタグの文字がない |
| T8 | **面積の上限を超えて描画に失敗する、または一部が切れる**(Safari) | タグの欄を含む全体の高さで `layoutPage` の縮小率を求め、全体を縮小する(006 T9)。何も省かない | 単体: 400 行 + タグ 10 個 × 20 文字で面積 ≤ 上限、`ruledLines` とタグの数が変わらない。E2E: 同じ条件で JPEG の面積 ≤ 上限、`__canvasText` に全タグ |
| T9 | **見せたくないタグが、気づかないまま共有先へ渡る**(spec「リスク」) | プレビューに渡す画像そのものを表示し、タグのある日記では「タグも画像に含まれます。」を示す。説明にも「タグ」を加える。確定しなければ何も渡らない(FR-011)。選ぶ操作を置かないことは人間の決定(Q1 = A) | `share-dialog.test.tsx`: 注意書き・説明の出し分け。E2E: プレビューの後に確定しないと `__shares` が空 |
| T10 | 新しい依存の脆弱性 | 依存を追加しない | `npm audit`(品質ゲート) |

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| 原則 | 判定 | 根拠 |
|---|---|---|
| I. セキュリティ最優先 | PASS | 上の節にデータ・脅威・対策を記載。タグは外部から入る値として、描画の直前に `tagsSchema` と正規化の不変で検証する(T2)。Canvas の `fillText` に文字列としてだけ渡し、マークアップとして解釈される経路を作らない(T1)。CSP を変えない。新しい外部への接続・権限・API はない |
| II. サーバー保存とデータの最小化 | PASS | タグを含む画像を保存しない。006 の破棄の仕組みをそのまま使い、保持期間はない(T6、FR-007)。共有の履歴を記録しない。「画像とテキスト」「テキスト」にはタグを含めず、共有する内容を必要な範囲にとどめる(T3)。新しい個人情報・保存項目はない |
| III. プライバシー保護 | PASS | 本人が1件ごとに明示的に操作し、プレビューで確かめて確定したときだけ、端末の共有機能へ渡す。ADR-0010 の解釈(サービスによる送信に当たらない)をタグへ広げ、その条件 1〜4・6 を保つ(ADR-0026)。サービスからタグを外部へ送る経路を作らない(FR-005)。共有できるのは自分の日記だけ(FR-009)。タグの文字をログ・エラーに出さない(T7) |
| IV. データの保全と可搬性 | PASS | 共有は取り消せない操作として、確定前にタグを含む画像そのもののプレビューと、「タグも画像に含まれます。」「取り消せません」の注意書きを示す(T9、FR-011)。確定せずに閉じれば何も渡らない。保存形式・エクスポートは変えない |
| V. TDD | PASS | tasks.md で、各実装タスクの前に失敗するテストのタスクを置く。既存テストの期待値は変えない(下の「既存テストの扱い」) |
| VI. KISS・YAGNI | PASS | 依存なし。型を1つ、純粋な関数を2つ(`assertShareableTags`・`layoutTags`)、色の定数を1つ加えるだけ。含める・含めないの設定、タグの選択、配置の設定は作らない |
| VII. DRY | PASS | タグの規則は `tagsSchema`、色の番号は `tagColor`、文字の折り返しは `wrapText`、縮小率は `layoutPage` の既存の1か所を使う。付箋の明るい配色は `TAG_NOTE_LIGHT_COLORS` を正とし、CSS との一致をテストで強制する(research.md §4)。006 の `COLORS`(紙・線)の重複は 006 の判断のまま |
| VIII. 明示的なエラー処理 | PASS | 検証に失敗したタグを省いたり直したりせず、画像を作らずに失敗として示す(T2)。書体の読み込みの失敗も失敗として示す(research.md §5)。`tags` の渡し忘れを型で防ぎ、空のタグとして黙って通さない(T4) |
| Web プラットフォーム要件 | PASS | ダイアログの操作・幅は 006 のまま。追加は1行の文と説明の文言だけで、キーボード操作・360px で横スクロールなし・WCAG 2.1 AA を保つ(FR-010)。既存の E2E(キーボード・360px・axe)をタグ付きの日記でも通す |
| 開発ワークフロー(ADR) | PASS(ADR-0026 を作成) | セキュリティに関わる設計判断(共有の内容の範囲の変更、描画前の検証)であり、採択済みの ADR-0010・ADR-0020 の決定の一部を置き換えるため、新しい ADR に記録する。憲章からの逸脱はない |

**再確認(Phase 1 の設計後)**: すべて PASS。違反はなく、Complexity Tracking は不要。

### 憲章への適合の要点(Spec Lead の依頼 2)

- **タグ文字列の描画前検証と無害化(憲章 I)**: `renderPageImage` の最初、書体の読み込みや Canvas の作成より前に `assertShareableTags` を呼ぶ。描画は `fillText` だけ(T1、T2)。
- **画像を保存しないこと(憲章 II)**: 006 の仕組み(メモリ上の File、Object URL の解放、アンマウントでの破棄、ダウンロードの代替なし)を変えずに使う。040 で新しい保存・キャッシュを作らない(T6)。
- **プレビュー確定後だけ共有すること(憲章 IV)**: `shareContent` を呼ぶのは「共有する」の確定の操作だけ(006 のまま)。プレビューは共有先へ渡すのと同じ File で、タグを含む。タグのある日記には注意書きを足す(T9)。

## 判断の記録(spec が計画に任せたこと、申し送りの論点)

- **型の締め出し(申し送り 1)**: `ShareFields` の `tags?: never` は残し、「1枚の画像」専用の `PageShareFields`(`tags` 必須)を加える。外すのは「1枚の画像」の入口だけで、「画像とテキスト」「テキスト」は型で締め出したまま(research.md §1)。
- **付箋の色(申し送り 2)**: 037 の `tagColor` の番号 → 明るい配色の6色。端末が暗い配色でも明るい色で描く。色の値は `TAG_NOTE_LIGHT_COLORS` を正とし、CSS との一致をテストする(research.md §4)。
- **上限の同時の場合(申し送り 3)**: タグ 10 個・各 20 文字 + 文章 400 文字で、画像は約 1080 × 3,286px、面積は上限の約 21% で縮小なし。改行の多い文章と重なって上限を超える場合は、タグを含む全体を 006 と同じ式で縮小し、何も省かない(例: 400 行 + タグ上限で scale = 0.7484)。単体と E2E の両方で確かめる(research.md §3)。
- **配置・寸法**: 罫線の文章欄の下、ページの枠の中。付箋の文字 36px、1行の付箋の高さ 68、横の間隔 16、行の間隔 20、欄の上の余白 24・下の余白 8。表記は `#` + タグ(research.md §3)。
- **傾き・影**: 037 と同じ4通りの傾き(−1.5°・+1°・−0.75°・+1.5°)。影は Canvas の1層で近似(`rgb(0 0 0 / 0.3)`、y 4、ぼかし 6)。糊の帯 8px(research.md §3、§4)。
- **注意書き・説明**: タグのある日記の「1枚の画像」だけ。タグのない日記は 040 より前と同じ表示(research.md §6)。
- **ADR(申し送り 4)**: ADR-0026 で、022 FR-025(ADR-0020 決定 5)を「1枚の画像」について置き換えること、006 の解釈(ADR-0010)をタグへ広げ、条件 5 を置き換えることを記録する(research.md §8)。

## 既存テストの扱い(憲章 V)

既存のテストの期待値は変えない。次は変えずに通すことを tasks.md の各区切りで確かめる。

- `apps/web/tests/share-content.test.ts`: `share fields exclude tags`(`ShareFields` に `tags` を渡すと型エラー)は、`ShareFields` を変えないためそのまま通る。`layoutPage` の既存の確認は `tagsHeight` の既定値 0 で同じ値になる。
- `apps/web/tests/share-dialog.test.tsx`: `renderPageImage` の呼び出しの確認は `expect.objectContaining` のため、`tags` が加わっても通る。テストの日記は `tags: []` のため、説明の文言(「日付、天気、文章を1枚の画像にまとめます」)と注意書きの確認はそのまま通る。
- `apps/web/tests/sticky-note-look.test.ts`・`tag-color.test.ts`: 変えない。CSS との一致の確認は新しいテストとして足す。
- `e2e/diary-share.spec.ts`: 既存のテストの日記はタグを持たない(`seedDiary` の `tags` を省略)ため、`__canvasText` の確認(固定の文字列 + 文章の行)はそのまま通る。
- `e2e/diary-tags-search.spec.ts`・`e2e/notebook*.spec.ts`: 共有の内容を見ないため影響しない。

上にない既存テストが失敗した場合は、実装を止めて、この節に理由を追記してから進める。

## Project Structure

### Documentation (this feature)

```text
specs/040-share-image-tags/
├── spec.md              # 仕様(確定)
├── plan.md              # この計画
├── research.md          # Phase 0: 設計上の決定と根拠
├── data-model.md        # Phase 1: 保存するデータはない。一時的な値の形
├── quickstart.md        # Phase 1: 動作確認の手順
├── contracts/
│   └── share-ui.md      # Phase 1: モジュールと画面の約束(API は変更なし)
├── checklists/
│   └── requirements.md  # 仕様の品質チェック(既存)
└── tasks.md             # Phase 2(/speckit-tasks で作成)

docs/adr/
└── 0026-share-image-tags.md   # 新規(提案)
```

### Source Code (repository root)

```text
apps/web/
├── src/
│   ├── lib/
│   │   └── tag-color.ts                 # 変更: TAG_NOTE_LIGHT_COLORS を追加
│   ├── features/share/
│   │   ├── share-content.ts             # 変更: PageShareFields、assertShareableTags、TAG_NOTE、layoutTags、layoutPage の tagsHeight
│   │   ├── render.ts                    # 変更: renderPageImage の入力の型、検証、書体、付箋の描画
│   │   └── ShareDialog.tsx              # 変更: pageFieldsOf、ShareSource、注意書き・説明の出し分け
│   └── features/legal/
│       └── PrivacyPage.tsx              # 変更: 「共有」の節の文言
└── tests/
    ├── share-content.test.ts            # 追加
    ├── share-dialog.test.tsx            # 追加
    ├── share-render.test.ts             # 新規: renderPageImage が描画前に検証する(tasks.md T011a)
    ├── sticky-note-look.test.ts         # 追加(CSS と TAG_NOTE_LIGHT_COLORS の一致)
    └── privacy.test.tsx                 # 追加

e2e/
├── helpers/share.ts                     # 変更: fillStyle の記録(__canvasFills)を追加
└── diary-share.spec.ts                  # 追加
```

**Structure Decision**: 既存の `apps/web/src/features/share/` の構成に合わせる。配置の計算は `share-content.ts`(DOM と Canvas に依存しない純粋な関数の置き場所。006)、描画は `render.ts`。色の値は付箋の色の番号と同じ `lib/tag-color.ts` に置く(閲覧画面と共有画像の両方の知識のため)。サーバー・`packages/shared` は変えない。

## Complexity Tracking

違反なし。

## 実装中の追記: 既存テストの期待値の更新(憲章 V)

tasks.md の「一覧にない既存テストが失敗した場合」ではなく、一覧のファイルの中の既存の確認 2 件が、040 の仕様どおりの変更で必ず失敗するため、同じ強さのまま期待値を新しい仕様に合わせた(緩めていない)。

- `apps/web/tests/share-dialog.test.tsx` の「renders the page image without fetching or passing a picture」: `renderPageImage` の入力は FR-001 により、タグのない日記でも `tags: []` を持つ。`toEqual` の期待値に `tags: []` を加えた(キーの厳密な一致は保つ)。
- `apps/web/tests/privacy.test.tsx` の「explains sharing…」: research.md §7 と T011 は「文章だけ」の言い方をやめることを定めている。`/文章だけ/` の確認を `/文章です/` に変えた。
