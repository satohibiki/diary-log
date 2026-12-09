// 021: 日記の見出しの書き手のアイコン(6つの画面、変更・削除の反映、閲覧の規則、読み込みの失敗、読み上げ、狭い画面)
import { expect, test, type BrowserContext, type Locator, type Page } from '@playwright/test';
import sharp from 'sharp';
import { uniqueHandle } from './helpers/auth.ts';
import { seedDiary, seedFollow, seedStyledDiary, seedUser, signInAs, type SeededUser } from './helpers/seed-session.ts';

const DATE = '2026-11-25';
const ORIGIN = 'https://localhost:5173';
const headers = { origin: ORIGIN };

type Color = { r: number; g: number; b: number };
const RED: Color = { r: 220, g: 20, b: 20 };
const GREEN: Color = { r: 20, g: 160, b: 20 };
const BLUE: Color = { r: 20, g: 20, b: 220 };

/** その利用者としてログインし、単色の画像をアイコンに登録する。呼び出しの後は、画面で使う利用者を signInAs し直す */
async function uploadAvatar(context: BrowserContext, user: SeededUser, color: Color): Promise<void> {
  await signInAs(context, user);
  const buffer = await sharp({ create: { width: 200, height: 200, channels: 3, background: color } }).png().toBuffer();
  const res = await context.request.put('/api/v1/me/avatar', {
    multipart: { image: { name: 'avatar.png', mimeType: 'image/png', buffer } },
    headers,
  });
  expect(res.status()).toBe(204);
}

type World = { a: SeededUser; b: SeededUser; c: SeededUser; d: SeededUser };

/**
 * A(画面を操作する利用者)が B・C・D の承認済みのフォロワー。全員に同じ日付の日記がある。
 * A・B・C は別々の色のアイコンを登録し、D は未登録。A の日記には B の「いいね」がつく(新しい反応の一覧に出る)
 */
async function world(context: BrowserContext): Promise<World> {
  const a = await seedUser(uniqueHandle('aia'), 'public');
  const b = await seedUser(uniqueHandle('aib'), 'public');
  const c = await seedUser(uniqueHandle('aic'), 'public');
  const d = await seedUser(uniqueHandle('aid'), 'public');
  for (const followee of [b, c, d]) await seedFollow(a, followee);
  await seedFollow(b, a);
  await seedStyledDiary(a, DATE, { style: 'text', body: 'じぶんの にっき', weather: 'sunny' });
  await seedDiary(b, DATE, { body: 'B の にっき', weather: 'cloudy' });
  await seedStyledDiary(c, DATE, { style: 'text', body: 'C の にっき', weather: 'rainy' });
  await seedStyledDiary(d, DATE, { style: 'line', body: 'D の にっき' });
  await uploadAvatar(context, a, RED);
  await uploadAvatar(context, c, BLUE);
  await uploadAvatar(context, b, GREEN);
  expect((await context.request.put(`/api/v1/users/${a.handle}/diaries/${DATE}/like`, { data: { liked: true }, headers })).status()).toBe(200);
  await signInAs(context, a);
  return { a, b, c, d };
}

const viewPath = (user: SeededUser) => `/users/${user.handle}/diaries/${DATE}`;
const heading = (page: Page, user: SeededUser) => page.locator('.diary-page__heading').filter({ hasText: user.handle });
const icon = (scope: Locator) => scope.locator('.diary-page__author .avatar');

async function box(locator: Locator) {
  const result = await locator.boundingBox();
  if (!result) throw new Error('要素が表示されていません');
  return result;
}

/** 後の要素が、先の要素の右(同じ行)か下(折り返し)にある */
async function expectAfter(first: Locator, second: Locator) {
  const a = await box(first);
  const b = await box(second);
  expect(b.x >= a.x + a.width || b.y >= a.y + a.height).toBe(true);
}

/** アイコンと名前が同じ行に、この順で並ぶ */
async function expectIconBeforeName(scope: Locator) {
  const mark = await box(icon(scope));
  const name = await box(scope.locator('.diary-page__nickname'));
  expect(name.x).toBeGreaterThanOrEqual(mark.x + mark.width);
  expect(mark.y + mark.height / 2).toBeGreaterThan(name.y);
  expect(mark.y + mark.height / 2).toBeLessThan(name.y + name.height);
}

/** 見出しが「日付 →(★)→ アイコン → 名前」の順 */
async function expectHeadingOrder(scope: Locator, favorite = false) {
  const date = scope.locator('h2');
  if (favorite) {
    const star = scope.locator('.favorite-star');
    await expectAfter(date, star);
    await expectAfter(star, icon(scope));
  } else {
    await expectAfter(date, icon(scope));
  }
  await expectIconBeforeName(scope);
}

/** 見出しのアイコンが、その書き手の画像で、読み込み済み */
async function expectAvatarOf(scope: Locator, user: SeededUser) {
  const img = scope.locator('img.avatar');
  await expect(img).toHaveAttribute('src', new RegExp(`^/api/v1/users/${user.handle}/avatar\\?v=\\d+$`));
  await expect.poll(() => img.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0)).toBe(true);
}

