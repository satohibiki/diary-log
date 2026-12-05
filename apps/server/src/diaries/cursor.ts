// 日記の一覧のページ分け(/feed、/users/:handle/diaries、/me/favorites で共通)。カーソルは直前のページの最後の日記の位置
import { z } from 'zod';
import { diaryDateSchema } from '@diary/shared';
import { errors } from '../platform/errors.ts';
import { uuidSchema } from '../platform/validation.ts';

export const querySchema = z.object({
  limit: z.coerce.number().int().min(1).max(50).default(20),
  cursor: z.string().max(200).optional(),
});

export type Cursor = { date: string; id: string };

export const encodeCursor = (c: Cursor) => Buffer.from(`${c.date}|${c.id}`).toString('base64url');

export function decodeCursor(raw: string): Cursor {
  const [date, id] = Buffer.from(raw, 'base64url').toString('utf8').split('|');
  const parsed = z.object({ date: diaryDateSchema, id: uuidSchema }).safeParse({ date, id });
  if (!parsed.success) throw errors.validation([{ field: 'cursor', code: 'invalid' }]);
  return parsed.data;
}
