# 監査記録: 日記のページを、実物の日記帳(ノート)に近い見た目にする

**Feature**: [spec.md](./spec.md) | **監査日**: 2026-12-13 | **監査者**: Spec Auditor | **対象コミット**: `759ac98`

**判定**: **承認**(Critical・High なし、憲章違反なし)。Medium 3件・Low 5件を、実装時の申し送りとして残す。tasks.md(T001〜T013)はこのまま実装に進めてよい。

## 1. 対象と方法

- 対象: `spec.md`、`plan.md`、`research.md`、`data-model.md`、`contracts/ui.md`、`quickstart.md`、`tasks.md`、`reference/README.md`、`docs/adr/0023-ring-notebook-page-decoration.md`、`.specify/memory/constitution.md`
- 方法: `/speckit-analyze` の観点(重複・曖昧さ・不足・憲章・網羅性・不整合)で突き合わせた。成果物にあるコードの記述は、実際のコードで確かめた。
- `/speckit-checklist` は作らなかった。新しく扱うデータ・外部依存・外部通信がなく、security・privacy・data-portability の観点は下の §3 の確認で足りるため。

### コードで確かめたこと

| 成果物の記述 | 確認結果 |
|---|---|
| 本番の CSP は `img-src 'self' blob:`、`default-src 'none'`、`style-src 'self'`、`font-src 'self'` | 一致(`apps/server/src/platform/security.ts:6-10`)。`app.use('*', securityHeaders)` で静的配信にも付く(`apps/server/src/app.ts:59`) |
| 静的配信の MIME に `.svg` → `image/svg+xml`、`/assets/` は `immutable` | 一致(`apps/server/src/platform/static.ts:10,26-29`) |
| `vite.config.ts` のビルドの設定に `assetsInlineLimit` の指定がない(既定の 4KB 未満は `data:` に埋め込まれる) | 一致(`apps/web/vite.config.ts:9`)。`command !== 'serve'` の分岐で `build` を返すため、T002 (d) の評価方法で値を取り出せる |
| `.diary-page` は `max-width: 36rem`、`padding: 1rem`、`border-radius: 1.5rem`、紙 `#e6e6e6` | 一致(`apps/web/src/styles.css:339-357`)。全体に `box-sizing: border-box`(`:35-37`) |
| `.notebook__stage` は `overflow-x: clip`、`.notebook__leaf` は `overflow: hidden` | 一致(`styles.css:1110,1125`) |
| `--bg` はライト `#fbf8f1`、ダーク `#1d1a16` | 一致(`styles.css:3,21`) |
| すべての画面が `article.diary-page` を使う | 一致。記入は `DiaryEditor.tsx:323`、閲覧・一覧・ノート・検索は `DiaryCard`(`DiaryView.tsx:21`)経由。いいね・「この日記を開く」は `article` の外(`DiaryListItem.tsx:26-35`)なので、装飾が重なる心配はない |
| 本番用ビルドの E2E は `https://localhost:4173`(`vite preview`) | 一致(`playwright.config.ts:34-35`、`e2e/performance.spec.ts:8`) |

## 2. 依頼された3点の判断

### 2.1 SC-001 を T013 のスクリーンショットによる人間の確認で代えること → 妥当

- SC-001(試用者の8割が「実物に近い」と評価)は、リリース後の利用者の評価であり、作って確かめられる成果ではない。`/speckit-analyze` の基準でも、この種の成果指標はタスクの網羅性の対象外である。
- 「参考画像に近い」ことの客観的な部分(リング・綴じ穴・角の丸み・紙の重なりと影、めくれた角などがないこと)は、C2〜C12 と T004・T006 で自動テストになっている。主観の評価だけが残り、それを T013 で人間に渡すのは適切。
- 注意(L1): SC-001 は実装の完了時点では「未検証」である。PR の説明に、SC-001 は人間の評価待ちと明記すること。

### 2.2 `assetsInlineLimit: 0` と CSP を変えない方針(ADR-0023) → 妥当。本番の CSP で装飾は拒否されない

- CSS の `background-image: url(...)` は CSP の `img-src` で制限される。`assetsInlineLimit: 0` で SVG は `/assets/notebook-ring-<hash>.svg` として同じ配信元から配られるため、`img-src 'self'` で許可される。スタイルシート自体も同じ配信元(`style-src 'self'`)。
- 逆に、指定しないと Vite が 1KB 程度の SVG を `data:` URL に埋め込み、本番だけで拒否される(装飾が消える)。plan の分析は正しい。
- CSP に `data:` を足さない判断は、憲章 I(セキュリティ最優先)に合う。
- SVG を直接開いた場合も、静的配信に付く CSP(`default-src 'none'`、`script-src 'self'`)と、T2 の禁止要素のテストで守られる。
- 注意(L2): `vite preview`(4173)は本番の CSP ヘッダーを付けないため、E2E は「CSP で拒否されないこと」そのものではなく、「`data:` でなく同じ配信元の `.svg` であること」で間接的に確かめている。上の理由で、この代わりの確認で十分と判断した。

