import { useCallback, useEffect, useState } from 'react';
import type { CountedDiary, CountedDiaryPage, ListedDiary, ListedDiaryPage } from '@diary/shared';
import { ErrorMessage } from '../../components/ErrorMessage.tsx';
import { api, ApiError } from '../../lib/api-client.ts';
import { nextAvatarVersion } from '../../lib/avatar.ts';
import { UserFacingError } from '../../lib/errors.ts';
import { useAction } from '../../lib/use-action.ts';
import { DiaryCard } from '../diary/DiaryView.tsx';
import { CardReactions } from '../reactions/CardReactions.tsx';

/** likes: 項目を ListedDiary として扱い、本人以外の日記に「いいね」を付け外しするボタンを置く(012) */
type Props = { path: string; empty: string; notFound?: string; likes?: boolean };
/** avatarVersion: その項目を含むページを読み込んだときの番号(021) */
type Item = CountedDiary & Partial<Pick<ListedDiary, 'liked' | 'canLike'>> & { avatarVersion: number };

const LOAD_FAILED = '一覧を読み込めませんでした';

/** カーソルで続きを読み込む絵日記の一覧 */
export function DiaryList({ path, empty, notFound, likes = false }: Props) {
  const [items, setItems] = useState<Item[] | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [hidden, setHidden] = useState(false);

  const load = useAction(
    useCallback(
      async (next: string | null) => {
        try {
          const url = next ? `${path}${path.includes('?') ? '&' : '?'}cursor=${encodeURIComponent(next)}` : path;
          const page = await api<ListedDiaryPage | CountedDiaryPage>(url);
          // 件数のない応答は、空欄や 0 で表示せず、読み込みの失敗にする(020 FR-012、憲章 VIII)
          if (!page.items.every((d) => Number.isInteger(d.likeCount) && Number.isInteger(d.commentCount))) {
            throw new UserFacingError(LOAD_FAILED);
          }
          // ページごとに1つ採る。同じページの同じ書き手は同じ URL になり、画像の取得は1回で済む
          const avatarVersion = nextAvatarVersion();
          const loaded = page.items.map((d) => ({ ...d, avatarVersion }));
          setItems((prev) => (next && prev ? [...prev, ...loaded] : loaded));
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
          <DiaryCard diary={d} avatarVersion={d.avatarVersion} />
          <CardReactions
            diary={likes ? d : { ...d, canLike: false }}
            onLikeChange={(state) => {
              setItems((prev) => prev?.map((x) => (x.author.handle === d.author.handle && x.date === d.date ? { ...x, ...state } : x)) ?? prev);
            }}
          />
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
