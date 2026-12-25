import { expect, test } from './helpers/test.ts';
import { seedDiary, seedFollow, seedStyledDiary, seedTextDiaries, seedUser, signInAs } from './helpers/seed-session.ts';
import { uniqueHandle } from './helpers/auth.ts';

test.skip(({ browserName }) => browserName !== 'chromium', '性能の測定は1つのブラウザで行う');
// 045 FR-007: 性能の測定は、同じ実行環境の他のテストが止まっている間に行う(テストの同時実行で測る値が変わらないように)
test.use({ exclusive: 'performance' });

/** 本番用にビルドした画面(playwright.config.ts の2つ目の webServer) */
const PRODUCTION_PREVIEW = process.env.PREVIEW_ORIGIN ?? 'https://localhost:4173'; // notebook-look.spec.ts と同じ切り替え

async function writeDiary(page: import('@playwright/test').Page, date: string, body: string) {
  await page.goto(`/diaries/new?date=${date}`);
  await page.getByLabel('絵(画像)').setInputFiles('e2e/fixtures/photo-with-gps.jpg');
  await page.getByLabel('晴れ').check();
  await page.getByLabel('文章').fill(body);
  await page.getByRole('button', { name: '保存する' }).click();
  await expect(page.getByText(body)).toBeVisible();
}

test('SC-003: opens a diary from about a year ago within 10 seconds', async ({ page, context }) => {
  await signInAs(context, await seedUser(uniqueHandle('sc3')));
  const past = new Date();
  past.setMonth(past.getMonth() - 11, 10);
  const date = `${String(past.getFullYear())}-${String(past.getMonth() + 1).padStart(2, '0')}-10`;
  await writeDiary(page, date, 'いちねんまえの にっき');

  await page.goto('/calendar');
  const started = Date.now();
  for (let i = 0; i < 11; i += 1) await page.getByRole('button', { name: '前の月' }).click();
  await page.getByRole('link', { name: `${String(past.getMonth() + 1)}月10日 絵日記あり` }).click();
  await expect(page.getByText('いちねんまえの にっき')).toBeVisible();
  expect(Date.now() - started).toBeLessThan(10_000);
});

test('SC-005 and SC-008: feed loads within 2 seconds, and turning private hides diaries within 5 seconds', async ({
  page,
  context,
  browser,
}) => {
  const owner = await seedUser(uniqueHandle('sc5o'), 'public');
  const reader = await seedUser(uniqueHandle('sc5r'));
  await seedFollow(reader, owner);
  await signInAs(context, owner);
  for (let i = 1; i <= 20; i += 1) await writeDiary(page, `2026-10-${String(i).padStart(2, '0')}`, `にっき${String(i)}ばんめ`);

  const readerContext = await browser.newContext({ ignoreHTTPSErrors: true });
  await signInAs(readerContext, reader);
  const durations: number[] = [];
  for (let i = 0; i < 20; i += 1) {
    const started = Date.now();
    const res = await readerContext.request.get('/api/v1/feed', { headers: { origin: 'https://localhost:5173' } });
    expect(res.status()).toBe(200);
    durations.push(Date.now() - started);
  }
  durations.sort((a, b) => a - b);
  expect(durations[Math.floor(durations.length * 0.95) - 1]).toBeLessThan(2000);

  const res = await page.request.patch('/api/v1/me', {
    headers: { origin: 'https://localhost:5173' },
    data: { visibility: 'private' },
  });
  expect(res.status()).toBe(200);
  const switchedAt = Date.now();
  await expect
    .poll(async () => {
      const feed = await readerContext.request.get('/api/v1/feed');
      return ((await feed.json()) as { items: unknown[] }).items.length;
    })
    .toBe(0);
  expect(Date.now() - switchedAt).toBeLessThan(5000);
  await readerContext.close();
});

