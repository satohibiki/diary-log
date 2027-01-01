import { useRef, useState } from 'react';
import { Link } from 'react-router';
import type { Diary, Visibility } from '@diary/shared';
import { ErrorMessage } from '../../components/ErrorMessage.tsx';
import { PenIcon, ShareIcon, TrashIcon } from '../../components/icons.tsx';
import { api } from '../../lib/api-client.ts';
import { formatJapaneseDate } from '../../lib/dates.ts';
import { useTrackedAction, type ActionTracker } from '../../lib/use-action.ts';
import { ShareDialog } from '../share/ShareDialog.tsx';
import { DiaryActions } from './DiaryActions.tsx';

/**
 * 本人の日記の4つの操作(お気に入り・編集・削除・共有。032 を閲覧画面から切り出した部品。039)。
 * 閲覧画面とノートの日記のページで同じ振る舞いにする。削除の後の移動は呼び出し側が決める(onDeleted)。
 * target があるとき、各操作の名前に対象の日記を含める(「編集する(〇〇さんの〇月〇日の日記)」。読み上げ用)
 */
export function OwnDiaryActions({
  diary,
  visibility,
  target,
  onFavoriteChange,
  onDeleted,
  tracker,
}: {
  diary: Diary;
  visibility: Visibility;
  target?: string;
  /** お気に入りの成功の応答の後だけ呼ぶ */
  onFavoriteChange: (favorite: boolean) => void;
  /** DELETE の成功の後だけ呼ぶ */
  onDeleted: () => void | Promise<void>;
  /** 039: 送信中・失敗を部品の外で持つ(ノート)。ページをめくって部品が作り直されても、送信中は押せず、失敗は残る */
  tracker?: ActionTracker;
}) {
  const { date } = diary;
  const [sharing, setSharing] = useState(false);
  const shareButtonRef = useRef<HTMLButtonElement>(null);
  const remove = useTrackedAction(tracker, `delete:${date}`, async () => {
    if (!window.confirm(`${formatJapaneseDate(date)}の絵日記を削除しますか? 削除すると元に戻せません。`)) return;
    await api(`/me/diaries/${date}`, { method: 'DELETE' });
    await onDeleted();
  });
  const hidden = target === undefined ? null : <span className="visually-hidden">({target})</span>;
  return (
    <>
      <DiaryActions
        date={date}
        favorite={diary.favorite}
        visibility={visibility}
        onFavoriteChange={onFavoriteChange}
        {...(target === undefined ? {} : { target })}
        {...(tracker === undefined ? {} : { tracker })}
      >
        <Link to={`/diaries/${date}/edit`} className="icon-link">
          <PenIcon />
          <span className="icon-link__name">編集する</span>
          {hidden}
        </Link>
        <button type="button" className="icon-link" disabled={remove.pending} onClick={() => void remove.run()}>
          <TrashIcon />
          <span className="icon-link__name">削除する</span>
          {hidden}
        </button>
        {/* 006: 共有は自分の日記だけ(FR-002、FR-003)。008: スタイルにかかわらず共有できる(FR-018)。057: 下書きは共有しない(FR-007) */}
        {!diary.draft && (
          <button
            ref={shareButtonRef}
            type="button"
            className="icon-link"
            onClick={() => {
              setSharing(true);
            }}
          >
            <ShareIcon />
            <span className="icon-link__name">共有する</span>
            {hidden}
          </button>
        )}
      </DiaryActions>
      {sharing && (
        <ShareDialog
          diary={diary}
          onClose={() => {
            setSharing(false);
            shareButtonRef.current?.focus();
          }}
        />
      )}
      <ErrorMessage error={remove.error} />
    </>
  );
}
