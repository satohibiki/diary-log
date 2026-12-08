import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router';
import type { CountedDiary, ListedDiary, ListedDiaryPage } from '@diary/shared';
import { ErrorMessage } from '../../components/ErrorMessage.tsx';
import { api, ApiError } from '../../lib/api-client.ts';
import { formatJapaneseDate } from '../../lib/dates.ts';
import { useAction } from '../../lib/use-action.ts';
import { DiaryCard } from '../diary/DiaryView.tsx';
import { LikeButton } from '../reactions/LikeButton.tsx';

/**
 * linkToView: 各日記に閲覧画面へのリンクを付ける(010)。
 * likes: 項目を ListedDiary として扱い、本人以外の日記に「いいね」を付け外しするボタンを置く(012)
 */
type Props = { path: string; empty: string; notFound?: string; linkToView?: boolean; likes?: boolean };
type Item = CountedDiary & Partial<Pick<ListedDiary, 'liked' | 'canLike'>>;

/** カーソルで続きを読み込む絵日記の一覧 */
export function DiaryList({ path, empty, notFound, linkToView = false, likes = false }: Props) {
  const [items, setItems] = useState<Item[] | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [hidden, setHidden] = useState(false);

  const load = useAction(
    useCallback(
      async (next: string | null) => {
        try {
          const page = await api<ListedDiaryPage>(next ? `${path}${path.includes('?') ? '&' : '?'}cursor=${encodeURIComponent(next)}` : path);
          setItems((prev) => (next && prev ? [...prev, ...page.items] : page.items));
          setCursor(page.nextCursor);
        } catch (error) {
          if (notFound && error instanceof ApiError && error.status === 404) {
            setHidden(true);
            return;
          }
          throw error;
        }
      },
      [path, notFound],
    ),
  );
  const { run } = load;
  useEffect(() => {
    void run(null);
  }, [run]);

  if (hidden) return <p>{notFound}</p>;
  return (
    <>
      {items?.length === 0 && <p>{empty}</p>}
      {items?.map((d) => (
        <div key={`${d.author.handle}-${d.date}`}>
          <DiaryCard diary={d} />
          {likes && d.canLike === true && (
            <LikeButton
              handle={d.author.handle}
              date={d.date}
              liked={d.liked === true}
              count={d.likeCount}
              target={`${d.author.nickname}さんの${formatJapaneseDate(d.date)}の日記`}
              onChange={(state) => {
                setItems((prev) => prev?.map((x) => (x.author.handle === d.author.handle && x.date === d.date ? { ...x, ...state } : x)) ?? prev);
              }}
            />
          )}
          {linkToView && (
            <p>
              {/* 見える文字(この日記を開く)を名前に含める(WCAG 2.5.3)。どの日記かは日付(一覧では書き手のニックネームも)で伝える */}
              <Link to={`/users/${d.author.handle}/diaries/${d.date}`} aria-label={
                  likes
                    ? `この日記を開く(${d.author.nickname}さんの${formatJapaneseDate(d.date)}の日記)`
                    : `この日記を開く(${formatJapaneseDate(d.date)})`
                }>
                この日記を開く
              </Link>
            </p>
          )}
        </div>
      ))}
      <ErrorMessage error={load.error} />
      {cursor && (
        <p>
          <button type="button" disabled={load.pending} onClick={() => void run(cursor)}>
            もっと見る
          </button>
        </p>
      )}
    </>
  );
}