test('SC-004 (002): shows a diary in the handwriting font within 2 seconds on a 10Mbps, 40ms line', async ({ browser }) => {
  const owner = await seedUser(uniqueHandle('sc4'));
  await seedDiary(owner, '2026-10-05', { body: 'きょうは こうえんで ともだちと あそびました。たのしかったです。', weather: 'sunny' });
  // 書体のキャッシュがない、新しいコンテキストで測る
  const context = await browser.newContext({ ignoreHTTPSErrors: true });
  await signInAs(context, owner);
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  await cdp.send('Network.enable');
  await cdp.send('Network.emulateNetworkConditions', {
    offline: false,
    latency: 40,
    downloadThroughput: (10 * 1024 * 1024) / 8,
    uploadThroughput: (5 * 1024 * 1024) / 8,
  });
  const started = Date.now();
  // 開発用サーバーはモジュールをまとめずに配信するため、本番用にビルドした画面で測る
  await page.goto(`${PRODUCTION_PREVIEW}/users/${owner.handle}/diaries/2026-10-05`);
  const body = page.getByLabel('文章');
  await expect(body).toBeVisible();
  const text = (await body.textContent()) ?? '';
  await expect
    .poll(
      () =>
        page.evaluate(
          (t) =>
            // check() は書体が宣言されていないときも真を返すため、Klee One が実際に読み込まれたことも確かめる
            document.fonts.status === 'loaded' &&
            document.fonts.check('16px "Klee One"', t) &&
            [...document.fonts].some((f) => f.family.replaceAll('"', '') === 'Klee One' && f.status === 'loaded'),
          text,
        ),
      {
      timeout: 5000,
      intervals: [50],
    })
    .toBe(true);
  expect(Date.now() - started).toBeLessThan(2000);
  await context.close();
});

// 013 SC-005: フォロー先 20 人が同じ日に書いたとき、日付のみんなの日記のページを開いてから「みんなの日記」の1件目が表示されるまで 2 秒以内
test('SC-005 (013): shows the first friend diary within 2 seconds when 20 followees wrote on the same day', async ({ page, context }) => {
  const viewer = await seedUser(uniqueHandle('p13v'));
  const date = '2026-10-10';
  for (let i = 1; i <= 20; i += 1) {
    const friend = await seedUser(uniqueHandle(`p13f${String(i)}`), 'public');
    await seedFollow(viewer, friend);
    await seedStyledDiary(friend, date, { style: 'text', body: `ともだち${String(i)}の にっき`, weather: 'sunny' });
  }
  await signInAs(context, viewer);
  const started = Date.now();
  // 042 FR-010 による仕様変更(E7): 「みんなの日記」は、その日付のみんなの日記のページ(/friends)にある。見出しは h1 の日付つきの題に変わった
  await page.goto(`/users/${viewer.handle}/diaries/${date}/friends`);
  await expect(page.getByRole('region', { name: 'みんなの日記' })).toBeVisible();
  await expect(page.getByText(/^ともだち\d+の にっき$/).first()).toBeVisible();
  expect(Date.now() - started).toBeLessThan(2000);
});

// 023 SC-002: 日記が約 3,650 件ある人のノートで、表紙を選んでから最初のページまでと、めくった後の隣のページの表示までの時間
test('SC-002 (023): opens a 3,650-diary notebook within 2 seconds, and flips to the next page within 1 second', async ({ page, context }) => {
  const author = await seedUser(uniqueHandle('nbp'), 'public');
  const reader = await seedUser(uniqueHandle('nbr'));
  await seedFollow(reader, author);
  const dates = Array.from({ length: 3650 }, (_, i) => new Date(Date.UTC(2026, 11, 1) - i * 86_400_000).toISOString().slice(0, 10));
  await seedTextDiaries(author, dates, (date) => `ぺーじ ${date}`);
  await signInAs(context, reader);
  await page.emulateMedia({ reducedMotion: 'reduce' });

  await page.goto('/feed');
  const cover = page.getByRole('link', { name: new RegExp(`^${author.handle}さんのノート`) });
  await cover.waitFor();
  const opened = Date.now();
  await cover.click();
  await expect(page.getByText(`ぺーじ ${dates[0]}`, { exact: true })).toBeVisible();
  expect(Date.now() - opened).toBeLessThan(2000);

  const durations: number[] = [];
  for (let i = 1; i <= 30; i += 1) {
    const started = Date.now();
    await page.getByRole('button', { name: '前のページ' }).click();
    await expect(page.getByText(`ぺーじ ${dates[i]}`, { exact: true })).toBeVisible();
    durations.push(Date.now() - started);
  }
  expect(Math.max(...durations)).toBeLessThan(1000);
});