### 2.3 文章欄の幅の基準を T001 の実測で決めること → 方針は妥当。ただし計画の計算に誤りあり(M1)

- 変更前に実測して定数にする方法は妥当(テストが「今の表示」を基準にでき、推定値に頼らない)。
- ただし、計画どおりの値では 1280px の基準(差 1px 以内)を満たさない(M1)。

## 3. 判定基準の確認

| 観点 | 結果 |
|---|---|
| 受け入れ条件のうち、対応するタスクがないもの | なし。US1-1〜US3-4、FR-001〜FR-015、SC-002〜SC-007 はすべて tasks.md の対応表にあり、内容を確かめた。SC-001 は §2.1 のとおり |
| 内容を表示する箇所の無害化 | 表示の方法を変えない(FR-015、plan T5)。装飾に日記の内容を使わない。既存のテストで確かめる。問題なし |
| 新しいデータの暗号化・削除・エクスポート | 新しいデータなし(FR-014、data-model)。対象外 |
| 外部への通信・新しい外部依存 | なし。SVG は同じ配信元(FR-013、T1)、依存の追加なし(research §9)。T011 で外部への要求 0 件を確かめる |
| 憲章 I〜VIII・Web 要件・開発の流れ | 違反なし。plan に扱うデータ・脅威・対策(T1〜T7)あり。TDD の順序(T002→T003/T004、T005→T006、T009→T010)も守られている |

## 4. 指摘

### Critical / High

なし。

### Medium(実装時に直す。いずれもタスクの範囲内で直せ、計画のやり直しは不要)

- **M1: 1280px で文章欄が 002 より 2px 狭くなり、C13(差 1px 以内)を満たさない**(`data-model.md` の `--page-max`、`research.md §6`)
  - 原因: 全体が `box-sizing: border-box` のため、新しく付ける縁 1px × 左右 2px の分も、ページの幅から引かれる。002 の内容の幅 = 36rem − 2rem = 34rem。計画の値では 37rem − (2rem + 1rem) − 2px = 34rem − 2px。
  - 直し方: `--page-max` を `calc(37rem + 2px)` にする(縁の分を足す)。T006 で、T005 の C13 が通ることを確かめる。tasks.md の「値は C1〜C17 を満たす範囲で調整してよい」の範囲内の変更として扱い、data-model.md の表も同じコミットで直す。
- **M2: `::before` の高さがページの外枠より 2px 低くなり、C5(差 1px 以内)を満たさない**(`contracts/ui.md` の「CSS の構成」)
  - 原因: 絶対配置の `top: 0; bottom: 0` は縁の内側(padding box)が基準のため、高さ = 外枠 − 上下の縁 2px。`left` では縁の 1px を補っているが、上下は補っていない。
  - 直し方: `top: -1px; bottom: -1px` にする(`left` と同じ考え方)。または C5 の比較の相手を `clientHeight` にする。リングが紙の上端から下端まで並ぶ、という spec の意図に合うのは前者。
- **M3: T009 (1) の「`--ring-pitch` の計算値が `24px`」は、この方法では確かめられない**(`tasks.md` T009)
  - 原因: `@property` で登録していないカスタムプロパティは、`getComputedStyle` で `1.5rem` のような指定どおりの文字列が返り、`24px` にならない。
  - 直し方: `::before` の `backgroundSize` が `33.6px 24px`(= `--ring-tile-w` `--ring-pitch` の計算値)であること、または `::before` の `width` が `33.6px` であることで確かめる。テストを書く時点で失敗することを確かめる点は変わらない。

### Low(記録のみ)

