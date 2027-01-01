# 仕様監査の記録: 「下書き」ラベルの場所(058)

**監査した人**: Spec Auditor
**日付**: 2027-01-01
**監査した版**: `f8e318b`(`058-fix-draft-label-position`)
**対象**: spec.md、plan.md、tasks.md、research.md、data-model.md、contracts/ui.md、quickstart.md
**判定**: **承認**(Critical 0・High 0・Medium 2・Low 4)。Medium の 2 件は、実装担当が T005・T008 を行うときに対応する

## 1. コードと照らし合わせたこと

文書に書かれた前提が、今のコードと合っているかを確かめた。

- [x] `.diary-page__meta` は `grid-template-columns: auto minmax(0, 1fr)`、`.diary-page__day` は `white-space: nowrap`。057 の `.diary-page__day { flex-wrap: wrap; row-gap: 0.125rem; }`、`.draft-label { margin-left: 0.5rem }` がある(`apps/web/src/styles.css`)。崩れの原因の説明(research.md §1)はコードと合う
- [x] `DiaryCard` はラベルを `day` に置き、見出しは `header.diary-page__heading`(`h2`・`FavoriteStar`・`p.diary-page__author`)。`FavoriteStar` はお気に入りでないとき `null`、お気に入りのとき `span`。T004 の子の並び(`['h2', 'p']` / `['h2', 'span', 'p']`)と合う
- [x] `DiaryForm` の見出しは `<p className="diary-page__year">`、ラベルは `day` の中(`serverDraft` のとき)
- [x] 場所を前提にする既存の単体テストは、tasks.md が挙げる 2 件(`diary-editor.test.tsx` 1669 行目、`draft-label.test.tsx` 13 行目)だけ。`e2e/diary-drafts.spec.ts` の 71・131・161 行目は場所を前提にしていない
- [x] `.diary-page__day` の文字を確かめる既存のテスト(`diary-page`・`diary-view`・`notebook-today`・`e2e/diary`・`e2e/my-notebook-today` など)は公開済みか新規の画面で、ラベルがない。日付欄からラベルを出しても変わらない
- [x] `e2e/diary-author-icon.spec.ts` の `expectHeadingOrder` は、日付・星・アイコンの前後だけを確かめる。最後にラベルを足しても変わらない
- [x] E2E の補助(`seedUser`・`seedDraft`・`seedStyledDiary`、`e2e/helpers/seed-session.ts`)と `e2e/fixtures/photo-with-gps.jpg` がある

## 2. 受け入れ条件・要件とタスクの対応

| spec | タスク | 結果 |
|---|---|---|
| US1-1〜US1-6 | T001・T002・T003 | 対応あり |
| US2-1・US2-3・US2-4 | T004・T005・T006 | 対応あり |
| US2-2 | T005 | **一部漏れ(M2)**: 「みんなの日記の一覧(自分の日記)」が T005 にない |
| US3-1〜US3-3 | T001・T004・T007 | 対応あり |
| FR-001〜FR-010 | T001〜T007 | 対応あり |
| SC-001〜SC-004 | T002・T005・T001・T004・T009 | 対応あり |
| Edge Cases | 対応表のとおり | 「今日のページで初めて下書き保存したあと」は表にない(L3) |

## 3. 憲章との照合

- [x] **I セキュリティ**: 扱うデータ・脅威・対策が plan.md にある。ラベルを出す条件(`diary.draft` / `serverDraft`)に触れない。表示する文字は固定の「下書き」だけで、利用者の入力を新しく表示しない。`dangerouslySetInnerHTML` を使わない(T3)
- [x] **II データの最小化**: 保存するデータ・API・保存形式の変更なし(data-model.md)
- [x] **III プライバシー**: 外部への通信・外部のスタイルやフォント・新しい依存の追加なし(research.md §7)
- [x] **IV 保全と可搬性**: 新しく扱うデータがないため、暗号化・削除・エクスポートの対象に加えるものはない
- [x] **V TDD**: 不具合を再現して失敗するテスト(T001・T002・T004・T005)が、それぞれの実装(T003・T006)の前にある。既存テスト 2 件の期待値を変える理由が tasks.md にあり、期待値は緩めず新しい場所を厳密に確かめる。失敗するテストだけのコミットを push しない順(品質ゲート)も決まっている
- [x] **VI シンプルさ**: `DiaryPage` に prop を足さない。CSS は `.draft-label` の寄せ方と年の行の規則だけ
- [x] **VII DRY**: ラベルは `DraftLabel` の1部品のまま。`.diary-page__heading` を記入側に使い回さない理由が research.md §4 にある
- [x] **Web プラットフォーム要件**: 360・768・1280px で横スクロールなし・重なりなしを E2E で確かめる。読み上げ・強制カラーは T007

