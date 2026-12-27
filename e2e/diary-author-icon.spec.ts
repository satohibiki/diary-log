// 021: 日記の見出しの書き手のアイコン(6つの画面、変更・削除の反映、閲覧の規則、読み込みの失敗、読み上げ、狭い画面)
// 023: /feed は表紙の一覧になったため、書き手ごとの日記の見出しは、その人のノートのページ(ユーザーページ)の上で同じに確かめる
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from './helpers/test.ts';
import type { BrowserContext, Locator, Page } from '@playwright/test';
import sharp from 'sharp';
import { uniqueHandle } from './helpers/auth.ts';
import { seedBlock, seedDiary, seedFollow, seedStyledDiary, seedUser, signInAs, type SeededUser } from './helpers/seed-session.ts';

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
// 042 FR-010・FR-017 による仕様変更(E7): 日付の画面の「みんなの日記」の欄は、その日付のみんなの日記のページになった
const friendsPath = (user: SeededUser) => `${viewPath(user)}/friends`;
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

    for (const user of [w.b, w.c]) {
      await page.goto(`/users/${user.handle}`);
      await expectAvatarOf(heading(page, user), user);
      await expectHeadingOrder(heading(page, user));
    }
    await page.goto(`/users/${w.d.handle}`);
    await expect(heading(page, w.d).locator('svg.avatar--default')).toBeVisible();
    await expectHeadingOrder(heading(page, w.d));

    // 表紙の一覧(みんなの日記)も、書き手のアイコンを出す。画像がなければ既定のアイコン
    await page.goto('/feed');
    await expectAvatarOf(page.getByRole('link', { name: new RegExp(`^${w.b.handle}さんのノート`) }), w.b);
    await expect(page.getByRole('link', { name: new RegExp(`^${w.d.handle}さんのノート`) }).locator('svg.avatar--default')).toBeVisible();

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

    // その日付のみんなの日記のページ
    await page.goto(friendsPath(w.a));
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
      // 029 FR-019 による仕様変更(E22): 自分のノートは今日の日記がないと今日のページで開くため、
      // 「前のページ」で seed の日記のページへ移ってから確かめる(view screen の組と確認の内容は変えない)
      if (screen === 'user page') {
        await page.getByRole('button', { name: '前のページ' }).click();
        await expect(page).toHaveURL(new RegExp(`\\?date=${DATE}$`));
        // めくっている間は写しの紙にも同じ見出しが出るため、動きが終わるのを待つ
        await expect(page.locator('.notebook__turn')).toHaveCount(0);
      }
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
      // 045: 画像の差し替えの途中は、読み込み中で変換できない(EncodingError)ことがある。その間は「まだ青くない」として、待ちを続ける
      await expect
        .poll(() =>
          shownColor(page.getByRole('img', { name: 'プロフィール画像' })).then(
            (c) => c.b,
            (error: unknown) => {
              // EncodingError(読み込み中で変換できない)のときだけ「まだ青くない」とみなす。ほかの失敗は、そのまま失敗にする
              if (error instanceof Error && error.message.includes('EncodingError')) return 0;
              throw error;
            },
          ),
        )
        .toBeGreaterThan(150);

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

const AVATAR_REQUESTS = '**/api/v1/users/*/avatar*';

/** 6つの画面を順に開き、日記の見出しが出てから check を呼ぶ。新しい反応は、A が自分の日記を開く前に確かめる */
async function visitScreens(page: Page, w: World, check: () => Promise<void>) {
  expect((await page.request.put(`/api/v1/me/diaries/${DATE}/favorite`, { data: { favorite: true }, headers })).status()).toBe(200);
  for (const path of ['/reactions', '/favorites', `/users/${w.c.handle}`, `/users/${w.b.handle}`, viewPath(w.b), viewPath(w.a), friendsPath(w.a)]) {
    await page.goto(path);
    // みんなの日記のページは、フォロー先の日記の一覧の読み込みまで待つ
    if (path === friendsPath(w.a)) await expect(heading(page, w.b)).toBeVisible();
    await expect(page.locator('.diary-page__heading').first()).toBeVisible();
    await check();
  }
}

