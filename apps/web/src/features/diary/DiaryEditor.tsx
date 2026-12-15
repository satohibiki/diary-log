import { useState } from 'react';
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router';
import { useMe } from '../../components/RequireAuth.tsx';
import { initialDiaryDate, todayLocal } from '../../lib/dates.ts';
import { DiaryForm, type DiaryFormTarget } from './DiaryForm.tsx';

/** 新しく書く記入画面。URL が変わるたびに作り直し、URL の日付で開き直す(003 research §5) */
export function NewDiaryEditor() {
  const location = useLocation();
  return <DiaryEditor key={location.key} />;
}

/** 記入画面・編集画面。URL から入力部品の対象を決め、保存したら閲覧画面へ移る(029 で入力の中身を DiaryForm へ移した) */
export function DiaryEditor() {
  const me = useMe();
  const navigate = useNavigate();
  const params = useParams();
  const [search] = useSearchParams();
  // 開く日付は URL だけで決め、書きかけの日付で置き換えない(003 FR-001、FR-002)
  const [target] = useState<DiaryFormTarget>(() =>
    params.date !== undefined
      ? { kind: 'edit', date: params.date }
      : { kind: 'new', date: initialDiaryDate(search.get('date'), todayLocal()), fixedDate: false },
  );
  return (
    <DiaryForm
      target={target}
      heading={<h1>{target.kind === 'edit' ? '絵日記を編集' : '絵日記を書く'}</h1>}
      onSaved={async (date) => {
        await navigate(`/users/${me.handle}/diaries/${date}`, { replace: true });
      }}
    />
  );
}
