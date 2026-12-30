// 055: 「いいね」・コメント・日付のみんなの日記のページで、見出しを戻るアイコンの右の同じ行に置く
import { expect, test } from './helpers/test.ts';
import type { Locator, Page } from '@playwright/test';
import { uniqueHandle } from './helpers/auth.ts';
import { tabTo } from './helpers/keyboard.ts';
import { seedStyledDiary, seedUser, signInAs, type SeededUser } from './helpers/seed-session.ts';

const DATE = '2026-11-26';
/** 自分の日記がない日(日付のみんなの日記の「この日の画面に戻る」)。046 の simplify-titles.spec.ts と同じ */
const NO_DIARY_DATE = '2026-11-25';
const WIDTHS = [360, 1280] as const;

/** 公開の利用者と日記1件。本人でログインする */
async function seedOwner(context: Parameters<typeof signInAs>[0]) {
  const owner = await seedUser(uniqueHandle('blit'), 'public');
  await seedStyledDiary(owner, DATE, { style: 'text', body: 'みじかい にっき', weather: 'sunny' });
  await signInAs(context, owner);
  return owner;
}

const base = (owner: SeededUser, date = DATE) => `/users/${owner.handle}/diaries/${date}`;

/** 戻るアイコンのあるページ(4か所) */
function allPages(owner: SeededUser) {
  return [
    { label: 'comments', name: '日記に戻る', path: `${base(owner)}/comments` },
    { label: 'likes', name: '日記に戻る', path: `${base(owner)}/likes` },
    { label: 'friends', name: '日記に戻る', path: `${base(owner)}/friends` },
    { label: 'friends (no diary)', name: 'この日の画面に戻る', path: `${base(owner, NO_DIARY_DATE)}/friends` },
  ];
}

const backLink = (page: Page, name: string) => page.getByRole('link', { name });

type Rect = { left: number; right: number; top: number; bottom: number };

/** h1 の1行目の矩形(Range.getClientRects()[0])と、全部の行の矩形。文字の領域は半行送りが上下に等しく入るため、行の中心と一致する */
async function headingLines(h1: Locator): Promise<Rect[]> {
  return h1.evaluate((el) => {
    const range = document.createRange();
    range.selectNodeContents(el);
    return [...range.getClientRects()].map((r) => ({ left: r.left, right: r.right, top: r.top, bottom: r.bottom }));
  });
}

async function iconRect(link: Locator): Promise<Rect> {
  const box = await link.boundingBox();
  if (box === null) throw new Error('戻るアイコンの位置が取れません');
  return { left: box.x, right: box.x + box.width, top: box.y, bottom: box.y + box.height };
}

const centerY = (r: Rect) => (r.top + r.bottom) / 2;

/** アイコンの右端 ≤ h1 の左端で、縦の範囲が重なり、1行目の縦の中心の差が 1px 以内 */
async function expectSameRow(page: Page, name: string, label: string) {
  const link = backLink(page, name);
  const h1 = page.getByRole('heading', { level: 1 });
  await expect(h1).toBeVisible();
  const icon = await iconRect(link);
  const box = await h1.boundingBox();
  const lines = await headingLines(h1);
  const first = lines[0];
  if (box === null || first === undefined) throw new Error('見出しの位置が取れません');
  expect(icon.right, `${label}: icon right ≤ heading left`).toBeLessThanOrEqual(box.x);
  expect(Math.max(icon.top, box.y), `${label}: vertical ranges overlap`).toBeLessThan(Math.min(icon.bottom, box.y + box.height));
  expect(Math.abs(centerY(first) - centerY(icon)), `${label}: first line center`).toBeLessThanOrEqual(1);
}

test.describe('US1: the likes and comments headings are on the right of the back icon (055)', () => {
  for (const kind of ['likes', 'comments'] as const) {
    for (const width of WIDTHS) {
      test(`puts the ${kind} heading in the same row, right of the back icon, at ${width}px (US1-1, US1-2, SC-001)`, async ({ context, page }) => {
        const owner = await seedOwner(context);
        await page.setViewportSize({ width, height: 740 });
        await page.goto(`${base(owner)}/${kind}`);
        await expectSameRow(page, '日記に戻る', `${kind} ${width}px`);
        const h1 = page.getByRole('heading', { level: 1 });
        // 1行に収まる(US1-4)
        expect(await headingLines(h1)).toHaveLength(1);
        // 戻るアイコンだけの行がない。日記は見出しの下にある(US1-3)
        const icon = await iconRect(backLink(page, '日記に戻る'));
        const box = await h1.boundingBox();
        expect(box?.y ?? Infinity).toBeLessThan(icon.bottom);
        const diary = await page.locator('.diary-page').boundingBox();
        expect(diary?.y ?? 0).toBeGreaterThanOrEqual((box?.y ?? 0) + (box?.height ?? 0));
      });
    }
  }
});

