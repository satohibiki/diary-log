// 本人のタグの一覧(GET /me/tags)。入力候補用。入力中の文字は送らず、絞り込みはブラウザで行う(research.md §6)
import { desc, eq } from 'drizzle-orm';
import { tagKey, type OwnTags } from '@diary/shared';
import type { ApiApp, AppDeps } from '../app.ts';
import { requireAuth } from '../auth/middleware.ts';
import { diaries } from '../platform/db/schema.ts';
import { diaryListColumns, parseStoredJson } from './repository.ts';

/** 本人の日記だけを、日付の新しい順に読んで、tagKey で重複を除く。表記は最も新しい日記のもの */
async function ownTags(deps: AppDeps, userId: string): Promise<OwnTags> {
  const rows = await deps.db
    .select(diaryListColumns)
    .from(diaries)
    .where(eq(diaries.userId, userId))
    .orderBy(desc(diaries.diaryDate), desc(diaries.id));
  const seen = new Map<string, string>();
  for (const row of rows) {
    for (const tag of parseStoredJson(deps, row).tags) {
      const key = tagKey(tag);
      if (!seen.has(key)) seen.set(key, tag);
    }
  }
  return { tags: [...seen.values()] };
}

export function tagRoutes(api: ApiApp, deps: AppDeps): void {
  api.get('/me/tags', requireAuth('full'), async (c) => {
    const { userId } = c.get('session');
    return c.json(await ownTags(deps, userId));
  });
}
