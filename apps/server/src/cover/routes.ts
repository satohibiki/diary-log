// 035・038: 本人の表紙・裏表紙の飾り。GET/PUT /me/cover と GET/PUT /me/back-cover だけ。:handle を受け取る経路は作らない(FR-002)。
// 422 の応答・ログには、欄の名前とコードだけを出し、飾りの値を含めない(FR-026)
import { bodyLimit } from 'hono/body-limit';
import { z } from 'zod';
import { COVER_API_PATHS, COVER_SIDES, coverDecorationsSchema } from '@diary/shared';
import type { ApiApp, AppDeps } from '../app.ts';
import { requireAuth } from '../auth/middleware.ts';
import { errors, problem } from '../platform/errors.ts';
import { loadCover, saveCover } from './repository.ts';

/** 要求全体の大きさの上限(DoS の抑え)。正当な要求は最大でも 14 KB ほど(data-model.md §1) */
export const COVER_BODY_MAX_BYTES = 64 * 1024;

const bodySchema = z.strictObject({ decorations: coverDecorationsSchema });

const CODES = new Set(['empty', 'too_long', 'invalid_char', 'not_single_emoji', 'out_of_range', 'too_many']);

/** Zod の違反を contracts/api.md の fieldErrors にする。値は含めない */
export function coverFieldErrors(error: z.ZodError): { field: string; code: string }[] {
  return error.issues.flatMap((issue) => {
    const path = issue.path.map(String);
    if (path[0] !== 'decorations') return [{ field: 'decorations', code: 'invalid' }];
    if (issue.code === 'unrecognized_keys') {
      return issue.keys.map((key) => ({ field: [...path, key].join('.'), code: 'invalid' }));
    }
    return [{ field: path.join('.'), code: CODES.has(issue.message) ? issue.message : 'invalid' }];
  });
}

export function coverRoutes(api: ApiApp, deps: AppDeps): void {
  const full = requireAuth('full');

  // 表紙・裏表紙で同じ処理・同じ規則を登録する(面だけが違う。038 FR-002、憲章 VII)
  for (const side of COVER_SIDES) {
    const path = COVER_API_PATHS[side];

    api.get(path, full, async (c) => c.json({ decorations: await loadCover(deps, c.get('session').userId, side) }));

    api.put(
      path,
      full,
      bodyLimit({
        maxSize: COVER_BODY_MAX_BYTES,
        onError: (c) => problem(c, errors.validation([{ field: 'decorations', code: 'too_large' }])),
      }),
      async (c) => {
        let body: unknown;
        try {
          body = await c.req.json();
        } catch {
          throw errors.validation([{ field: 'decorations', code: 'invalid' }]);
        }
        const parsed = bodySchema.safeParse(body);
        if (!parsed.success) throw errors.validation(coverFieldErrors(parsed.error));
        await saveCover(deps, c.get('session').userId, side, parsed.data.decorations);
        return c.json({ decorations: parsed.data.decorations });
      },
    );
  }
}
