// 048: フォローの画面の一覧の見出しをスマートフォンで小さくする
import { expect, test } from './helpers/test.ts';
import type { Page } from '@playwright/test';
import { uniqueHandle } from './helpers/auth.ts';
import { seedFollow, seedUser, signInAs } from './helpers/seed-session.ts';

const H2_NAMES = ['承認待ちの申請', 'フォロワー', 'フォロー中', '申請中', 'ブロック中'];

const fontSizeOf = (page: Page, selector: string) => page.locator(selector).first().evaluate((el) => getComputedStyle(el).fontSize);
const headingSizes = async (page: Page) => {
  const sizes: string[] = [];
  for (const name of H2_NAMES) {
    const h2 = page.getByRole('heading', { level: 2, name, exact: true });
    await expect(h2).toBeVisible();
    sizes.push(await h2.evaluate((el) => getComputedStyle(el).fontSize));
  }
  return sizes;
};

/** A でログインする。B は A を承認済みでフォローする(「フォロワー」に B が1人、ほかの4つは空) */
async function seedWorld(context: Parameters<typeof signInAs>[0]) {
  const a = await seedUser(uniqueHandle('ftma'), 'public');
  const b = await seedUser(uniqueHandle('ftmb'), 'private');
  await seedFollow(b, a);
  await signInAs(context, a);
  return { a, b };
}

test.describe('US1: the follow list headings on a narrow screen', () => {
  test('makes the five h2 18px and the h1 20px at 360px and 480px (US1-1, US1-2, SC-001)', async ({ context, page }) => {
    await seedWorld(context);
    for (const width of [360, 480]) {
      await page.setViewportSize({ width, height: 740 });
      await page.goto('/connections');
      expect(await headingSizes(page), `h2 at ${width}px`).toEqual(H2_NAMES.map(() => '18px'));
      expect(await fontSizeOf(page, 'h1'), `h1 at ${width}px`).toBe('20px');
    }
  });

  test('keeps 24px h2 and 32px h1 at 481px and 1280px (US1-3, SC-002)', async ({ context, page }) => {
    await seedWorld(context);
    for (const width of [481, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto('/connections');
      expect(await headingSizes(page), `h2 at ${width}px`).toEqual(H2_NAMES.map(() => '24px'));
      expect(await fontSizeOf(page, 'h1'), `h1 at ${width}px`).toBe('32px');
    }
  });

  test('does not change the names, IDs, buttons and the empty message (US1-5)', async ({ context, page }) => {
    await seedWorld(context);
    const measure = async (width: number) => {
      await page.setViewportSize({ width, height: 800 });
      await page.goto('/connections');
      const followers = page.getByRole('region', { name: 'フォロワー', exact: true });
      await expect(followers.locator('.user-list a')).toBeVisible();
      const of = (sel: string, root = followers) => root.locator(sel).first().evaluate((el) => getComputedStyle(el).fontSize);
      const requests = page.getByRole('region', { name: '承認待ちの申請', exact: true });
      return [await of('.user-list a'), await of('.user-list small'), await of('.user-list button'), await of('p.hint', requests)];
    };
    expect(await measure(360)).toEqual(await measure(1280));
  });

  test('does not change the h2 of other screens (US1-6, SC-004)', async ({ context, page }) => {
    await seedWorld(context);
    const targets = [
      { path: '/profile', name: 'データ' },
      { path: '/settings/security', name: 'パスワード、パスキー、メールアドレス' },
      { path: '/privacy', name: '保存するもの' },
    ];
    for (const target of targets) {
      const sizes: string[] = [];
      for (const width of [360, 1280]) {
        await page.setViewportSize({ width, height: 800 });
        await page.goto(target.path);
        const h2 = page.getByRole('heading', { level: 2, name: target.name, exact: true });
        await expect(h2).toBeVisible();
        sizes.push(await h2.evaluate((el) => getComputedStyle(el).fontSize));
      }
      expect(sizes[0], target.path).toBe(sizes[1]);
    }
  });

  test('keeps the h2 larger than the body and fits in 360px with the text at 200% (US1-4, SC-003)', async ({ context, page }) => {
    await seedWorld(context);
    await page.setViewportSize({ width: 360, height: 740 });
    await page.goto('/connections');
    await headingSizes(page);
    await page.waitForLoadState('networkidle');
    await page.evaluate(() => {
      document.documentElement.style.fontSize = '200%';
    });
    const body = parseFloat(await fontSizeOf(page, 'body'));
    for (const size of await headingSizes(page)) expect(parseFloat(size)).toBeGreaterThan(body);
    // 画面全体の横スクロールは、一覧の利用者の名前(区切りのない20文字の ID)が、048 より前から文字 200% の 360px ではみ出すことがある(048 の CSS なしでも同じ)。
    // 048 の対象は見出しなので、5つの h2 が画面の幅に収まる(見出しが横スクロールの原因にならない)ことを確かめる(FR-004)
    for (const name of H2_NAMES) {
      const right = await page.getByRole('heading', { level: 2, name, exact: true }).evaluate((el) => el.getBoundingClientRect().right);
      expect(right, `${name} right edge`).toBeLessThanOrEqual(360);
    }
  });
});
