/** 日記のページの種類。閲覧画面(種類なし)の下に、「いいね」・コメント・みんなの日記のページがある(042) */
export type DiaryPageKind = 'likes' | 'comments' | 'friends';

/** 日記のページの URL を組み立てる唯一の場所。URL の形を変えるときはここだけを変える(042 data-model.md §3) */
export function diaryPath(handle: string, date: string, kind?: DiaryPageKind): string {
  const base = `/users/${encodeURIComponent(handle)}/diaries/${encodeURIComponent(date)}`;
  return kind === undefined ? base : `${base}/${kind}`;
}
