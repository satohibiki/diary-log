// 010: お気に入りの日記の一覧。セッションの本人の日記だけを返し、:handle を受け取らない(FR-013a)
import type { ApiApp, AppDeps } from '../app.ts';
import { requireAuth } from '../auth/middleware.ts';
import { parse } from '../platform/validation.ts';
import { findUserById } from '../profile/account.ts';
import { querySchema } from './cursor.ts';
import { pageOwnDiaries } from './own-list.ts';
import { readStored } from './repository.ts';

export function favoritesRoutes(api: ApiApp, deps: AppDeps): void {
  const full = requireAuth('full');

  // 印は暗号化されていて SQL で絞れないため、新しい順に読んで復号して絞り込む(research.md §6)
  api.get('/me/favorites', full, async (c) => {
    const query = parse(querySchema, c.req.query());
    const owner = await findUserById(deps, c.get('session').userId);
    return c.json(await pageOwnDiaries(deps, owner, query, (rows) => new Set(rows.filter((row) => readStored(deps, row).favorite).map((row) => row.id))));
  });
}
