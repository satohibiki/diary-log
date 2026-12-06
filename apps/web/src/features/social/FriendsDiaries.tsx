import { DiaryList } from './DiaryList.tsx';

/**
 * 日付の画面の「みんなの日記」(013)。その日付の、閲覧を許可されたフォロー先の日記の一覧。
 * 取得先は常にセッションの本人のフォロー先だけを返す /feed で、他人のフォロー先を指定する入力はない(FR-005)
 */
export function FriendsDiaries({ date }: { date: string }) {
  return (
    <section className="friends-diaries" aria-labelledby="friends-diaries-heading">
      <h2 id="friends-diaries-heading">みんなの日記</h2>
      <DiaryList path={`/feed?date=${date}`} likes linkToView empty="この日のみんなの日記はありません。" />
    </section>
  );
}
