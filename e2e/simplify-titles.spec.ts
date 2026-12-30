// 046: 画面の見出しを簡素にし、スマートフォンでは小さくする。戻るアイコン・相手のページの上部
import { expect, test } from './helpers/test.ts';
import type { Page } from '@playwright/test';
import { uniqueHandle } from './helpers/auth.ts';
import { tabTo } from './helpers/keyboard.ts';
import { seedFollow, seedStyledDiary, seedUser, signInAs, type SeededUser } from './helpers/seed-session.ts';

const DATE = '2026-11-26';
const viewPath = (owner: SeededUser) => `/users/${owner.handle}/diaries/${DATE}`;

/** 公開中の A(日記1件)と、承認済みのフォロワー B。B でログインする */
async function seedWorld(context: Parameters<typeof signInAs>[0], as: 'owner' | 'follower') {
  const owner = await seedUser(uniqueHandle('stto'), 'public');
  const follower = await seedUser(uniqueHandle('sttf'), 'private');
  await seedFollow(follower, owner);
  await seedStyledDiary(owner, DATE, { style: 'text', body: 'みじかい にっき', weather: 'sunny' });
  await signInAs(context, as === 'owner' ? owner : follower);
  return { owner, follower };
}

async function expectDiaryAfterHeading(page: Page) {
  // US1-5: 読み上げの順は DOM の順。h1 → 日記
  const order = await page.evaluate(() => {
    const h1 = document.querySelector('h1');
    const diary = document.querySelector('.diary-page');
    return h1 !== null && diary !== null ? h1.compareDocumentPosition(diary) & Node.DOCUMENT_POSITION_FOLLOWING : 0;
  });
  expect(order).toBeTruthy();
}

test.describe('US1: the likes and comments page headings', () => {
  for (const [kind, text] of [
    ['likes', 'いいね'],
    ['comments', 'コメント'],
  ] as const) {
    test(`shows only "${text}" as the heading on someone else's diary (US1-1, US1-2)`, async ({ context, page }) => {
      const { owner } = await seedWorld(context, 'follower');
      await page.goto(`${viewPath(owner)}/${kind}`);
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(text);
      await expect(page.locator('.diary-page__nickname')).toContainText(owner.handle);
      await expect(page.locator('.diary-page h2')).toContainText('2026年11月26日');
      await expectDiaryAfterHeading(page);
    });

    test(`shows only "${text}" as the heading on your own diary (US1-3)`, async ({ context, page }) => {
      const { owner } = await seedWorld(context, 'owner');
      await page.goto(`${viewPath(owner)}/${kind}`);
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(text);
      await expect(page.locator('.diary-page h2')).toContainText('2026年11月26日');
      await expectDiaryAfterHeading(page);
    });
  }
});

