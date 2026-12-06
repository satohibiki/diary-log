import { useEffect, useRef } from 'react';
import type { LikeState } from '@diary/shared';
import { ErrorMessage } from '../../components/ErrorMessage.tsx';
import { api, ApiError } from '../../lib/api-client.ts';
import { UserFacingError } from '../../lib/errors.ts';
import { useAction } from '../../lib/use-action.ts';

export const TOO_MANY_REQUESTS = '操作が多すぎます。しばらく待ってから再度お試しください';

/** 429 は、操作が多すぎることを示す文言にする(試行回数の文言は認証向け) */
export function friendlyError(error: unknown): unknown {
  return error instanceof ApiError && error.status === 429 ? new UserFacingError(TOO_MANY_REQUESTS) : error;
}

/**
 * 「いいね」の切り替えボタン(本人以外のみ)。確認なしで付け外しする(FR-002)。
 * ボタンの文字と名前は状態によらず「いいね」(押下状態は aria-pressed と記号 ♡ / ♥ で示す。WCAG 2.5.3)。
 * 楽観的な更新はしない。成功の応答を受けてから onChange で表示を変え、失敗では表示を変えずにエラーを示す(US1-6)
 */
export function LikeButton({
  handle,
  date,
  liked,
  label,
  onChange,
}: {
  handle: string;
  date: string;
  liked: boolean;
  /** 一覧で、どの日記への操作かを伝えるボタンの名前(見える文字は「いいね」のまま)。省略時は見える文字が名前 */
  label?: string;
  onChange: (liked: boolean) => void;
}) {
  const buttonRef = useRef<HTMLButtonElement>(null);
  const pressedRef = useRef(false);
  const toggle = useAction(async () => {
    try {
      const state = await api<LikeState>(`/users/${handle}/diaries/${date}/like`, { method: 'PUT', json: { liked: !liked } });
      onChange(state.liked);
    } catch (error) {
      throw friendlyError(error);
    }
  });
  // 送信中は無効になりフォーカスが外れるため、終わったらボタンに戻す(キーボードだけで続けて操作できるように)
  useEffect(() => {
    if (!toggle.pending && pressedRef.current) {
      pressedRef.current = false;
      buttonRef.current?.focus();
    }
  }, [toggle.pending]);
  return (
    <div className="like-button">
      <button
        ref={buttonRef}
        type="button"
        aria-label={label}
        aria-pressed={liked}
        disabled={toggle.pending}
        onClick={() => {
          pressedRef.current = true;
          void toggle.run();
        }}
      >
        <span aria-hidden="true">{liked ? '♥' : '♡'}</span> いいね
      </button>
      <ErrorMessage error={toggle.error} />
    </div>
  );
}