## 4. 指摘

### Medium

- **M1: T008 の注記の対象に、057 の文書の「日付の横」の記述が残っている**
  T008(research.md §5)が挙げる箇所のほかに、次の箇所も「日付の横」と書いていて、注記がないと 058 と食い違って読める。
  - `specs/057-diary-drafts/spec.md`: 84 行目(US1-1)、104 行目(US2-1)、117 行目(US3 の説明)、125 行目(US3-1)
  - `specs/057-diary-drafts/plan.md`: 9 行目(Summary)
  - `specs/057-diary-drafts/research.md` §9 の「代替案: 見出し(年月日)の横に置く。…不採用」(94 行目)は、058 で採った形と逆の結論。注記で「058 で見出しの行の右端に改めた」ことを明示する
  **対応**: T008 で上の箇所にも同じ注記を加える。箇所が多いときは、057 spec.md の冒頭(概要)に「ラベルの場所は 058 で改めた」旨の注記を1つ置き、各箇所はそれを参照する形でもよい。`specs/057-diary-drafts/tasks.md` は完了したタスクの記録なので改めなくてよい。
- **M2: US2-2 の「みんなの日記の一覧(自分の日記)」が T005 にない**
  T005 は、自分のノート・利用者の画面・検索の結果・お気に入りだけを確かめる。contracts/ui.md §1 の対象には、みんなの日記の一覧と新しい反応も入っている。どれも `DiaryCard` を使うので場所は同じになるはずだが、自分の下書きがこの一覧に出るかどうかを含めて、テストで確かめていない。
  **対応**: T005 で、自分の下書きが出るときの、みんなの日記の一覧(その日の「みんなの日記」)も確かめる。自分の下書きがこの一覧に出ない仕様(057)なら、T005 にその旨と、対応表の US2-2 から外す理由を書く。

### Low

- **L1**: plan.md の Constitution Check の V の行が「テスト(T001〜T003)を実装(T004)の前に置き」となっていて、tasks.md の番号(T001・T002 → T003、T004・T005 → T006)と合わない。直すなら Solution Architect が行う。実装には影響しない。
- **L2**: T005 の準備の「文字の長い天気が必要なら T002 の画面で作った絵日記の下書きを使う」は、どちらを使うか決まっていない。閲覧画面の SC-003 で公開の前後を比べるときは、絵日記の公開に絵が必要(T002 と同じ)。実装担当が決め、テストのコメントに書く。
- **L3**: Edge Cases の「今日のページで初めて下書き保存したあと(ページのまま)」が対応表にない。ラベルは `DiaryForm` の同じ経路(`serverDraft`)で出るため T001 で足りるが、対応表に書いておくとよい。
- **L4**: Edge Cases の「文字を大きくする設定」は、対応表で T005 の長いニックネームに当てている。文字の拡大そのものは確かめていない。quickstart.md §2 の手の確認に、ブラウザーの文字の拡大(200%)を加えるとよい。

## 5. 判定基準(Spec Auditor の確認項目)

- [x] 受け入れ条件のうち、対応するタスクがないもの: US2-2 の一部(M2)のほかはなし
- [x] 内容を表示する箇所の無害化: 新しく表示するのは固定の文字「下書き」だけ。日記の内容の表示は既存の React の描画のまま(plan.md T3)
- [x] 新しく扱うデータの暗号化・削除・エクスポート: 新しく扱うデータはない
- [x] 外部への通信・新しい外部依存: なし
