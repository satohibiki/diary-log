import { useEffect, useRef } from 'react';
import type { LikeState } from '@diary/shared';
import { ErrorMessage } from '../../components/ErrorMessage.tsx';
import { api, ApiError } from '../../lib/api-client.ts';
import { UserFacingError } from '../../lib/errors.ts';
import { useAction } from '../../lib/use-action.ts';
import { LikeTally } from './LikeCount.tsx';

export const TOO_MANY_REQUESTS = '操作が多すぎます。しばらく待ってから再度お試しください';

/** 429 は、操作が多すぎることを示す文言にする(試行回数の文言は認証向け) */
export function friendlyError(error: unknown): unknown {
  return error instanceof ApiError && error.status === 429 ? new UserFacingError(TOO_MANY_REQUESTS) : error;
}

/**
 * 「いいね」の切り替えボタン(本人以外のみ)。確認なしで付け外しする(FR-002)。
 * 見える内容は「ハート + 件数」(044。LikeTally)。付けているときはハートが塗りつぶし、付けていないときは線だけで、形でも区別できる。名前に「いいね」と件数を含める(020 FR-001・FR-014、WCAG 2.5.3)。押下状態は aria-pressed。
 * 件数の部分を押しても画面は移らず、付け外しだけをする(「いいねした人」の一覧へは LikersLink が移る)。
 * 楽観的な更新はせず、件数も自分で持たない。成功の応答を受けてから onChange で表示を変え、失敗では表示を変えずにエラーを示す(US1-6)
 */
export function LikeButton({
  handle,
  date,
  liked,
  count,
  target,
  onChange,
}: {
  handle: string;
  date: string;
  liked: boolean;
  count: number;
  /** 一覧で、どの日記への操作かを名前に加える。閲覧画面(1件の日記)では省略する */
  target?: string;
  onChange: (state: LikeState) => void;
}) {
  const buttonRef = useRef<HTMLButtonElement>(null);
  const pressedRef = useRef(false);
  const toggle = useAction(async () => {
    try {
      const state = await api<LikeState>(`/users/${handle}/diaries/${date}/like`, { method: 'PUT', json: { liked: !liked } });
      onChange(state);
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
        className="icon-link like-button__toggle"
        aria-label={target === undefined ? `いいね ${count}件` : `いいね ${count}件(${target})`}
        aria-pressed={liked}
        disabled={toggle.pending}
        onClick={() => {
          pressedRef.current = true;
          void toggle.run();
        }}
      >
        <LikeTally liked={liked} count={count} />
      </button>
      <ErrorMessage error={toggle.error} />
    </div>
  );
}
