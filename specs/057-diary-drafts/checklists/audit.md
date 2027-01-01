# 監査記録: 057-diary-drafts(Spec Auditor)

- **日付**: 2026-12-31
- **対象**: `spec.md`、`plan.md`、`research.md`、`data-model.md`、`contracts/`、`tasks.md`、`docs/adr/0030-diary-draft-status.md`(コミット `be05175`)
- **基準**: `.specify/memory/constitution.md` v4.0.0
- **判定**: **承認**(Critical・High なし。Medium 3 件・Low 5 件を Implementer への申し送りとする)

## 1. 憲章との整合(plan の Constitution Check の確認)

| 原則 | plan の判定 | 監査の結果 |
|---|---|---|
| I. セキュリティ | PASS | 一致。扱うデータ・脅威 T1〜T15・対策・確認のテストがある。外から届く `draft` の値(フォーム・インポート)を検証する(T007・T030)。新しい依存・外部への通信・CSP の変更はない |
| II. サーバー保存・最小化 | PASS | 一致。状態は `content_enc` の中で、固定長の `0`/`1`(T10)。平文の列は退けた(ADR-0030)。個人情報は増えない。削除・退会で行ごと消える(T018) |
| III. プライバシー | PASS | 一致。本人以外の経路は research.md §3 の表で洗い出され、コードと照合して漏れはなかった(§3)。共有は下書きで出さない(FR-007)。ログに状態・内容を出さない(T007 の `log-safety`) |
| IV. 保全・可搬性 | PASS | 一致。既存の形式(008 前・010〜021・022〜056)の行を使う移行のテスト T003 がある。エクスポートは `schemaVersion` 7、旧形式は公開済みとして取り込む。削除の確認は今のまま |
| V. TDD | PASS | 一致。各実装タスクの前に失敗するテストのタスクがある。既存テストの期待値の変更理由は tasks.md 冒頭に記録されている。ただし T010 は実装なしでも通る(M1) |
| VI. KISS・YAGNI | PASS | 一致。DDL・依存の追加なし。新しいエンドポイントは `GET /me/drafts` だけ |
| VII. DRY | PASS | おおむね一致。規則 `isDiaryVisibleTo` は view-policy.ts の1箇所。検索だけは独自の走査のループを残す(M3) |
| VIII. エラー処理 | PASS | 一致。不正な `draft` は補わず例外(T15)。`draft` なしを公開済みと読むのは FR-023 で定義された扱い |

憲章の変更は不要と判断した。

## 2. 観点別チェック

### セキュリティ・プライバシー

- [x] 本人以外の閲覧(日付・ハンドル指定)は、存在しない場合と同じ 404(T005・T008)
- [x] 一覧・件数・カーソル・`latestDate`・`hasOlder`/`hasNewer`・カレンダーの印から存在が漏れない(T008)
- [x] 反応の追加は本人を含めて拒む(`resolveReactableDiary`、T008)
- [x] 状態の変更は本人だけ(`:handle` を受け取らない書き込み、T007・T018)
- [x] 公開済みを下書きに戻す要求は 409 で、何も書き込まない(T018)
- [x] 内容を表示する箇所の無害化: 新しく表示するのは固定の文字「下書き」と既存の項目だけで、既存の描画(React のエスケープ)のまま。HTML として挿入する箇所は増えない
- [x] 外部への通信・新しい外部依存なし(research.md §12)
- [x] ログ・エラーに内容・状態を出さない(T007、T13)

### データ(暗号化・削除・エクスポート)

- [x] 新しく扱うデータ(状態)は暗号化される(`content_enc`、T034 の `verify:encryption`)
- [x] 削除・退会の対象になる(行ごと。T018 の `account-delete`)
- [x] エクスポート・インポートの対象になる(T029〜T032、SC-005)
- [x] 既存データの移行テストがある(T003、FR-023)。経路ごとの確認は M2

## 3. SC-001: 本人以外の経路と `scanViewableDiaries`

`apps/server/src` の中で `diaries` を読むコード(`from(diaries)`・`innerJoin(diaries`)をすべて洗い出し、research.md §3 の表と照合した。

| 経路 | 計画の扱い | 結果 |
|---|---|---|
| `social/feed.ts` `page`(フィード・`?date=`・利用者の画面) | `scanViewableDiaries` | OK |
| `social/feed.ts` `followingDiaryDates`(カレンダーの印) | `scanViewableDiaries` | OK |
| `social/notebook.ts` `coverPage`・`rowsWhere`・`existsWhere`・ノートの `max(diaryDate)` | `scanViewableDiaries` | OK |
| `diaries/search.ts` | 独自の走査のループの中で `readDraft`・`isDiaryVisibleTo` を適用 | OK(規則は1箇所。走査は別。M3) |
| `diaries/routes.ts` 閲覧・画像、`reactions/routes.ts` 一覧・追加 | `resolveViewableDiary`・`resolveReactableDiary`(1件の判定) | OK |
| `diaries/routes.ts` `/me/diaries`、`own-list.ts`、`tags.ts`、`export.ts`、`repository.ts` | 本人の行だけ | 除外不要 |
| `reactions/repository.ts` `countUnreadReactions` | 本人の日記の反応だけ | 除外不要 |
| `platform/db/verify-restore.ts` | 運用の復号の確認(応答を返さない) | 対象外 |

