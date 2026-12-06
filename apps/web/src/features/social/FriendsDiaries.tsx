import { DiaryList } from './DiaryList.tsx';

/**
 * 日付の画面の「みんなの日記」(013)。その日付の、閲覧を許可されたフォロー先の日記の一覧。
 * 取得先は常にセッションの本人のフォロー先だけを返す /feed で、他人のフォロー先を指定する入力はない(FR-005)
 */
export function FriendsDiaries({ date }: { date: string }) {
  return (
    // aria-labelledby で見出しを参照すると、Firefox の axe がページごと落ちる(Page crashed)ため、名前は aria-label で付ける
    <section className="friends-diaries" aria-label="みんなの日記">
      <h2>みんなの日記</h2>
      <DiaryList path={`/feed?date=${date}`} likes linkToView empty="この日のみんなの日記はありません。" />
    </section>
  );
}
