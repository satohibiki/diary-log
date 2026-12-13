// 023: ノートのテスト用の補助。画像のない文章の日記を速く作る
import type { TestClient } from './app.ts';
import { diaryForm } from './diaries.ts';

export async function createTextDiaries(client: TestClient, dates: string[], body = 'ぶん'): Promise<void> {
  for (const date of dates) {
    const res = await client.postForm('/api/v1/me/diaries', await diaryForm({ date, style: 'text', body: `${body}${date}`, weather: 'sunny', image: null }));
    if (res.status !== 201) throw new Error(`絵日記の作成に失敗しました: ${String(res.status)}`);
  }
}

/** 2026-01-01 から n 日分の日付 */
export function januaryDates(n: number): string[] {
  return Array.from({ length: n }, (_, i) => `2026-01-${String(i + 1).padStart(2, '0')}`);
}