本人以外に向けた経路で、第2段を通らないものはない。「すべて `scanViewableDiaries` を通る」は文字どおりではなく、検索は独自の走査、1件の閲覧は `resolveViewableDiary` を通る。どれも規則は view-policy.ts の `isDiaryVisibleTo` だけを使う。

## 4. 受け入れ条件とタスクの対応

FR-001〜FR-023、SC-001〜SC-005、US1〜US4 のすべてに、テストのタスクと実装のタスクがある(tasks.md の対応表を確認した)。対応するタスクがない受け入れ条件はない。

## 5. 指摘

### Critical

なし

### High

なし

### Medium

- **M1(tasks T010・T017 / contracts/ui.md §3 / research.md §10)いいね・コメントのアイコンを消す部品が違う**
  いいね・コメントのアイコンは `OwnDiaryIcons` ではなく `apps/web/src/features/reactions/CardReactions.tsx` が描く(`OwnDiaryIcons` は、みんなの日記・お気に入り・編集・削除・共有の5つで、`CardReactions` の `actions` に渡される)。このままでは、T010 の「いいね・コメントが出ない」は実装なしでも通り(憲章 V の失敗の確認ができない)、閲覧画面(`DiaryWithIcons`)・自分のノート・一覧(`DiaryListItem`)では、下書きにも「♡ 0」とコメントのリンクが残る。コメントの画面では、本人が書き込んでもサーバーが 404 を返す。
  **対応**: T010・T017 で、いいね・コメントの非表示を `CardReactions`(`diary.draft` のとき、いいね・いいねした人・コメントのリンクを出さない)で行い、テストを `apps/web/tests/` の `CardReactions` の単体テスト(閲覧画面・ノート・一覧の3つの呼び出し元を含む)に置く。共有の非表示(FR-007)は今の計画どおり `OwnDiaryIcons` / `OwnDiaryActions` でよい。「今と同じ 7 つ」は `CardReactions` の2つ(いいね・コメント)と `OwnDiaryIcons` の5つを合わせた数なので、テストは `CardReactions` に `OwnDiaryIcons` を渡した組み合わせで書く。
- **M2(tasks T003・T008 / research.md §2)既存データの経路ごとの見え方(SC-004)のテストが抜けている**
  research.md §2 は「既存の形式の行が、承認済みフォロワーにも導入前と同じ経路(閲覧・フィード・ノート・カレンダーの印・検索)で見える」ことを移行のテストで確かめるとしているが、T003 の項目は `readStored` の解釈と暗号文だけで、経路ごとの確認がない。T003 は経路を走査に置き換える前(Phase 2)にあるため、置き換えた後に確かめる場所が要る。
  **対応**: T008 の `draft-visibility.test.ts` に、008 より前・010〜021・022〜056 の形式で直接書き込んだ A の行が、B の閲覧・フィード・`?date=`・ノート(表紙・ページ)・カレンダーの印・検索に、下書き導入前と同じく現れることを加える。
- **M3(research.md §3 / plan.md Constitution Check VII)検索だけ走査が別**
  検索は `scanViewableDiaries` を使わず、既存の走査のループに `readDraft`・`isDiaryVisibleTo` を足す計画になっている。規則は1箇所なので憲章 VII の違反ではないが、「走査を経路が共有する」(research.md §3 の根拠)とは食い違う。
  **対応**: 実装で、`scanViewableDiaries` に照合の述語(`matches`)を渡せるようにして検索も通すか、通さない理由(例: 照合の後で `limit` を数えるため)を `search.ts` のコメントと ADR-0030 の実装結果に記録する(憲章 VII「解消しない理由を記録」)。

### Low

- **L1(T008)** `GET …/reactions/:reactionId/avatar`・コメントの削除・既読にする要求は research.md §3・contracts/api.md の対象だが、T008 の項目に書かれていない。`resolveViewableDiary` を共有するため漏れの恐れは小さいが、1つずつ 404 を確かめるとよい。
- **L2(T005 の番人のテスト)** ファイルの一覧を固定する方式では、一覧にあるファイルの中で新しく `diaries` を読む箇所が増えても検知できない。T008 の経路ごとの比較で補われることを前提にする。
- **L3(性能・推測)** 第2段で除く行が多いほど走査が長くなり、応答時間から下書きの多さが推測できる可能性がある。下書きが少ない前提(research.md §4)で、受け入れられるリスクとして ADR-0030 の影響に一言書くとよい。
- **L4(T033)** カレンダーの印は「上限なし」の走査になる。フォロー中の人数が多い場合の計測(表紙の一覧と同じ 10 人)を T033 に明記するとよい。
- **L5(contracts/ui.md §1)** 新規の画面で日付を下書きのある日付に変えたときは 409 `diary-exists` とリンクで扱う、となっている(research.md §7)。SC-002 の「追加の操作なし」は今日の日付・案内からの操作の場合だけが対象なので矛盾はないが、E2E(T022)で 409 のリンクから下書きの続きを書けることも確かめるとよい。

## 6. 結論

憲章 II・III・IV・VII と plan の Constitution Check は一致している。本人以外の経路はすべて第2段の規則を通る。既存データの移行テスト(FR-023)は T003 にある。Medium 3 件は実装のタスクの中で直せる範囲で、設計の変更は要らない。**承認し、Implementer に引き継ぐ。**
