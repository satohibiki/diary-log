import { useCallback, useEffect, useState } from 'react';
import type { NotebookSlice } from '@diary/shared';
import { ErrorMessage } from '../../components/ErrorMessage.tsx';
import { api, ApiError } from '../../lib/api-client.ts';
import { nextAvatarVersion } from '../../lib/avatar.ts';
import { UserFacingError } from '../../lib/errors.ts';
import { useAction } from '../../lib/use-action.ts';
import { DiaryListItem, type ListItem } from '../social/DiaryListItem.tsx';

const LOAD_FAILED = '一覧を読み込めませんでした';
const FIRST_LIMIT = 10;

/**
 * 1人のノート(023)。読み込んだ日記を、1ページずつ表示する。
 * 保存するのはこの部品の state だけで、端末のストレージ・サーバーには書かない(FR-015、FR-018)
 */
export function Notebook({ handle, nickname, notFound, empty }: { handle: string; nickname: string; notFound: string; empty: string }) {
  const [items, setItems] = useState<ListItem[] | null>(null);
  const [hidden, setHidden] = useState(false);

  const load = useAction(
    useCallback(async () => {
      try {
        const slice = await api<NotebookSlice>(`/users/${encodeURIComponent(handle)}/notebook?limit=${String(FIRST_LIMIT)}`);
        // 件数のない応答は、空欄や 0 で表示せず、読み込みの失敗にする(020 FR-012、憲章 VIII)
        if (!slice.items.every((d) => Number.isInteger(d.likeCount) && Number.isInteger(d.commentCount))) {
          throw new UserFacingError(LOAD_FAILED);
        }
        const avatarVersion = nextAvatarVersion();
        setItems(slice.items.map((d) => ({ ...d, avatarVersion })));
      } catch (error) {
        if (error instanceof ApiError && error.status === 404) {
          setHidden(true);
          return;
        }
        throw error;
      }
    }, [handle]),
  );
  const { run } = load;
  useEffect(() => {
    void run();
  }, [run]);

  if (hidden) return <p>{notFound}</p>;
  const page = items?.at(-1);
  return (
    <>
      {items?.length === 0 && <p>{empty}</p>}
      <ErrorMessage error={load.error} />
      {page && (
        <section role="region" aria-label={`${nickname}さんのノート`} className="notebook">
          <div className="notebook__stage">
            <div className="notebook__page">
              <DiaryListItem item={page} likes onLikeChange={(state) => { setItems((prev) => prev?.map((x) => (x.date === page.date ? { ...x, ...state } : x)) ?? prev); }} />
            </div>
          </div>
        </section>
      )}
    </>
  );
}