- **L1**: SC-001 は実装の完了時点では未検証。PR の説明に「人間の評価待ち」と書く(§2.1)。
- **L2**: 本番の CSP の下での表示は、E2E では間接的にしか確かめられない(§2.2)。`quickstart.md` の手動確認で、本番の構成(サーバー経由)で開いてブラウザのコンソールに CSP 違反が出ないことを1度見ておくとよい。
- **L3**: 紙の束の影(3つ目の `box-shadow`)は右へ約 0.875rem 広がるが、右の外側の余白は狭い画面で `--stack-depth`(0.375rem)だけのため、ノート(`.notebook__stage` の `overflow-x: clip`)の中では影の右端が切れる。横スクロールにはならず、文字にも影響しないので許容する。T013 のスクリーンショットで見た目を確かめる。
- **L4**: T001 の基準値は、どのブラウザ(Playwright のプロジェクト)で測ったかもコメントに書く。360px の幅はスクロールバーの有無でブラウザごとに少し変わりうる(1280px は `--page-max` で決まるため変わらない)。
- **L5**: C7 の「見出し」は、閲覧・一覧では `.diary-page__heading`、記入画面では `.diary-page__year` である(`DiaryEditor.tsx:324`)。T005 では記入画面の `.diary-page__year` を比べる。
- **参考(人間への確認待ち)**: `reference/README.md` に参考画像の入手元サイト名がない(FR-012 の「出典の記録」は、提供者と利用許可までは記録済み)。Spec Lead が人間に質問済みで、承認を止めるものではない。

---

# 再監査: ページめくりの追加(US4、FR-016〜FR-022、SC-008・SC-009)

**監査日**: 2026-12-13 | **監査者**: Spec Auditor | **対象コミット**: `2138ed5`

**判定**: **承認**(Critical・High なし、憲章違反なし)。Medium 1件・Low 5件を、実装時の申し送りとして残す。T014〜T023 はこのまま実装に進めてよい。

## 5. 対象と方法

- 対象: spec.md(US4、FR-016〜FR-022、SC-008・SC-009、Clarifications の追加分)、plan.md(T8〜T10、Constitution Check)、research.md §12〜§18、data-model.md(`--ring-axis`、`turnLayers()`)、contracts/ui.md(ページめくりの契約、C18〜C30)、tasks.md(T014〜T023、対応表、既存テストの変更の記録)、quickstart.md §7
- コードで確かめたこと: 見出し(`.diary-page__heading`)とタグ(`DiaryTags`)は `article.diary-page` の中にあり、いいね・コメントの行(`CardReactions`)と「この日記を開く」は外にある(`DiaryView.tsx:21-58`、`DiaryListItem.tsx:26-35`)。`LEAF_TIMEOUT_MS = 1000` で、めくり始めから 1000ms たつと `turnEnded` で枠が片付けられる(`Notebook.tsx:34,215-224`)。

## 6. 依頼された4点の判断

### 6.1 FR-016・FR-020・US4-3/5・SC-008 と research §18・C18〜C30 の言い回し → 一致

| spec | research / contracts | 判定 |
|---|---|---|
| FR-016「紙1枚だけ。紙の中の見出し(日付・星・書いた人)・タグを含む。紙の外(いいね・コメントの行、「この日記を開く」)を回さない」 | §12(写しは `DiaryCard` = `article.diary-page` 1枚。`DiaryListItem`・`CardReactions` を写さない)、§18、C18・C19・C20 | 一致 |
| FR-020「ノートの外の相手のページの見出し・めくるボタン・いいね・コメントの行・共通のメニューに重ならない。リングより左に描かない。横スクロールなし。真横で消す」 | §12(枠を紙の外枠で `overflow: clip`、-90deg まで)、§16 (4)(5)、C24・C25 | 一致。枠は紙の外枠に合わせるため、FR-020 の「紙と紙の束の範囲」より狭く、条件を満たす側 |
| US4-3「見出しとタグは紙と一緒に返り、いいね・コメントの行は回らない」 | C18(枠の中にいいね・コメントの行がない)、C19 | 一致 |
| US4-5「ノートの外の見出し…に重ならず、リングより左にはみ出さない」 | C24(枠の左端 ≥ 紙の外枠の左端) | 一致 |
| SC-008 (1)〜(5)、100・200・300ms、360px・1280px | §16 1〜5、C20〜C25 | 一致 |

- research §18 の1つ目の箇条書きは、修正前の spec の文言を説明したまま残っている(L6)。見出しに「spec に反映済み」とあるため、誤解のおそれは小さい。

### 6.2 紙の外の要素・紙の中の要素の扱いと FR-008 → 矛盾なし。解釈も妥当

- めくる紙は既存の `DiaryCard` をそのまま写すため、紙の中の構成(002 FR-001〜FR-005、021 の書いた人、022 のタグ)は変わらない。FR-008 を守れる唯一の解釈である。
- 実物のノートでも、紙に書かれたものは紙と一緒に返る。QA の差 1・5 が問題にしたのは、いいね・コメントの行とノートの領域全体を覆う板であり、この解釈で解消される。人間の回答 B の趣旨(紙1枚だけが返り、周りの部品に重ならない)も変わらない。

### 6.3 SC-008 の測り方を T020 で確かめられるか → 確かめられる。ただし片付けのタイマーへの対処が必要(M4)

