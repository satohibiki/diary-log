import type { TestClient } from './app.ts';
import { makeImage } from './images.ts';

// 008: API の契約で style が必須になったため、既定で絵日記(picture)を送る。null なら送らない
export async function diaryForm(fields: {
  date?: string;
  style?: string | null;
  body?: string;
  weather?: string;
  image?: Buffer | null;
  filename?: string;
  discardImage?: string;
  /** tags 欄にそのまま送る文字列(JSON の配列)。undefined なら送らない(022) */
  tags?: string;
  /** draft 欄にそのまま送る文字列('true' など)。undefined なら送らない(057) */
  draft?: string;
}) {
  const form = new FormData();
  const style = fields.style === undefined ? 'picture' : fields.style;
  if (style !== null) form.set('style', style);
  if (fields.discardImage !== undefined) form.set('discardImage', fields.discardImage);
  if (fields.tags !== undefined) form.set('tags', fields.tags);
  if (fields.draft !== undefined) form.set('draft', fields.draft);
  if (fields.date !== undefined) form.set('date', fields.date);
  if (fields.body !== undefined) form.set('body', fields.body);
  if (fields.weather !== undefined) form.set('weather', fields.weather);
  const image = fields.image === undefined ? await makeImage('jpeg') : fields.image;
  if (image) form.set('image', new Blob([new Uint8Array(image)], { type: 'image/jpeg' }), fields.filename ?? 'photo.jpg');
  return form;
}

export async function createDiary(client: TestClient, date: string, body = 'きょうは こうえんで あそびました。', tags?: string[]) {
  const res = await client.postForm(
    '/api/v1/me/diaries',
    await diaryForm({ date, body, weather: 'sunny', ...(tags ? { tags: JSON.stringify(tags) } : {}) }),
  );
  if (res.status !== 201) throw new Error(`絵日記の作成に失敗しました: ${res.status} ${await res.text()}`);
  return res;
}
