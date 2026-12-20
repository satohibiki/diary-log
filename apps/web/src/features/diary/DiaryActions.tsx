import { useEffect, useId, useRef, type ReactNode } from 'react';
import type { FavoriteState, Visibility } from '@diary/shared';
import { ErrorMessage } from '../../components/ErrorMessage.tsx';
import { StarIcon } from '../../components/icons.tsx';
import { useDismissibleNames } from '../../components/use-dismissible-names.ts';
import { api } from '../../lib/api-client.ts';
import { useTrackedAction, type ActionTracker } from '../../lib/use-action.ts';

/**
 * 本人の日記の操作の列(032)。お気に入りの星のボタンに続けて、children の操作(閲覧画面では編集・削除・共有)を
 * 文字なしのアイコンで横一列に並べる。名前は読み上げ用の文字で持ち、マウスやフォーカスで吹き出しに出す(Esc で消せる)。
 * お気に入りは確認なしで登録・解除する(010 FR-002)。ボタンの名前は状態によらず「お気に入り」で変えない
 * (押下状態は aria-pressed と星の形(線だけ / 塗りつぶし)で示す)。
 * 楽観的な更新はしない。成功の応答を受けてから onFavoriteChange で表示を変え、失敗では表示を変えずにエラーを示す(010 FR-015)
 */
export function DiaryActions({
  date,
  favorite,
  visibility,
  onFavoriteChange,
  target,
  tracker,
  children,
}: {
  date: string;
  favorite: boolean;
  visibility: Visibility;
  onFavoriteChange: (favorite: boolean) => void;
  /** 039: 読み上げ用の対象の日記(一覧・ノートで、どの日記の操作かを名前に含める)。なければ名前は「お気に入り」のまま */
  target?: string;
  /** 039: 送信中・失敗を部品の外で持つ(ノート。ページをめくっても消えない)。なければ部品の中で持つ */
  tracker?: ActionTracker;
  children?: ReactNode;
}) {
  const noteId = useId();
  const buttonRef = useRef<HTMLButtonElement>(null);
  const pressedRef = useRef(false);
  const nameHandlers = useDismissibleNames();
  const toggle = useTrackedAction(tracker, `favorite:${date}`, async () => {
    const state = await api<FavoriteState>(`/me/diaries/${date}/favorite`, { method: 'PUT', json: { favorite: !favorite } });
    onFavoriteChange(state.favorite);
  });
  // 送信中は無効になりフォーカスが外れるため、終わったらボタンに戻す(キーボードだけで続けて操作できるように。010 SC-007)
  useEffect(() => {
    if (!toggle.pending && pressedRef.current) {
      pressedRef.current = false;
      buttonRef.current?.focus();
    }
  }, [toggle.pending]);
  const showNote = visibility === 'public';
  return (
    <div className="diary-actions">
      <div className="diary-actions__row" {...nameHandlers}>
        <button
          ref={buttonRef}
          type="button"
          className="icon-link"
          aria-pressed={favorite}
          {...(showNote ? { 'aria-describedby': noteId } : {})}
          disabled={toggle.pending}
          onClick={() => {
            pressedRef.current = true;
            void toggle.run();
          }}
        >
          <StarIcon filled={favorite} />
          <span className="icon-link__name">お気に入り</span>
          {target !== undefined && <span className="visually-hidden">({target})</span>}
        </button>
        {children}
      </div>
      {showNote && (
        <p id={noteId} className="diary-actions__note">
          公開中は、承認済みのフォロワーにもお気に入りの星マークが表示されます。
        </p>
      )}
      <ErrorMessage error={toggle.error} />
    </div>
  );
}