- アニメーションを `pause()` して `currentTime` を指定する方法は、時間に左右されない。`getAnimations()` は CSS のアニメーションも返し、3つのエンジンで使える。C20〜C25 の測り方は、各条件を直接測っている。
- ただし、`pause()` しても `LEAF_TIMEOUT_MS`(1000ms)の `setTimeout` は止まらない。100・200・300ms の各時点で多くの `evaluate` を往復すると、webkit・firefox では 1000ms を超えて、測っている途中で枠が消えるおそれがある(M4)。

### 6.4 SC-009 を人間の確認に回すこと → 妥当

- SC-001 と同じく、リリース後の利用者の評価であり、作って確かめられる成果ではない。客観的な部分(紙1枚、軸、向き、リングが動かない、重ならない)は SC-008 と C18〜C30 で自動テストになっている。T023 のスクリーンショットで人間に渡すのは適切。

## 7. 判定基準の確認(追加分)

| 観点 | 結果 |
|---|---|
| 受け入れ条件のうち、対応するタスクがないもの | なし。US4-1〜9、FR-016〜FR-022、SC-008 は T014〜T021 に対応する。SC-009 は T023(§6.4) |
| 内容を表示する箇所の無害化 | 写しも既存の `DiaryCard`(React の文字列として描画)。`dangerouslySetInnerHTML` を使わない(plan T10)。問題なし |
| 新しいデータの暗号化・削除・エクスポート | 新しいデータなし。写しはメモリ上の描画だけ(plan T9) |
| 外部への通信・新しい外部依存 | なし(依存の追加なし。ADR-0022 の決定6のまま) |
| 憲章 V(既存テストの変更) | 4件とも理由が記録され、新しい振る舞い(FR-018)に合わせた変更で、期待値を緩めていない。テスト → 実装の順(T014→T015、T016→T017、T018→T019、T020→T021)も守られている |
| アクセシビリティ | 枠は `aria-hidden`・`inert`・`pointer-events: none`(plan T8、C18)。操作・読み上げは 023 のまま(FR-022) |

## 8. 指摘(追加分)

### Critical / High

なし。

### Medium

- **M4: T020 で、止めて測っている途中に、`LEAF_TIMEOUT_MS`(1000ms)の片付けで枠が消えるおそれがある**(`tasks.md` T020、`research.md §16`)
  - 原因: `Animation.pause()` は CSS のアニメーションだけを止める。`Notebook.tsx` の `setTimeout(…, LEAF_TIMEOUT_MS)` は止まらないので、めくり始めから 1000ms で `turnEnded` が走り、`.notebook__turn` が取り除かれる。
  - 直し方: 次のどちらかにする。(a) めくる前に `page.clock.install()` で時計を止め、測り終わってから `play()` と `page.clock.runFor()` で片付けを確かめる。(b) 3つの時点の測定を1回の `page.evaluate` の中でまとめて行い、往復を減らす。安定するのは (a)。テストの書き方だけの変更なので、tasks.md の範囲内で直してよい。

### Low(記録のみ)

- **L6**: research.md §18 の1つ目の箇条書きは、修正前の FR-016 の文言を説明している。次に research.md を直すときに「修正前の spec は…」と書き添える。
- **L7**: plan.md の Constitution Check の VI の根拠欄に「React の部品・DOM を変えず」が残っているが、ページめくりでは `Notebook.tsx` の DOM を変える(判定欄の括弧書きには追加分が書かれている)。文言のずれだけで、判定には影響しない。
- **L8**: C22 で角度を求めるとき、`perspective()` を含む行列からは cos だけでは向き(正負)が分からない。sin の成分(`m13` または `m31`)の符号も使って、「次」が負の角度であることを確かめる。
- **L9**: 白紙の紙(`.notebook__leaf--blank`)の軸は `0.7rem` の固定値で、`--ring-pitch` が 1.5rem になる幅 30rem 以下(軸 0.525rem)とずれる。仮のページへのめくりに限られ、C21 の対象外なので許容する。合わせるなら `.notebook__stage` にも `--ring-axis` を定義する。
- **L10**: 遠近による見かけの拡大(-30deg 付近で約 1.2 倍)は枠で切り取られるため、めくる途中の紙の上下と右端が平らに切れて見える。FR-020 を満たすための想定どおりの動きだが、SC-009 の印象に関わるため、T023 のスクリーンショットで人間に見てもらう。目立つ場合は、`perspective()` の距離を大きくして拡大を抑える(見た目だけの調整)。
- 参考: SC-008 の「Chrome・Safari・Firefox」は Playwright の chromium・webkit・firefox で代える。webkit は Safari と完全には同じではないため、quickstart §7 の手動確認で Safari の実機を1回見る。
