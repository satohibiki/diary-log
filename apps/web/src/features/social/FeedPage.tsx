import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router';
import type { NotebookCover, NotebookCoverPage } from '@diary/shared';
import { ErrorMessage } from '../../components/ErrorMessage.tsx';
import { api } from '../../lib/api-client.ts';
import { nextAvatarVersion } from '../../lib/avatar.ts';
import { formatJapaneseDate } from '../../lib/dates.ts';
import { useAction } from '../../lib/use-action.ts';
import { AuthorIcon } from '../diary/AuthorIcon.tsx';

/** avatarVersion: その表紙を含むページを読み込んだときの番号(021) */
type Cover = NotebookCover & { avatarVersion: number };

/**
 * みんなの日記(023): フォロー中の人のノートの表紙の一覧。最近書いた人から順に並ぶ。
 * 表紙には書き手と最新の日付だけを出し、日記の内容・件数・反応は出さない(FR-001a)。選ぶと相手のページでノートを開く
 */
export function FeedPage() {
  const [covers, setCovers] = useState<Cover[] | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);

  const load = useAction(
    useCallback(async (next: string | null) => {
      const page = await api<NotebookCoverPage>(next ? `/feed/notebooks?cursor=${encodeURIComponent(next)}` : '/feed/notebooks');
      const avatarVersion = nextAvatarVersion();
      const loaded = page.items.map((c) => ({ ...c, avatarVersion }));
      setCovers((prev) => (next && prev ? [...prev, ...loaded] : loaded));
      setCursor(page.nextCursor);
    }, []),
  );
  const { run } = load;
  useEffect(() => {
    void run(null);
  }, [run]);

  return (
    <section aria-labelledby="feed-heading">
      <h1 id="feed-heading">みんなの日記</h1>
      {covers?.length === 0 && <p>まだ読めるノートがありません。フォローを申請し、承認されると、その人のノートがここに並びます。</p>}
      {covers && covers.length > 0 && (
        <ul className="notebook-covers">
          {covers.map((c) => (
            <li key={c.author.handle}>
              <Link
                className="notebook-cover"
                to={`/users/${c.author.handle}`}
                aria-label={`${c.author.nickname}さんのノート 最新 ${formatJapaneseDate(c.latestDate)}`}
              >
                <AuthorIcon author={c.author} version={c.avatarVersion} />
                <span className="notebook-cover__name">{c.author.nickname}</span>
                <span className="notebook-cover__latest">最新 {formatJapaneseDate(c.latestDate)}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <ErrorMessage error={load.error} />
      {cursor && (
        <p>
          <button type="button" disabled={load.pending} onClick={() => void run(cursor)}>
            もっと見る
          </button>
        </p>
      )}
      <p>
        <Link to="/connections">フォローの管理</Link>
      </p>
    </section>
  );
}
