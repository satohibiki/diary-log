# UI Contract: 自分のノートの今日のページ

**Feature**: `029-my-notebook-today-entry` | **Spec**: [spec.md](../spec.md) | **Data model**: [data-model.md](../data-model.md)

API は変更しない(data-model.md §1)。この契約は、画面の構成・振る舞い・URL を定める。

## 1. 今日のページ(`apps/web/src/features/notebook/TodayPage.tsx`、新規)

### 置く条件

- `Notebook` の `own` が `true` で、新しい側の端を確認できたとき(`hasTodayPage()`)だけ。他人のノートには置かない(FR-001、FR-020)。

### 構成(上から)

```html
<div class="notebook__page notebook__today" data-notebook-today>
  <h2>今日の日記を書く</h2>            <!-- 編集: 今日の日記を編集 -->
  <!-- DiaryForm(記入画面・編集画面と同じ部品) -->
  <!--   新規: ほかの日付の書きかけの案内(003 FR-006。ある場合だけ) -->
  <!--   スタイルのタブ → 紙(DiaryPage: 年、絵、日付欄(変更不可)、天気、文章) → 残りの文字数 → タグ欄・注意書き → 「保存する」 → 失敗の表示 -->
  <p role="status">保存しました</p>     <!-- 保存に成功したときだけ文を入れる -->
</div>
```

- 入力項目・並び・文言・検証・失敗の伝え方は、記入画面(新規)・編集画面(編集)と同じ(`DiaryForm`。FR-007、FR-008)。
- 日付欄は今日(`todayDate`)で、`disabled`(編集画面と同じ)。変更できない(FR-007)。
- 削除の操作を置かない(FR-007)。
- `clock-behind`(research.md §9)のときは、見出しと「端末の日付が最新の日記の日付より前のため、今日のページを表示できません。端末の日付を確認してください。」だけを表示し、入力欄を置かない。
- `role="region"` などの新しい landmark は作らない(ノートの領域の中の1ページ)。

### 読み上げ(FR-006)

- ノートの `aria-live="polite"` の文(027 の仕組み)を、今日のページでは次にする。
  - 新規: `今日の日記を書くページ。2026年1月5日(月)`
  - 編集: `今日の日記を編集するページ。2026年1月5日(月)`
  - `clock-behind`: `今日のページ。端末の日付を確認してください`
- 今日のページへめくったとき・今日のページで開いたときに、入力欄へフォーカスを移さない。

### 保存(FR-010、FR-011)

| 結果 | 表示 | ノート | 書きかけ |
|---|---|---|---|
| 新規の成功 | 「保存しました」。`DiaryForm` を編集で作り直す。「保存する」にフォーカスがあったら、作り直したあとの「保存する」へ戻す | 今日の日記を読み直し(`GET /users/<me>/notebook?date=<今日>&limit=1`)、`todaySaved()` で今日のページの前に加える。表示は今日のページのまま。URL を `?page=today` に(`replace`) | 新規の今日の書きかけを消す(今と同じ) |
| 編集の成功 | 「保存しました」 | 同じく読み直し、今日の日記のページを置き換える | 編集の書きかけを消す(今と同じ) |
| 読み直しの失敗 | 「保存しました。ノートのページを更新できませんでした」と「再試行」(同じ要求をやり直す) | 並びを変えない | (保存は済んでいる) |
| 保存の失敗(検証・接続なし・`diary-exists`・404・401 など) | 記入画面・編集画面と同じ表示(`ErrorMessage`、`diary-exists` は「その日の絵日記を編集する」のリンク) | 並びを変えない | 入力内容と書きかけを残す |

- 保存の成功で、記入画面のように閲覧画面へは移らない。
- 「保存しました」は、次に入力を変えたとき・今日のページを離れたときに消す。

## 2. 共通の入力部品(`apps/web/src/features/diary/DiaryForm.tsx`、新規。`DiaryEditor.tsx` から移す)

```ts
type DiaryFormTarget =
  | { kind: 'new'; date: string; fixedDate: boolean }
  | { kind: 'edit'; date: string };

type DiaryFormProps = {
  target: DiaryFormTarget;
  heading: ReactNode;
  /** 保存に成功し、書きかけを消したあとに呼ぶ */
  onSaved: (date: string) => void | Promise<void>;
  /** 部品が外れたあとの書きかけの保存の失敗(外れる前の失敗は部品の中に表示する) */
  onDraftError?: (error: unknown) => void;
};
```

