import { DiaryList } from '../social/DiaryList.tsx';

/** 自分のお気に入りの日記を、日付の新しい順に読み返す。画面を開くたびに読み込み直す(US2-4) */
export function FavoritesPage() {
  return (
    <section aria-labelledby="favorites-heading">
      <h1 id="favorites-heading">お気に入り</h1>
      <DiaryList
        path="/me/favorites"
        empty="お気に入りの日記はまだありません。日記を開いて「お気に入りに登録」を押すと、ここに表示されます。"
        linkToView
      />
    </section>
  );
}
