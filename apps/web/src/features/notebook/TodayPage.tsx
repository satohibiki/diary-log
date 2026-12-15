// 029: 自分のノートの「今日のページ」。裏表紙の直前に置き、今日の日記を書く・直す(contracts/ui.md §1)。
// 入力・検証・保存・書きかけは、記入画面・編集画面と同じ部品(DiaryForm)に任せる(憲章 VII)
import { useRef, useState } from 'react';
import { DiaryForm } from '../diary/DiaryForm.tsx';
import { TODAY_PAGE_ATTRIBUTE } from './input.ts';

export type TodayMode = 'new' | 'edit';

type Props = {
  mode: TodayMode;
  /** 今日の日付。ノートを開いた時点で決めた値で、表示中に日付が変わっても変えない(FR-003) */
  date: string;
  /** 保存に成功したあと、ノートに今日の日記を読み直させる。読み直せたら true */
  onSaved: (date: string) => Promise<boolean>;
  /** 今日のページを離れたあとの書きかけの保存の失敗 */
  onDraftError: (error: unknown) => void;
  /** 今日のページを離れたあとに届いた保存の失敗 */
  onSaveError: (error: unknown) => void;
};

export function TodayPage({ mode, date, onSaved, onDraftError, onSaveError }: Props) {
  const rootRef = useRef<HTMLDivElement>(null);
  /** 保存の操作のとき「保存する」にフォーカスがあったか。作り直したあとにフォーカスを戻すため */
  const saveHadFocusRef = useRef(false);
  const [saved, setSaved] = useState(false);
  /** 保存のたびに作り直し、保存済みの内容を読み直す。「保存する」にフォーカスがあったときは戻す */
  const [version, setVersion] = useState({ n: 0, focusSave: false });

  const handleSaved = async (savedDate: string) => {
    const focusSave = saveHadFocusRef.current;
    const ok = await onSaved(savedDate);
    if (!ok) return;
    setSaved(true);
    setVersion((v) => ({ n: v.n + 1, focusSave }));
  };

  return (
    <div
      ref={rootRef}
      className="notebook__page notebook__today"
      {...{ [TODAY_PAGE_ATTRIBUTE]: '' }}
      onSubmitCapture={() => {
        const active = document.activeElement;
        saveHadFocusRef.current = active instanceof HTMLButtonElement && active.type === 'submit' && rootRef.current?.contains(active) === true;
      }}
    >
      <DiaryForm
        key={`${mode}-${String(version.n)}`}
        target={mode === 'edit' ? { kind: 'edit', date } : { kind: 'new', date, fixedDate: true }}
        heading={<h2>{mode === 'edit' ? '今日の日記を編集' : '今日の日記を書く'}</h2>}
        onSaved={handleSaved}
        onDraftError={onDraftError}
        onSaveError={onSaveError}
        onEdit={() => {
          setSaved(false);
        }}
        focusSaveWhenReady={version.focusSave}
      />
      <p role="status">{saved ? '保存しました' : ''}</p>
    </div>
  );
}