test.describe('US2: the date friends heading is on the right of the back icon (055)', () => {
  for (const [label, date, name] of [
    ['with your diary', DATE, '日記に戻る'],
    ['without your diary', NO_DIARY_DATE, 'この日の画面に戻る'],
  ] as const) {
    for (const width of WIDTHS) {
      test(`puts the heading in the same row at ${width}px, ${label} (US2-1, US2-2, FR-002)`, async ({ context, page }) => {
        const owner = await seedOwner(context);
        await page.setViewportSize({ width, height: 740 });
        await page.goto(`${base(owner, date)}/friends`);
        await expectSameRow(page, name, `friends ${label} ${width}px`);
      });
    }

    test(`wraps the heading inside the area on the right of the icon at 360px, ${label} (US2-3, FR-003)`, async ({ context, page }) => {
      const owner = await seedOwner(context);
      await page.setViewportSize({ width: 360, height: 740 });
      await page.goto(`${base(owner, date)}/friends`);
      const h1 = page.getByRole('heading', { level: 1 });
      await expect(h1).toBeVisible();
      const icon = await iconRect(backLink(page, name));
      const lines = await headingLines(h1);
      expect(lines.length).toBeGreaterThanOrEqual(2);
      for (const line of lines) expect(line.left).toBeGreaterThanOrEqual(icon.right);
      // 省略せず、はみ出さない
      expect(await h1.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
    });
  }

  for (const width of WIDTHS) {
    test(`has the same position and size of the icon and the same left edge of the heading on the four pages at ${width}px (US2-4, SC-002)`, async ({ context, page }) => {
      const owner = await seedOwner(context);
      await page.setViewportSize({ width, height: 740 });
      const found: number[][] = [];
      for (const item of allPages(owner)) {
        await page.goto(item.path);
        const box = await backLink(page, item.name).boundingBox();
        const heading = await page.getByRole('heading', { level: 1 }).boundingBox();
        found.push([box?.x ?? -1, box?.width ?? -1, box?.height ?? -1, heading?.x ?? -2]);
      }
      for (const row of found) expect(row).toEqual(found[0]);
    });
  }
});

// 055 レビューの指摘: 見出しの下の余白は変えない。h1 がグリッドの子になっても、次の要素との間は
// 変更前と同じ max(h1 の下の余白 0.67em, 次の要素の上の余白)(余白の相殺)のままにする
test.describe('the space under the heading does not change (055 review)', () => {
  for (const width of WIDTHS) {
    test(`keeps the distance from the bottom of the heading row to the next element at ${width}px on the four pages`, async ({ context, page }) => {
      const owner = await seedOwner(context);
      await page.setViewportSize({ width, height: 740 });
      for (const item of allPages(owner)) {
        await page.goto(item.path);
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
        const result = await page.evaluate(() => {
          const row = document.querySelector('.back-link-heading') as HTMLElement;
          const h1 = row.querySelector('h1') as HTMLElement;
          const next = row.nextElementSibling as HTMLElement;
          const h1Margin = 0.67 * parseFloat(getComputedStyle(h1).fontSize);
          const nextMargin = parseFloat(getComputedStyle(next).marginTop);
          // 行の下端は、アイコンの行と見出しの下端(余白を含まない)の大きいほう
          const bottom = Math.max(h1.getBoundingClientRect().bottom, (row.querySelector('.back-link-row') as HTMLElement).getBoundingClientRect().bottom);
          return { gap: next.getBoundingClientRect().top - bottom, expected: Math.max(h1Margin, nextMargin) };
        });
        expect(Math.abs(result.gap - result.expected), `${item.label} gap ${result.gap} expected ${result.expected}`).toBeLessThanOrEqual(1);
      }
    });
  }
});

test.describe('US3: the usability does not change (055)', () => {
  test('does not scroll sideways and does not overlap at 360px with the text at 200% (US3-1, FR-007, SC-003)', async ({ context, page }) => {
    const owner = await seedOwner(context);
    await page.setViewportSize({ width: 360, height: 740 });
    for (const item of allPages(owner)) {
      await page.goto(item.path);
      await expect(backLink(page, item.name)).toBeVisible();
      await page.waitForLoadState('networkidle');
      await page.evaluate(() => {
        document.documentElement.style.fontSize = '200%';
      });
      const h1 = page.getByRole('heading', { level: 1 });
      expect(await page.locator('.back-link-heading').evaluate((el) => el.scrollWidth - el.clientWidth), `${item.label} scroll`).toBeLessThanOrEqual(0);
      const icon = await iconRect(backLink(page, item.name));
      const box = await h1.boundingBox();
      expect((box?.x ?? 0) + (box?.width ?? 0), `${item.label} heading right`).toBeLessThanOrEqual(360);
      expect(icon.right, `${item.label} no overlap`).toBeLessThanOrEqual(box?.x ?? 0);
      expect(icon.right - icon.left).toBeGreaterThanOrEqual(44);
      expect(icon.bottom - icon.top).toBeGreaterThanOrEqual(44);
    }
  });

  test('keeps the reading order: the back link, then the only h1 (US3-2, FR-006)', async ({ context, page }) => {
    const owner = await seedOwner(context);
    for (const item of allPages(owner)) {
      await page.goto(item.path);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      const result = await page.evaluate((name) => {
        const link = [...document.querySelectorAll('a.back-link')].find((a) => a.textContent === name);
        const h1s = document.querySelectorAll('h1');
        return { ordered: link !== undefined && link.compareDocumentPosition(h1s[0] as Element) === Node.DOCUMENT_POSITION_FOLLOWING, count: h1s.length };
      }, item.name);
      expect(result, item.label).toEqual({ ordered: true, count: 1 });
    }
  });

  test('keeps the focus outline and the click target of the back icon (US3-3)', async ({ context, page }) => {
    const owner = await seedOwner(context);
    for (const item of allPages(owner)) {
      await page.goto(item.path);
      await tabTo(page, item.name, 'link');
      const link = backLink(page, item.name);
      expect(await link.evaluate((el) => getComputedStyle(el).outlineStyle), item.label).not.toBe('none');
      const hit = await link.evaluate((el) => {
        const r = el.getBoundingClientRect();
        const found = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        return found !== null && el.contains(found);
      });
      expect(hit, `${item.label} hit`).toBe(true);
    }
  });

  test('shows the name balloon of the back icon in the screen, not hidden under the heading, and hides it with Escape (US3-4, FR-007)', async ({ context, page }) => {
    const owner = await seedOwner(context);
    await page.setViewportSize({ width: 360, height: 740 });
    for (const item of allPages(owner)) {
      await page.goto(item.path);
      await tabTo(page, item.name, 'link');
      const name = backLink(page, item.name).locator('.icon-link__name');
      await expect.poll(async () => ((await name.boundingBox())?.width ?? 0) > 1, item.label).toBe(true);
      const box = await name.boundingBox();
      expect(box?.x ?? -1).toBeGreaterThanOrEqual(0);
      expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(360);
      const hit = await name.evaluate((el) => {
        const r = el.getBoundingClientRect();
        const found = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        return found !== null && el.contains(found);
      });
      expect(hit, `${item.label} balloon on top`).toBe(true);
      await page.keyboard.press('Escape');
      await expect.poll(async () => ((await name.boundingBox())?.width ?? 0) > 1, item.label).toBe(false);
    }
  });

  for (const media of [{ colorScheme: 'dark' as const }, { forcedColors: 'active' as const }]) {
    test(`keeps the colors of the icon and the heading with ${Object.keys(media)[0]} (US3-5)`, async ({ context, page }) => {
      const owner = await seedOwner(context);
      await page.emulateMedia(media);
      for (const item of allPages(owner)) {
        await page.goto(item.path);
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
        const [icon, heading, background] = await page.evaluate((name) => {
          const link = [...document.querySelectorAll('a.back-link')].find((a) => a.textContent === name) as Element;
          return [getComputedStyle(link).color, getComputedStyle(document.querySelector('h1') as Element).color, getComputedStyle(document.body).backgroundColor];
        }, item.name);
        expect(icon, `${item.label} icon`).not.toBe(background);
        expect(heading, `${item.label} heading`).not.toBe(background);
      }
    });
  }
});
