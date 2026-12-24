import { useNavigate } from 'react-router';
import type { LikeState, ListedDiary } from '@diary/shared';
import { useMe } from '../../components/RequireAuth.tsx';
import { CardReactions } from '../reactions/CardReactions.tsx';
import { DiaryCard } from './DiaryCard.tsx';
import type { DiaryPageKind } from './diary-path.ts';
import { OwnDiaryIcons } from './OwnDiaryIcons.tsx';

/**
 * 日記1件と、その下のアイコンの列(043)。閲覧画面と、「いいね」・コメント・みんなの日記のページが同じ部品で描く。
 * 日記の内容は DiaryCard のテキスト表示だけで描く。状態は持たず、diary の更新は呼び出し側(useViewedDiary)が行う。
 * current: 今いるページ。閲覧画面では渡さない
 */
export function DiaryWithIcons({
  diary,
  avatarVersion,
  onLikeChange,
  onFavoriteChange,
  current,
}: {
  diary: ListedDiary;
  avatarVersion: number;
  onLikeChange: (state: LikeState) => void;
  onFavoriteChange: (favorite: boolean) => void;
  current?: DiaryPageKind;
}) {
  const me = useMe();
  const navigate = useNavigate();
  return (
    <>
      <DiaryCard diary={diary} avatarVersion={avatarVersion} />
      <div className="diary-view__icons">
        <CardReactions
          diary={diary}
          onLikeChange={onLikeChange}
          withTarget={false}
          {...(current === undefined ? {} : { current })}
          actions={
            diary.author.handle === me.handle ? (
              <OwnDiaryIcons
                diary={diary}
                visibility={me.visibility}
                current={current === 'friends'}
                onFavoriteChange={onFavoriteChange}
                onDeleted={() => navigate('/calendar', { replace: true })}
              />
            ) : undefined
          }
        />
      </div>
    </>
  );
}