- `DiaryEditor`(`/diaries/new`、`/diaries/:date/edit`)は、URL から `target` を作り、`heading` に `h1`、`onSaved` で閲覧画面へ移る(今と同じ)。日付の変更(003 FR-005)は `kind: 'new'` かつ `fixedDate: false` のときだけ。
- 書きかけ: 入力を変えるまで書かない。変更から 500ms 後に書く。外れるときに未保存の変更があれば書く。保存の成功のあとは書かない(research.md §4、§5)。
- 記入画面・編集画面の見た目・文言・振る舞いは変えない(FR-026)。

## 3. ノート(`apps/web/src/features/notebook/Notebook.tsx`、変更)

### 引数

`own: boolean` を加える。`UserPage` は `user.handle === me.handle` を渡す。自分のノートでは `empty` を使わない(0件でも表紙・今日のページ・裏表紙。FR-006a)。

### 結果の表(日記 1/1〜1/3、今日 1/5)

| いまの表示 | 操作 | 1/5 の日記なし | 1/5 の日記あり |
|---|---|---|---|
| (開く) | 「自分の日記」 | 今日のページ(新規) | 1/5 のページ |
| 1/3(または 1/5)| 次のページ・→・左へスワイプ | 今日のページ | 今日のページ(編集) |
| 今日のページ | 次のページ・→(フォーカスが body・領域・ボタン)・紙の余白で左へスワイプ | 裏表紙 | 裏表紙 |
| 今日のページ | 前のページ | 1/3 | 1/5 |
| 裏表紙 | 前のページ | 今日のページ | 今日のページ |
| 1/3 | 裏表紙へ | ペラペラめくる動き(028 FR-007)→ 裏表紙 | 同じ |
| 今日のページ | 裏表紙へ | 1枚のめくり → 裏表紙 | 同じ |
| 今日のページ | 表紙へ | 028 のとおり → 表紙。入力は書きかけとして残る | 同じ |

- 今日のページでは4つのボタンがすべて使える(FR-015)。
- 入力欄・タブ・ボタン・ラベル・リンクの上で始まったタッチはスワイプとして扱わない(`startsOnTodayControl()`。FR-013)。
- めくる間、今日のページの紙は白紙の写しとして描く(入力欄・内容・日付なし。research.md §7)。

### 日記が0件の自分のノート(FR-006a)

- 開くと今日のページ。矢印の行の4つのボタンを表示する。
- 表紙: `FrontCover` に `latestDate` を渡さない → ラベルはプロフィール画像と「〇〇さんのノート」だけ。
- 読み込みの失敗は今と同じく `ErrorMessage`(0件のノートとして表示しない)。

### 失敗の表示

- 新しい側の読み込み中・失敗は、027 の仮のページ(今日のページ・裏表紙にしない。FR-004)。
- `draftError`: ノートの領域の矢印の行の下に `ErrorMessage`(「書きかけを保存できませんでした」などの既存の文)。

## 4. URL(FR-017、FR-018)

| URL | 自分のノート | 他人のノート |
|---|---|---|
| `/users/<me>` | 今日の日記がなければ今日のページ、あれば最新の日記のページ | — |
| `/users/<h>?page=today` | 今日のページ | 「このページは開けません。日記がないか、閲覧できません。」と「最新のページを開く」。**要求を送らない** |
| `?page=TODAY`・`?page=`・`?page=today&page=today`・`?page=today&date=…`・`?page=today&cover=…` | 開けない(027 と同じ表示) | 同じ |
| `?cover=back` | 今日のページの次の裏表紙 | 今と同じ |

- 今日のページへめくったら `?page=today` を書く(`replace`。027 と同じく、開いただけでは書かない)。新しく保存したときも書く。
- 開き直したときの「今日」は、その時点の端末の日付。

## 5. 表紙(`apps/web/src/features/notebook/Covers.tsx`、変更)

- `FrontCover` の `latestDate` を省けるようにする(`latestDate?: string`)。省いたときは `.cover-board__latest` を描かない。みんなの日記の一覧は今と同じく必ず渡す(027 FR-003)。

## 6. 入力の判定(`apps/web/src/features/notebook/input.ts`、変更)

- `startsOnTodayControl(target: EventTarget | null): boolean` を加える。`target` が `Element` で、`[data-notebook-today]` の中にあり、`input, textarea, select, button, label, a, [role="tab"]` の中にあれば `true`。
- `Notebook` の `onPointerDown` は、`true` のときスワイプの記録を始めない。
- `flipForKey()` は変えない。

## 7. スタイル(`apps/web/src/styles.css`、変更)

- `.notebook__today`: 今日のページの外側の余白・並び。紙の見た目は `DiaryPage` の既存のスタイル(024)をそのまま使う。
- 幅 360px・拡大 200% で横スクロールなし、入力項目・保存の操作・矢印の行が重ならない(SC-007)。
- `style` 属性・インラインのスクリプトを増やさない(CSP を変えない)。
