import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import type { NotebookCover, NotebookCoverPage } from '@diary/shared';
import { ErrorMessage } from '../../components/ErrorMessage.tsx';
import { api } from '../../lib/api-client.ts';
import { nextAvatarVersion } from '../../lib/avatar.ts';
import { useLatestAction } from '../../lib/use-action.ts';
import { FrontCover } from '../notebook/Covers.tsx';

/** avatarVersion: その表紙を含むページを読み込んだときの番号(021) */
type Cover = NotebookCover & { avatarVersion: number };

/**
 * みんなの日記(023): フォロー中の人のノートの表紙の一覧。最近書いた人から順に並ぶ。
 * 表紙には書き手と最新の日付だけを出し、日記の内容・件数・反応は出さない(FR-001a)。選ぶと相手のページでノートを開く
 */
export function FeedPage() {
  const [covers, setCovers] = useState<Cover[] | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);

  // 049: 最初の読み込みと「もっと見る」は、1 つの規則(最後に始めた読み込みだけを反映する)に通す
  const load = useLatestAction(
    async (next: string | null) => ({
      next,
      page: await api<NotebookCoverPage>(next ? `/feed/notebooks?cursor=${encodeURIComponent(next)}` : '/feed/notebooks'),
    }),
    ({ next, page }) => {
      const avatarVersion = nextAvatarVersion();
      const loaded = page.items.map((c) => ({ ...c, avatarVersion }));
      setCovers((prev) => (next && prev ? [...prev, ...loaded] : loaded));
      setCursor(page.nextCursor);
    },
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
              {/* 読み上げの名前は見えている文字から作る(「〇〇さんのノート 最新 2026年1月5日」。WCAG 2.5.3) */}
              {/* 035 FR-018: リンクの名前は 027 のまま。飾りは補足(aria-describedby)で伝え、名前に入れない */}
              <Link
                className="notebook-cover"
                to={`/users/${c.author.handle}`}
                {...(c.coverDecorations.length > 0 ? { 'aria-describedby': `cover-decorations-${c.author.handle}` } : {})}
              >
                <FrontCover
                  owner={c.author}
                  latestDate={c.latestDate}
                  avatarVersion={c.avatarVersion}
                  decorations={c.coverDecorations}
                  decorationsHidden
                />
              </Link>
              {c.coverDecorations.length > 0 && (
                <span id={`cover-decorations-${c.author.handle}`} className="visually-hidden">
                  表紙の飾り: {c.coverDecorations.map((d) => d.text).join('、')}
                </span>
              )}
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
