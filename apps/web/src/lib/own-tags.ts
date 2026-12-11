// 本人のタグの一覧(入力候補用)。GET /me/tags を画面ごとに1回読み、前方一致の絞り込みはブラウザで行う。
// 入力中の文字はサーバーへ送らない(022 research.md §6、FR-009)
import { useEffect, useState } from 'react';
import { tagKey, type OwnTags } from '@diary/shared';
import { api } from './api-client.ts';

/** 候補の最大件数 */
export const SUGGESTION_MAX = 8;

/**
 * 入力した文字(正規化後・大文字小文字と全角半角を区別しない)で前方一致する候補を、最大 SUGGESTION_MAX 件返す。
 * すでに付いているタグは除く。入力が空なら候補はない
 */
export function suggestTags(own: string[], typed: string, attached: string[]): string[] {
  const prefix = tagKey(typed);
  if (prefix === '') return [];
  const taken = new Set(attached.map(tagKey));
  return own.filter((tag) => tagKey(tag).startsWith(prefix) && !taken.has(tagKey(tag))).slice(0, SUGGESTION_MAX);
}

/**
 * 本人のタグを1回読む。読めなかったときは failed を返し、画面が利用者に示す(憲章 VIII。空の結果として隠さない)。
 * 候補は入力の補助なので、読めなくても記入と保存は続けられる
 */
export function useOwnTags(): { tags: string[]; failed: boolean } {
  const [state, setState] = useState<{ tags: string[]; failed: boolean }>({ tags: [], failed: false });
  useEffect(() => {
    const guard = { active: true };
    api<OwnTags>('/me/tags')
      .then((result) => {
        if (guard.active) setState({ tags: result.tags, failed: false });
      })
      .catch(() => {
        if (guard.active) setState({ tags: [], failed: true });
      });
    return () => {
      guard.active = false;
    };
  }, []);
  return state;
}
