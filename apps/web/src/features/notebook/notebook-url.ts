// 027: ノートの URL の値(`date`・`cover`)の解釈と書き出し。副作用のない関数にして単体で確かめる(data-model.md §3)
import { diaryDateSchema } from '@diary/shared';

/** URL から読んだ、開く位置の指定 */
export type NotebookLocation =
  | { kind: 'latest' }
  | { kind: 'date'; date: string }
  | { kind: 'front' }
  | { kind: 'back' }
  | { kind: 'today' }
  | { kind: 'invalid' };

/** 表示中の位置(日記のページ・表紙・裏表紙)。仮のページは位置を持たない */
export type Position = { kind: 'date'; date: string } | { kind: 'front' } | { kind: 'back' } | { kind: 'today' };

/**
 * `date`・`cover`・`page` を読む。それ以外のキーは無視する。
 * 同じキーの複数指定、`date`・`cover`・`page` の同時指定、不正な値(空・大文字・未知の値・実在しない日付)は `invalid`
 * 029: `page=today` は自分のノートの今日のページ。値は `today` だけを受け付ける
 */
export function parseNotebookLocation(params: URLSearchParams): NotebookLocation {
  const dates = params.getAll('date');
  const covers = params.getAll('cover');
  const pages = params.getAll('page');
  if (dates.length + covers.length + pages.length > 1) return { kind: 'invalid' };
  const page = pages[0];
  if (page !== undefined) return page === 'today' ? { kind: 'today' } : { kind: 'invalid' };
  const cover = covers[0];
  if (cover !== undefined) return cover === 'front' || cover === 'back' ? { kind: cover } : { kind: 'invalid' };
  const date = dates[0];
  if (date === undefined) return { kind: 'latest' };
  const parsed = diaryDateSchema.safeParse(date);
  return parsed.success ? { kind: 'date', date: parsed.data } : { kind: 'invalid' };
}

/** 表示中の位置を URL のクエリにする。仮のページ(null)は書かない */
export function locationQuery(position: Position | null): Record<string, string> | null {
  if (!position) return null;
  if (position.kind === 'date') return { date: position.date };
  if (position.kind === 'today') return { page: 'today' };
  return { cover: position.kind };
}