test.describe('US1: icons of other authors', () => {
  test('puts each author’s icon between the date and the name on all the screens (US1-1〜6)', async ({ context, page }) => {
    const w = await world(context);
    const avatarRequests: string[] = [];
    page.on('request', (r) => {
      const path = new URL(r.url()).pathname;
      if (path.endsWith('/avatar')) avatarRequests.push(path);
    });

    await page.goto('/feed');
    for (const user of [w.b, w.c]) {
      await expectAvatarOf(heading(page, user), user);
      await expectHeadingOrder(heading(page, user));
    }
    await expect(heading(page, w.d).locator('svg.avatar--default')).toBeVisible();
    await expectHeadingOrder(heading(page, w.d));

    for (const user of [w.b, w.c]) {
      await page.goto(viewPath(user));
      await expectAvatarOf(heading(page, user), user);
      await expectHeadingOrder(heading(page, user));
    }
    await page.goto(viewPath(w.d));
    await expect(heading(page, w.d).locator('svg.avatar--default')).toBeVisible();
    await expect(heading(page, w.d).locator('img')).toHaveCount(0);

    // ユーザーページ
    await page.goto(`/users/${w.b.handle}`);
    await expectAvatarOf(heading(page, w.b), w.b);
    await expectHeadingOrder(heading(page, w.b));

    // お気に入り(★ はアイコンの前)と、新しい反応。新しい反応は、A が自分の日記を開くと既読になるため先に確かめる
    expect((await page.request.put(`/api/v1/me/diaries/${DATE}/favorite`, { data: { favorite: true }, headers })).status()).toBe(200);
    for (const path of ['/reactions', '/favorites', viewPath(w.a)]) {
      await page.goto(path);
      const own = heading(page, w.a).first();
      await expectAvatarOf(own, w.a);
      await expectHeadingOrder(own, true);
    }

    // カレンダーの日付の画面の「みんなの日記」(A の閲覧画面の下)
    const friends = page.getByRole('region', { name: 'みんなの日記' });
    await expectAvatarOf(friends.locator('.diary-page__heading').filter({ hasText: w.c.handle }), w.c);
    await expectHeadingOrder(friends.locator('.diary-page__heading').filter({ hasText: w.c.handle }));

    expect(avatarRequests).toContain(`/api/v1/users/${w.b.handle}/avatar`);
    expect(avatarRequests).toContain(`/api/v1/users/${w.c.handle}/avatar`);
    expect(avatarRequests).not.toContain(`/api/v1/users/${w.d.handle}/avatar`);
  });
});

/** 文書を読み込み直さずに(SPA の画面遷移で)プロフィールを開く */
async function openProfile(page: Page) {
  await page.getByRole('navigation', { name: 'メイン' }).getByRole('link', { name: 'プロフィール' }).click();
  await expect(page.getByLabel('プロフィール画像', { exact: true })).toBeVisible();
}

/** 表示している画像の中央の色 */
const shownColor = (img: Locator) =>
  img.evaluate(async (el: HTMLImageElement) => {
    await el.decode();
    const canvas = document.createElement('canvas');
    canvas.width = 1;
    canvas.height = 1;
    const draw = canvas.getContext('2d');
    if (!draw) throw new Error('canvas が使えません');
    draw.drawImage(el, el.naturalWidth / 2, el.naturalHeight / 2, 1, 1, 0, 0, 1, 1);
    const [r = 0, g = 0, b = 0] = draw.getImageData(0, 0, 1, 1).data;
    return { r, g, b };
  });

/** WebP への変換と色の管理による差を許して比べる */
async function expectColor(img: Locator, color: Color) {
  const shown = await shownColor(img);
  for (const key of ['r', 'g', 'b'] as const) expect(Math.abs(shown[key] - color[key]), key).toBeLessThan(40);
}

test.describe('US2: one’s own icon follows the profile', () => {
  // 一覧(自分のユーザーページ)と閲覧画面の両方で確かめる
  for (const screen of ['view screen', 'user page'] as const) {
    test(`shows the changed and the deleted avatar on the ${screen} without reloading the document (US2-1〜3)`, async ({ context, page }) => {
      const me = await seedUser(uniqueHandle('aim'), 'private');
      await seedStyledDiary(me, DATE, { style: 'text', body: 'じぶんの にっき', weather: 'sunny' });
      await uploadAvatar(context, me, RED);
      const path = screen === 'view screen' ? viewPath(me) : `/users/${me.handle}`;
      const img = heading(page, me).locator('img.avatar');

      await page.goto(path);
      await page.evaluate(() => {
        document.body.dataset['sameDocument'] = 'yes';
      });
      await expectAvatarOf(heading(page, me), me);
      await expectColor(img, RED);
      const before = await img.getAttribute('src');

      await openProfile(page);
      await page.getByLabel('プロフィール画像', { exact: true }).setInputFiles({
        name: 'blue.png',
        mimeType: 'image/png',
        buffer: await sharp({ create: { width: 200, height: 200, channels: 3, background: BLUE } }).png().toBuffer(),
      });
      await expect(page.getByRole('button', { name: '画像を削除' })).toBeVisible();
      await expect.poll(() => shownColor(page.getByRole('img', { name: 'プロフィール画像' })).then((c) => c.b)).toBeGreaterThan(150);

      const requested = page.waitForResponse((r) => {
        const url = new URL(r.url());
        return url.pathname === `/api/v1/users/${me.handle}/avatar` && url.search !== '' && url.pathname + url.search !== before;
      });
      await page.goBack();
      await expectAvatarOf(heading(page, me), me);
      const response = await requested;
      expect(response.status()).toBe(200);
      expect(await img.getAttribute('src')).not.toBe(before);
      await expectColor(img, BLUE);

      await openProfile(page);
      await page.getByRole('button', { name: '画像を削除' }).click();
      await expect(page.getByRole('button', { name: '画像を削除' })).toHaveCount(0);
      await page.goBack();
      await expect(heading(page, me).locator('svg.avatar--default')).toBeVisible();
      await expect(heading(page, me).locator('img')).toHaveCount(0);
      expect(await page.evaluate(() => document.body.dataset['sameDocument'])).toBe('yes');
    });
  }
});
