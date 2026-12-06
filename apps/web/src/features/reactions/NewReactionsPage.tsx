import { DiaryList } from '../social/DiaryList.tsx';

/** 新しい「いいね」・コメントがある自分の日記を、日付の新しい順に読む。開いた日記は既読になるため、画面を開くたびに読み込み直す */
export function NewReactionsPage() {
  return (
    <section aria-labelledby="new-reactions-heading">
      <h1 id="new-reactions-heading">新しい反応</h1>
      <DiaryList path="/me/reactions/unread" empty="新しい「いいね」やコメントはありません" linkToView />
    </section>
  );
}