// US2: スマートフォンの幅(480px 以下)でだけ、ページの見出し(h1)を小さくする。見た目の調整の確認
test.describe('US2: the heading size on a narrow screen', () => {
  const fontSizeOf = (page: Page, selector: string) => page.locator(selector).first().evaluate((el) => getComputedStyle(el).fontSize);

  /** 見出しを持つ画面。calendar は、もともと PC でも 1.25rem */
  async function screens(context: Parameters<typeof signInAs>[0]) {
    const { owner, follower } = await seedWorld(context, 'follower');
    return [
      { name: 'feed', path: '/feed', desktop: '32px' },
      { name: 'favorites', path: '/favorites', desktop: '32px' },
      { name: 'search', path: '/search', desktop: '32px' },
      { name: 'reactions', path: '/reactions', desktop: '32px' },
      { name: 'connections', path: '/connections', desktop: '32px' },
      { name: 'profile', path: '/profile', desktop: '32px' },
      // 日付のみんなの日記は、自分のページだけ開ける。日記がない日でも見出しはある
      { name: 'friends', path: `/users/${follower.handle}/diaries/${DATE}/friends`, desktop: '32px' },
      { name: 'comments', path: `${viewPath(owner)}/comments`, desktop: '32px' },
      { name: 'calendar', path: '/calendar', desktop: '20px' },
    ];
  }

  test('makes every h1 20px at 360px and keeps 32px at 1280px, except the calendar (FR-004, FR-005, SC-002)', async ({ context, page }) => {
    for (const screen of await screens(context)) {
      await page.setViewportSize({ width: 360, height: 740 });
      await page.goto(screen.path);
      await expect(page.locator('h1').first()).toBeVisible();
      expect(await fontSizeOf(page, 'h1'), `${screen.name} at 360px`).toBe('20px');
      await page.setViewportSize({ width: 1280, height: 800 });
      expect(await fontSizeOf(page, 'h1'), `${screen.name} at 1280px`).toBe(screen.desktop);
    }
  });

  test('switches at 480px: 20px at 480px and 32px at 481px (Edge Cases)', async ({ context, page }) => {
    await seedWorld(context, 'follower');
    await page.goto('/favorites');
    await expect(page.locator('h1').first()).toBeVisible();
    await page.setViewportSize({ width: 480, height: 740 });
    expect(await fontSizeOf(page, 'h1')).toBe('20px');
    await page.setViewportSize({ width: 481, height: 740 });
    expect(await fontSizeOf(page, 'h1')).toBe('32px');
  });

  test('does not change the text size of the body and the buttons (FR-007, US2-4)', async ({ context, page }) => {
    const { owner } = await seedWorld(context, 'follower');
    const sizes: string[][] = [];
    for (const width of [360, 1280]) {
      await page.setViewportSize({ width, height: 740 });
      await page.goto(`${viewPath(owner)}/comments`);
      await expect(page.locator('h1')).toBeVisible();
      // 055: 戻るアイコンの行(p.back-link-row)は、見出しと同じ大きさ(2em / 1.25rem)にして 1lh をそろえる配置の道具で、本文ではない(見える文字を持たない)。本文の大きさの確認から外す
      sizes.push([await fontSizeOf(page, 'main p:not(.back-link-row), .diary-page p'), await fontSizeOf(page, 'button'), await fontSizeOf(page, 'h2')]);
    }
    expect(sizes[0]).toEqual(sizes[1]);
  });

  test('keeps the comments heading on one line at 360px (US1-4, SC-001)', async ({ context, page }) => {
    const { owner } = await seedWorld(context, 'follower');
    await page.setViewportSize({ width: 360, height: 740 });
    await page.goto(`${viewPath(owner)}/comments`);
    const heading = page.getByRole('heading', { level: 1 });
    await expect(heading).toHaveText('コメント');
    const { height, lineHeight } = await heading.evaluate((el) => ({ height: el.getBoundingClientRect().height, lineHeight: parseFloat(getComputedStyle(el).lineHeight) || parseFloat(getComputedStyle(el).fontSize) * 1.2 }));
    expect(height).toBeLessThanOrEqual(lineHeight * 1.5);
  });

  test('keeps the heading larger than the body and fits in 360px with the text at 200% (FR-006, US2-3, SC-005)', async ({ context, page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    for (const screen of await screens(context)) {
      await page.goto(screen.path);
      await expect(page.locator('h1').first()).toBeVisible();
      await page.waitForLoadState('networkidle');
      await page.evaluate(() => {
        document.documentElement.style.fontSize = '200%';
      });
      const [h1, body] = [parseFloat(await fontSizeOf(page, 'h1')), parseFloat(await fontSizeOf(page, 'body'))];
      expect(h1, `${screen.name} heading vs body`).toBeGreaterThan(body);
      // 画面全体の横スクロールは、プロフィール・日付のみんなの日記が、046 より前から文字 200% の 360px ではみ出す(046 の CSS なしでも同じ)。
      // 046 の対象は見出しなので、見出しが画面の幅に収まる(見出しが横スクロールの原因にならない)ことを確かめる(FR-006)
      const right = await page.locator('h1').first().evaluate((el) => el.getBoundingClientRect().right);
      expect(right, `${screen.name} heading right edge`).toBeLessThanOrEqual(360);
    }
  });
});

// US3: 戻るアイコン
test.describe('US3: the back icon', () => {
  const backLink = (page: Page, name = '日記に戻る') => page.getByRole('link', { name });

  /** 戻るアイコンのあるページ。日付のみんなの日記は、自分の日記がある日(own)とない日(none) */
  async function pages(context: Parameters<typeof signInAs>[0]) {
    const { owner } = await seedWorld(context, 'owner');
    return {
      owner,
      list: [
        { name: '日記に戻る', path: `${viewPath(owner)}/comments` },
        { name: '日記に戻る', path: `${viewPath(owner)}/likes` },
        { name: '日記に戻る', path: `${viewPath(owner)}/friends` },
        { name: 'この日の画面に戻る', path: `${viewPath(owner).replace(DATE, '2026-11-25')}/friends` },
      ],
    };
  }

  test('shows an icon without visible text, with the name for assistive technology (US3-1, FR-008)', async ({ context, page }) => {
    const { list } = await pages(context);
    for (const item of list) {
      await page.goto(item.path);
      await expect(backLink(page, item.name)).toBeVisible();
      // 名前の文字は、読み上げのためだけに 1px × 1px の大きさで持つ(見える大きさを持たない)
      const nameBox = await backLink(page, item.name).locator('.icon-link__name').boundingBox();
      expect(nameBox?.width).toBeLessThanOrEqual(1);
      expect(nameBox?.height).toBeLessThanOrEqual(1);
      await expect(backLink(page, item.name).locator('svg')).toBeVisible();
    }
  });

  test('is at least 44px by 44px (FR-010)', async ({ context, page }) => {
    const { list } = await pages(context);
    for (const item of list) {
      await page.goto(item.path);
      const box = await backLink(page, item.name).boundingBox();
      expect(box?.width).toBeGreaterThanOrEqual(44);
      expect(box?.height).toBeGreaterThanOrEqual(44);
    }
  });

  test('shows the name in a tooltip on hover and focus, within the screen at 360px, and hides it with Escape (FR-010)', async ({ context, page }) => {
    const { owner } = await pages(context);
    await page.setViewportSize({ width: 360, height: 740 });
    await page.goto(`${viewPath(owner)}/comments`);
    const link = backLink(page);
    const name = link.locator('.icon-link__name');
    // ふだんの名前は 1px × 1px(見えない)。吹き出しで見せるときは、文字の大きさになる
    const shown = async () => ((await name.boundingBox())?.width ?? 0) > 1;
    await expect.poll(shown).toBe(false);
    await link.hover();
    await expect.poll(shown).toBe(true);
    await expect(name).toHaveText('日記に戻る');
    const box = await name.boundingBox();
    expect(box?.x).toBeGreaterThanOrEqual(0);
    expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(360);
    await page.keyboard.press('Escape');
    await expect.poll(shown).toBe(false);
    await page.mouse.move(300, 400);
    await tabTo(page, '日記に戻る', 'link');
    await expect.poll(shown).toBe(true);
    await page.keyboard.press('Escape');
    await expect.poll(shown).toBe(false);
  });

  test('goes back to the diary view with the mouse and with Enter (US3-2, SC-003)', async ({ context, page }) => {
    const { owner } = await pages(context);
    await page.goto(`${viewPath(owner)}/comments`);
    await backLink(page).click();
    await expect(page).toHaveURL(viewPath(owner));
    await page.goto(`${viewPath(owner)}/likes`);
    await backLink(page).focus();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(viewPath(owner));
  });

  test('has the same position and size on the three pages, in the same row as the heading (US3-6, FR-011, 055 FR-004)', async ({ context, page }) => {
    const { owner } = await pages(context);
    const boxes = [];
    for (const kind of ['comments', 'likes', 'friends']) {
      await page.goto(`${viewPath(owner)}/${kind}`);
      const box = await backLink(page).boundingBox();
      const heading = await page.getByRole('heading', { level: 1 }).boundingBox();
      // 055 FR-004 で 046 FR-011 の「見出しの上」を「見出しと同じ行の左端」に置き換えた(期待値は緩めない: 右端 ≤ 見出しの左端、縦の範囲が重なる)
      expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(heading?.x ?? 0);
      expect(Math.max(box?.y ?? 0, heading?.y ?? 0)).toBeLessThan(Math.min((box?.y ?? 0) + (box?.height ?? 0), (heading?.y ?? 0) + (heading?.height ?? 0)));
      boxes.push([box?.x, box?.width, box?.height]);
    }
    expect(boxes[1]).toEqual(boxes[0]);
    expect(boxes[2]).toEqual(boxes[0]);
  });

  test('keeps the icon color and the focus outline in dark mode and forced colors (FR-012)', async ({ context, page }) => {
    const { owner } = await pages(context);
    for (const media of [{ colorScheme: 'dark' as const }, { forcedColors: 'active' as const }]) {
      await page.emulateMedia(media);
      await page.goto(`${viewPath(owner)}/comments`);
      const link = backLink(page);
      const [color, background] = await link.evaluate((el) => [getComputedStyle(el).color, getComputedStyle(document.body).backgroundColor]);
      expect(color).not.toBe(background);
      await tabTo(page, '日記に戻る', 'link');
      expect(await link.evaluate((el) => getComputedStyle(el).outlineStyle)).not.toBe('none');
    }
  });

  test('fits in 360px with the text at 200% and does not cause a horizontal scroll (SC-005)', async ({ context, page }) => {
    const { owner } = await pages(context);
    await page.setViewportSize({ width: 360, height: 740 });
    await page.goto(`${viewPath(owner)}/likes`);
    await expect(backLink(page)).toBeVisible();
    await page.waitForLoadState('networkidle');
    await page.evaluate(() => {
      document.documentElement.style.fontSize = '200%';
    });
    const box = await backLink(page).boundingBox();
    expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(360);
    // 文字 200% の 360px の画面全体の横スクロールは、046 より前から日記の欄などで起きる。戻るアイコンの追加で増えないことを、見出しの上の行の幅で確かめる
    expect(await page.locator('.back-link-row').evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
  });
});

// US4: 相手のページ(自分の日記を含む)の上部に、プロフィール画像・ニックネーム・ID を出さない
test.describe('US4: the top of the user page', () => {
  /** 上部の見出しがなく、画面に表示しない h1 が1つだけあり、ノートが表示される */
  async function expectNoHeader(page: Page, nickname: string) {
    await expect(page.locator('header.user-header')).toHaveCount(0);
    await expect(page.getByText(/^ID: /)).toHaveCount(0);
    // ノートの領域の外にプロフィール画像がない
    expect(await page.evaluate(() => [...document.querySelectorAll('img.avatar')].filter((img) => img.closest('[role="region"]') === null && img.closest('.app-header') === null).length)).toBe(0);
    const headings = page.getByRole('heading', { level: 1 });
    await expect(headings).toHaveCount(1);
    await expect(headings).toHaveText(nickname);
    const box = await headings.boundingBox();
    expect(box?.width ?? 0).toBeLessThanOrEqual(1);
    expect(box?.height ?? 0).toBeLessThanOrEqual(1);
  }

  test("shows the notebook without a header on someone else's page (US4-1, US4-3, SC-004)", async ({ context, page }) => {
    const { owner } = await seedWorld(context, 'follower');
    await page.goto(`/users/${owner.handle}`);
    await expect(page.locator('.notebook__page .diary-page')).toBeVisible();
    await expectNoHeader(page, owner.handle);
  });

  test('shows your own notebook without a header, opened with the toolbar (US4-2)', async ({ context, page }) => {
    const { owner } = await seedWorld(context, 'owner');
    await page.goto('/calendar');
    await page.getByRole('link', { name: '自分の日記', exact: true }).first().click();
    await expect(page).toHaveURL(`/users/${owner.handle}`);
    await expect(page.locator('.notebook__page')).toBeVisible();
    await expectNoHeader(page, owner.handle);
  });

  test('keeps the notice when the notebook cannot be read, without the header (US4-4, FR-015)', async ({ context, page }) => {
    const owner = await seedUser(uniqueHandle('sttp'), 'private');
    const stranger = await seedUser(uniqueHandle('stts'), 'private');
    await seedStyledDiary(owner, DATE, { style: 'text', body: 'ひみつの にっき', weather: 'sunny' });
    await signInAs(context, stranger);
    await page.goto(`/users/${owner.handle}`);
    await expect(page.getByText(/承認されると/)).toBeVisible();
    await expectNoHeader(page, owner.handle);
    await expect(page.getByText('ひみつの にっき')).toHaveCount(0);
  });

  test('keeps the nickname, the ID and the picture on the profile screen (FR-016)', async ({ context, page }) => {
    const { follower } = await seedWorld(context, 'follower');
    await page.goto('/profile');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.getByText(`ID: ${follower.handle}`)).toBeVisible();
  });
});
