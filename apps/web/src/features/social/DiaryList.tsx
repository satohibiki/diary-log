import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router';
import type { Diary, DiaryPage } from '@diary/shared';
import { ErrorMessage } from '../../components/ErrorMessage.tsx';
import { api, ApiError } from '../../lib/api-client.ts';
import { formatJapaneseDate } from '../../lib/dates.ts';
import { useAction } from '../../lib/use-action.ts';
import { DiaryCard } from '../diary/DiaryView.tsx';

/** linkToView: 各日記に閲覧画面へのリンクを付ける(お気に入り画面だけで使う。010) */
type Props = { path: string; empty: string; notFound?: string; linkToView?: boolean };

/** カーソルで続きを読み込む絵日記の一覧 */
export function DiaryList({ path, empty, notFound, linkToView = false }: Props) {
  const [items, setItems] = useState<Diary[] | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [hidden, setHidden] = useState(false);

  const load = useAction(
    useCallback(
      async (next: string | null) => {
        try {
          const page = await api<DiaryPage>(next ? `${path}?cursor=${encodeURIComponent(next)}` : path);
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
          {linkToView && (
            <p>
              {/* 見える文字(この日記を開く)を名前に含める(WCAG 2.5.3)。どの日記かは日付で伝える */}
              <Link to={`/users/${d.author.handle}/diaries/${d.date}`} aria-label={`この日記を開く(${formatJapaneseDate(d.date)})`}>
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
