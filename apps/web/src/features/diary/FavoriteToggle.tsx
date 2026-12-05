import { useEffect, useId, useRef } from 'react';
import type { FavoriteState, Visibility } from '@diary/shared';
import { ErrorMessage } from '../../components/ErrorMessage.tsx';
import { api } from '../../lib/api-client.ts';
import { useAction } from '../../lib/use-action.ts';

/**
 * 本人の日記のお気に入りの切り替えボタン。確認なしで登録・解除する(FR-002)。
 * 楽観的な更新はしない。成功の応答を受けてから onChange で表示を変え、失敗では表示を変えずにエラーを示す(FR-015)
 */
export function FavoriteToggle({
  date,
  favorite,
  visibility,
  onChange,
}: {
  date: string;
  favorite: boolean;
  visibility: Visibility;
  onChange: (favorite: boolean) => void;
}) {
  const noteId = useId();
  const buttonRef = useRef<HTMLButtonElement>(null);
  const pressedRef = useRef(false);
  const toggle = useAction(async () => {
    const state = await api<FavoriteState>(`/me/diaries/${date}/favorite`, { method: 'PUT', json: { favorite: !favorite } });
    onChange(state.favorite);
  });
  // 送信中は無効になりフォーカスが外れるため、終わったらボタンに戻す(キーボードだけで続けて操作できるように。SC-007)
  useEffect(() => {
    if (!toggle.pending && pressedRef.current) {
      pressedRef.current = false;
      buttonRef.current?.focus();
    }
  }, [toggle.pending]);
  const showNote = visibility === 'public';
  return (
    <div className="favorite-toggle">
      <button
        ref={buttonRef}
        type="button"
        aria-pressed={favorite}
        aria-label="お気に入り"
        {...(showNote ? { 'aria-describedby': noteId } : {})}
        disabled={toggle.pending}
        onClick={() => {
          pressedRef.current = true;
          void toggle.run();
        }}
      >
        <span aria-hidden="true">{favorite ? '★' : '☆'}</span> {favorite ? 'お気に入り' : 'お気に入りに登録'}
      </button>
      {showNote && (
        <p id={noteId} className="favorite-toggle__note">
          公開中は、承認済みのフォロワーにもお気に入りの星マークが表示されます。
        </p>
      )}
      <ErrorMessage error={toggle.error} />
    </div>
  );
}