test.describe('US3: viewing rules, failures and accessibility', () => {
  test('shows neither the heading nor the icon of diaries the viewer may not read (US3-1)', async ({ context, page }) => {
    const a = await seedUser(uniqueHandle('aia'), 'public');
    const visible = await seedUser(uniqueHandle('aiv'), 'public');
    const hidden = {
      private: await seedUser(uniqueHandle('aip'), 'private'),
      pending: await seedUser(uniqueHandle('aiq'), 'public'),
      blocksViewer: await seedUser(uniqueHandle('air'), 'public'),
      blockedByViewer: await seedUser(uniqueHandle('ais'), 'public'),
    };
    await seedFollow(a, visible);
    await seedFollow(a, hidden.private);
    await seedFollow(a, hidden.pending, 'pending');
    await seedFollow(a, hidden.blocksViewer);
    await seedFollow(a, hidden.blockedByViewer);
    await seedBlock(hidden.blocksViewer, a);
    await seedBlock(a, hidden.blockedByViewer);
    for (const user of [a, visible, ...Object.values(hidden)]) {
      await seedStyledDiary(user, DATE, { style: 'text', body: `${user.handle} の にっき`, weather: 'sunny' });
    }
    for (const user of [visible, ...Object.values(hidden)]) await uploadAvatar(context, user, GREEN);
    await signInAs(context, a);

    const expectNoHidden = async () => {
      for (const user of Object.values(hidden)) {
        await expect(heading(page, user)).toHaveCount(0);
        await expect(page.locator(`.diary-page__heading img[src*="/users/${user.handle}/"]`)).toHaveCount(0);
      }
    };
    for (const path of [`/users/${visible.handle}`, friendsPath(a)]) {
      await page.goto(path);
      await expect(heading(page, visible)).toBeVisible();
      await expectNoHidden();
    }
    // 表紙の一覧にも、閲覧できない人の表紙は出ない
    await page.goto('/feed');
    await expect(page.getByRole('link', { name: new RegExp(`^${visible.handle}さんのノート`) })).toBeVisible();
    for (const user of Object.values(hidden)) await expect(page.getByRole('link', { name: new RegExp(`^${user.handle}さん`) })).toHaveCount(0);
    for (const user of Object.values(hidden)) {
      for (const path of [viewPath(user), `/users/${user.handle}`]) {
        const answered = page.waitForResponse((r) => new URL(r.url()).pathname.startsWith(`/api/v1/users/${user.handle}`) && r.status() === 404);
        await page.goto(path);
        await answered;
        await expectNoHidden();
      }
    }
    // お気に入りと新しい反応は自分の日記だけで、閲覧できない利用者の日記は並ばない
    for (const path of ['/favorites', '/reactions']) {
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await expectNoHidden();
    }
  });

  test('requests nothing from other origins on the six screens (US3-2、SC-004)', async ({ context, page }) => {
    const w = await world(context);
    const origins = new Set<string>();
    page.on('request', (r) => {
      const url = new URL(r.url());
      if (url.protocol !== 'data:' && url.protocol !== 'blob:') origins.add(url.origin);
    });
    await visitScreens(page, w, () => page.waitForLoadState('networkidle'));
    expect([...origins]).toEqual([ORIGIN]);
  });

  test('shows the default icon and the whole diary when the avatars cannot be loaded (US3-3、SC-006)', async ({ context, page }) => {
    const w = await world(context);
    await page.route(AVATAR_REQUESTS, (route) => route.abort());
    await visitScreens(page, w, async () => {
      const first = page.locator('.diary-page__heading').first();
      await expect(first.locator('svg.avatar--default')).toBeVisible();
      await expect(page.locator('.diary-page__heading img')).toHaveCount(0);
      await expect(first.locator('h2')).toBeVisible();
      await expect(first.locator('.diary-page__nickname')).toBeVisible();
      await expect(page.getByLabel('文章').first()).toBeVisible();
      await expect(page.getByRole('alert')).toHaveCount(0);
    });
    // B の絵日記は、絵も表示される
    await page.goto(viewPath(w.b));
    // 絵の画像の読み込み完了(デコード)を明示的に待つ。失敗(壊れた画像)なら decode() が拒否されてテストも失敗する
    const picture = page.locator('figure img');
    await expect(picture).toBeVisible();
    await picture.evaluate((el: HTMLImageElement) => el.decode());
    expect(await picture.evaluate((el: HTMLImageElement) => el.naturalWidth)).toBeGreaterThan(0);
  });

  test('reads out the date and the name but not the icon, with no serious violations (US3-4)', async ({ context, page }) => {
    const w = await world(context);
    for (const path of [`/users/${w.b.handle}`, viewPath(w.b)]) {
      await page.goto(path);
      const own = heading(page, w.b);
      // Firefox は expect(...) の直後に axe を実行するとページが落ちることがあるため、waitFor() で待って先に調べる(accessibility.spec.ts と同じ)
      await own.locator('img.avatar').waitFor();
      const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
      const serious = results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
      expect(serious.map((v) => `${v.id}: ${v.help} ${v.nodes.map((n) => n.html).join(' | ')}`)).toEqual([]);

      await expectAvatarOf(own, w.b);
      await expect(own).toMatchAriaSnapshot(`
        - heading /2026年11月25日/ [level=2]
        - paragraph: ${w.b.handle}
      `);
      await expect(own.getByRole('img')).toHaveCount(0);
    }
  });

  for (const nickname of ['ながいなまえのひとのえにっきのなまえです', 'W'.repeat(20)]) {
    test(`keeps the icon beside a long name without horizontal scroll at 360px and 320px: ${nickname.slice(0, 4)} (US3-5、SC-007)`, async ({ context, page }) => {
      const author = await seedUser(uniqueHandle('ail'), 'public');
      await seedStyledDiary(author, DATE, { style: 'text', body: 'ながい なまえの にっき', weather: 'sunny' });
      await uploadAvatar(context, author, BLUE);
      expect((await context.request.patch('/api/v1/me', { data: { nickname }, headers })).status()).toBe(200);
      const viewer = await seedUser(uniqueHandle('aia'), 'private');
      await seedFollow(viewer, author);
      await signInAs(context, viewer);

      for (const width of [360, 320]) {
        await page.setViewportSize({ width, height: 740 });
        for (const path of [`/users/${author.handle}`, viewPath(author)]) {
          await page.goto(path);
          const scope = page.locator('.diary-page__heading').filter({ hasText: nickname });
          await expect(scope.locator('img.avatar')).toBeVisible();
          await expectIconBeforeName(scope);
          expect((await box(icon(scope))).width).toBeCloseTo(40, 0);
          expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
        }
      }
    });
  }
});
