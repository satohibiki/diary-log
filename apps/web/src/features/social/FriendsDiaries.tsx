import { DiaryList } from './DiaryList.tsx';

/**
 * その日付のみんなの日記のページの中身(013。042 で、日付の画面の欄からページに移した。見出しはページの h1)。その日付の、閲覧を許可されたフォロー先の日記の一覧。
 * 取得先は常にセッションの本人のフォロー先だけを返す /feed で、他人のフォロー先を指定する入力はない(FR-005)
 */
export function FriendsDiaries({ date }: { date: string }) {
  return (
    // aria-labelledby で見出しを参照すると、Firefox の axe がページごと落ちる(Page crashed)ため、名前は aria-label で付ける
    <section className="friends-diaries" aria-label="みんなの日記">
      <DiaryList path={`/feed?date=${date}`} likes empty="この日のみんなの日記はありません。" />
    </section>
  );
}
