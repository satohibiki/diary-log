// 021: 日記の見出しの書き手のアイコン。画像・既定のアイコンの出し分けはここだけで決める(憲章 VII)
import { useState } from 'react';
import type { UserSummary } from '@diary/shared';
import { DefaultAvatarIcon } from '../../components/icons.tsx';
import { avatarPath } from '../../lib/avatar.ts';

export function AuthorIcon({ author, version }: { author: UserSummary; version: number }) {
  const src = `${avatarPath(author.handle)}?v=${String(version)}`;
  // 読み込みに失敗した URL を覚える。URL が変われば、画像をもう一度読み込む
  const [failed, setFailed] = useState<string | null>(null);

  // FR-009: 失敗は既定のアイコンに置き換えるだけで、通知も記録もしない(spec で定めたフォールバック)
  if (!author.hasAvatar || failed === src) return <DefaultAvatarIcon />;
  return (
    <img
      className="avatar small"
      src={src}
      alt=""
      onError={() => {
        setFailed(src);
      }}
    />
  );
}
