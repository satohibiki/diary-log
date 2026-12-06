// ログに出す要求のパス。実際のパスではなく、一致したルートのパターンを使う(011 FR-021、research.md §11)
import type { Context } from 'hono';
import { routePath } from 'hono/route';

/**
 * 一致したルートのパターン(例: `/api/v1/users/:handle/diaries/:date/like`)。
 * 実際のパスにはハンドルと日付(どの日記への操作か)が含まれるため、ログには出さない。
 * ハンドラーの実行後(next() の後、onError の中)に呼ぶと、実際に処理したルートのパターンになる。
 * 具体的なルートに一致しない要求はワイルドカードのパターン(`/api/v1/*`、`/*`)になる。取得できなければ `unmatched`
 */
export function loggedPath(c: Pick<Context, 'req'>): string {
  try {
    return routePath(c as Context) || 'unmatched';
  } catch {
    return 'unmatched';
  }
}
