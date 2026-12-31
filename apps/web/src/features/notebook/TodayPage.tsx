// 029: 自分のノートの「今日のページ」。裏表紙の直前に置き、今日の日記を書く(contracts/ui.md §1)。
// 031: 今日の日記があるときは置かない。保存に成功すると、このページは今日の日記のページに置き換わる(編集の入力欄には変わらない)。
// 入力・検証・保存・書きかけは、記入画面と同じ部品(DiaryForm)に任せる(憲章 VII)
import { DiaryForm } from '../diary/DiaryForm.tsx';
import { TODAY_PAGE_ATTRIBUTE } from './input.ts';

export type TodayMode = 'new' | 'saved' | 'clock-behind' | 'draft';

type Props = {
  mode: TodayMode;
  /** 今日の日付。ノートを開いた時点で決めた値で、表示中に日付が変わっても変えない(FR-003) */
  date: string;
  /** 保存に成功したあと、ノートに今日の日記を読み直させる。読み直せたら true */
  onSaved: (date: string, draft?: boolean) => Promise<boolean>;
  /** 保存はできたが、今日の日記を読み直せなかった(並びは変えていない。「再試行」でやり直す) */
  refreshFailed: boolean;
  /** 今日の日記の保存の要求が続いている(今日のページを離れて戻っても、終わるまで入力させない。監査 L4) */
  saving: boolean;
  onSavingChange: (saving: boolean) => void;
  /** 今日のページを離れたあとの書きかけの保存の失敗 */
  onDraftError: (error: unknown) => void;
  /** 今日のページを離れたあとに届いた保存の失敗 */
  onSaveError: (error: unknown) => void;
};

export function TodayPage({ mode, date, onSaved, refreshFailed, saving, onSavingChange, onDraftError, onSaveError }: Props) {
  // 端末の日付が最後の日記より前: 入力欄を置かず、理由を示す(research.md §9、憲章 VIII)
  if (mode === 'clock-behind') {
    return (
      <div className="notebook__page notebook__today" {...{ [TODAY_PAGE_ATTRIBUTE]: '' }}>
        <h2>今日のページ</h2>
        <p>端末の日付が最新の日記の日付より前のため、今日のページを表示できません。端末の日付を確認してください。</p>
      </div>
    );
  }

  // 031 FR-004: 保存はできたが読み直せなかった。入力欄は出さず(編集の入力欄に変えない)、失敗と「再試行」を示す(憲章 VIII)
  if (mode === 'saved') {
    return (
      <div className="notebook__page notebook__today" {...{ [TODAY_PAGE_ATTRIBUTE]: '' }}>
        <h2>今日のページ</h2>
        {refreshFailed && (
          <div role="alert" className="error">
            <p>保存しました。ノートのページを更新できませんでした</p>
            <button
              type="button"
              onClick={() => {
                void onSaved(date);
              }}
            >
              再試行
            </button>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="notebook__page notebook__today" {...{ [TODAY_PAGE_ATTRIBUTE]: '' }}>
      {/* 保存中は、入力欄とボタンをまとめて押せなくする */}
      <fieldset className="notebook__today-fields" disabled={saving}>
        <DiaryForm
          target={{ kind: 'new', date, fixedDate: true }}
          heading={<h2>今日の日記を書く</h2>}
          onSaved={async (savedDate, draft) => {
            // 保存は成功している。読み直せなかったときは、ノートが今日のページを「保存済み」にして失敗を示す(057: 下書き保存は今日のページのまま)
            await (draft === true ? onSaved(savedDate, true) : onSaved(savedDate));
          }}
          onDraftError={onDraftError}
          onSaveError={onSaveError}
          onSavingChange={onSavingChange}
        />
      </fieldset>
    </div>
  );
}
