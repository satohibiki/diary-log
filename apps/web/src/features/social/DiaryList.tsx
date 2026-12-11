import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router';
import type { CountedDiary, CountedDiaryPage, ListedDiary, ListedDiaryPage } from '@diary/shared';
import { ErrorMessage } from '../../components/ErrorMessage.tsx';
import { api, ApiError } from '../../lib/api-client.ts';
import { nextAvatarVersion } from '../../lib/avatar.ts';
import { UserFacingError } from '../../lib/errors.ts';
import { useAction } from '../../lib/use-action.ts';
import { DiaryCard } from '../diary/DiaryView.tsx';
import { CardReactions } from '../reactions/CardReactions.tsx';

/** likes: 項目を ListedDiary として扱い、本人以外の日記に「いいね」を付け外しするボタンを置く(012) */
type Common = { empty: string; notFound?: string; likes?: boolean; /** 022: 各項目に閲覧画面へのリンク「この日記を開く」を加える(検索の結果) */ openLink?: boolean };
/**
 * path: GET で読む一覧の URL。
 * fetchPage(022): 最初のページ(cursor が null)と続きを、この関数で読む(検索の結果は POST /search)。path とは同時に指定しない
 */
type Props = Common & ({ path: string; fetchPage?: undefined } | { path?: undefined; fetchPage: (cursor: string | null) => Promise<ListedDiaryPage> });
/** avatarVersion: その項目を含むページを読み込んだときの番号(021) */
type Item = CountedDiary & Partial<Pick<ListedDiary, 'liked' | 'canLike'>> & { avatarVersion: number };

const LOAD_FAILED = '一覧を読み込めませんでした';

/** カーソルで続きを読み込む絵日記の一覧 */
export function DiaryList({ path, fetchPage, empty, notFound, likes = false, openLink = false }: Props) {
  const [items, setItems] = useState<Item[] | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [hidden, setHidden] = useState(false);

  const load = useAction(
    useCallback(
      async (next: string | null) => {
        try {
          const page = fetchPage
            ? await fetchPage(next)
            : await api<ListedDiaryPage | CountedDiaryPage>(next ? `${path}${path.includes('?') ? '&' : '?'}cursor=${encodeURIComponent(next)}` : path);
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
      [path, fetchPage, notFound],
    ),
  );
  const { run } = load;
  useEffect(() => {
    void run(null);
  }, [run]);

  if (hidden) return <p>{notFound}</p>;
  return (
    <>
      {items?.length === 0 && <p {...(fetchPage ? { role: 'status' } : {})}>{empty}</p>}
      {items?.map((d) => (
        <div key={`${d.author.handle}-${d.date}`}>
          <DiaryCard diary={d} avatarVersion={d.avatarVersion} />
          {openLink && (
            <p>
              <Link to={`/users/${d.author.handle}/diaries/${d.date}`}>この日記を開く</Link>
            </p>
          )}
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
