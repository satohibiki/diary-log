import { useEffect, useRef, useState } from 'react';
import type { CountedDiaryPage, ListedDiaryPage } from '@diary/shared';
import { ErrorMessage } from '../../components/ErrorMessage.tsx';
import { api, ApiError } from '../../lib/api-client.ts';
import { nextAvatarVersion } from '../../lib/avatar.ts';
import { UserFacingError } from '../../lib/errors.ts';
import { useLatestAction } from '../../lib/use-action.ts';
import { DiaryListItem, type ListItem } from './DiaryListItem.tsx';

/** likes: 項目を ListedDiary として扱い、本人以外の日記に「いいね」を付け外しするボタンを置く(012) */
type Common = { empty: string; notFound?: string; likes?: boolean; /** 022: 各項目に閲覧画面へのリンク「この日記を開く」を加える(検索の結果) */ openLink?: boolean };
/**
 * path: GET で読む一覧の URL。
 * fetchPage(022): 最初のページ(cursor が null)と続きを、この関数で読む(検索の結果は POST /search)。path とは同時に指定しない
 */
type Props = Common & Notify & ({ path: string; fetchPage?: undefined } | { path?: undefined; fetchPage: (cursor: string | null) => Promise<ListedDiaryPage> });
/**
 * 049: 検索の件数と「検索中」の状態を、一覧の外で持たせるための通知(どちらも、この一覧の最後に始めた読み込みだけを知らせる)。
 * onPageLoaded: 反映したページ(と、その読み込みの cursor)ごとに呼ぶ。onPendingChange: 読み込み中かどうかが変わるたびに呼ぶ
 */
type Notify = {
  onPageLoaded?: (page: ListedDiaryPage | CountedDiaryPage, cursor: string | null) => void;
  onPendingChange?: (pending: boolean) => void;
};
/** avatarVersion: その項目を含むページを読み込んだときの番号(021) */
type Item = ListItem;

const LOAD_FAILED = '一覧を読み込めませんでした';

/** カーソルで続きを読み込む絵日記の一覧 */
export function DiaryList({ path, fetchPage, empty, notFound, likes = false, openLink = false, onPageLoaded, onPendingChange }: Props) {
  const [items, setItems] = useState<Item[] | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [hidden, setHidden] = useState(false);

  // 049: 最初の読み込み・「もっと見る」・path の変化は、すべてこの 1 つの規則(最後に始めた読み込みだけを反映する)に通す。
  // read は通信と検証だけで状態を変えず、状態は apply だけで変える(捨てた応答では何も変わらない)
  const load = useLatestAction(
    async (next: string | null): Promise<{ hidden: true } | { hidden: false; next: string | null; page: ListedDiaryPage | CountedDiaryPage }> => {
      try {
        const page = fetchPage
          ? await fetchPage(next)
          : await api<ListedDiaryPage | CountedDiaryPage>(next ? `${path}${path.includes('?') ? '&' : '?'}cursor=${encodeURIComponent(next)}` : path);
        // 件数のない応答は、空欄や 0 で表示せず、読み込みの失敗にする(020 FR-012、憲章 VIII)
        if (!page.items.every((d) => Number.isInteger(d.likeCount) && Number.isInteger(d.commentCount))) {
          throw new UserFacingError(LOAD_FAILED);
        }
        return { hidden: false, next, page };
      } catch (error) {
        if (notFound && error instanceof ApiError && error.status === 404) return { hidden: true };
        throw error;
      }
    },
    (result) => {
      if (result.hidden) {
        setHidden(true);
        return;
      }
      const { next, page } = result;
      // ページごとに1つ採る。同じページの同じ書き手は同じ URL になり、画像の取得は1回で済む
      const avatarVersion = nextAvatarVersion();
      const loaded = page.items.map((d) => ({ ...d, avatarVersion }));
      setItems((prev) => (next && prev ? [...prev, ...loaded] : loaded));
      setCursor(page.nextCursor);
      onPageLoaded?.(page, next);
    },
  );
  const { run } = load;
  useEffect(() => {
    void run(null);
  }, [run, path, fetchPage, notFound]);

  // 読み込み中かどうかを知らせる。作った直後の 1 回(読み込みを始める前の false)は知らせない
  const notifiedRef = useRef(false);
  const pending = load.pending;
  useEffect(() => {
    if (!pending && !notifiedRef.current) return;
    notifiedRef.current = true;
    onPendingChange?.(pending);
  }, [pending, onPendingChange]);

  if (hidden) return <p>{notFound}</p>;
  return (
    <>
      {items?.length === 0 && <p {...(fetchPage ? { role: 'status' } : {})}>{empty}</p>}
      {items?.map((d) => (
        <DiaryListItem
          key={`${d.author.handle}-${d.date}`}
          item={d}
          likes={likes}
          openLink={openLink}
          onLikeChange={(state) => {
            setItems((prev) => prev?.map((x) => (x.author.handle === d.author.handle && x.date === d.date ? { ...x, ...state } : x)) ?? prev);
          }}
        />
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
