// 037: タグの付箋風の見た目と「+」ボタン
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { uniqueHandle } from './helpers/auth.ts';
import { seedStyledDiary, seedUser, signInAs, type SeededUser } from './helpers/seed-session.ts';

/** 今日から daysAgo 日前の日付(未来にならない) */
function pastDate(daysAgo: number): string {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  return `${String(d.getFullYear())}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// research.md §3 の表(明るい配色・暗い配色)
const LIGHT = ['#fff1a6', '#ffd5df', '#cfe6fb', '#d6efc7', '#ffdcbc', '#e5dbfa'];
const DARK = ['#5a4f1c', '#5c2c3a', '#21405b', '#2c4d2d', '#5e3a1c', '#41345c'];
const rgb = (hex: string) => `rgb(${[1, 3, 5].map((i) => String(parseInt(hex.slice(i, i + 2), 16))).join(', ')})`;

let handle: string;
let owner: SeededUser;
test.beforeEach(async ({ context }) => {
  handle = uniqueHandle('note');
  owner = await seedUser(handle, 'private');
  await signInAs(context, owner);
});

/** 付箋の文字の比を確かめる。付箋の外(既存の画面の部品)の比は 037 の対象外なので、付箋の一覧だけを調べる */
async function expectNoColorContrastViolations(page: Page) {
  const results = await new AxeBuilder({ page }).include('.tag-chips, .diary-tags').withRules(['color-contrast']).analyze();
  expect(results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.html).join(' | ')}`)).toEqual([]);
}

/** 付箋の見た目(US1-1、FR-002): 組の色・角張った形・影・親の li の傾き */
async function stickyLook(note: ReturnType<Page['locator']>) {
  return note.evaluate((el) => {
    const style = getComputedStyle(el);
    // 傾きを付ける要素は、付箋そのもの(チップ)か、その親の li(閲覧画面)
    const holder = el.tagName === 'LI' ? el : (el.parentElement ?? el);
    const rotate = getComputedStyle(holder).rotate;
    return { background: style.backgroundColor, radius: style.borderRadius, shadow: style.boxShadow, rotate };
  });
}

function expectTilted(rotate: string) {
  expect(rotate).not.toBe('none');
  expect(rotate).not.toBe('0deg');
  const deg = Math.abs(parseFloat(rotate));
  expect(deg).toBeGreaterThan(0);
  expect(deg).toBeLessThanOrEqual(2);
}

test.describe('US1: tags look like sticky notes (037)', () => {
  test('the diary view shows sticky notes with a palette color, square corners, a shadow and a slight tilt (US1-1, SC-001)', async ({ page }) => {
    const date = pastDate(1);
    await seedStyledDiary(owner, date, { style: 'line', body: 'ふせんの にっき' }, ['旅行', 'ごはん', '仕事']);
    await page.goto(`/users/${handle}/diaries/${date}`);
    const notes = page.getByRole('button', { name: /のタグで検索$/ });
    await expect(notes).toHaveCount(3);
    for (let i = 0; i < 3; i += 1) {
      const look = await stickyLook(notes.nth(i));
      expect(LIGHT.map(rgb)).toContain(look.background);
      expect(look.radius).toBe('0px');
      expect(look.shadow).not.toBe('none');
      expectTilted(look.rotate);
    }
  });

  test('the editor chips and the search chips have the same look, and the remove button is at least 32px (US1-2, US1-3, FR-008)', async ({ page }) => {
    await page.goto(`/diaries/new?date=${pastDate(1)}`);
    await page.getByRole('tab', { name: '1行日記' }).click();
    const field = page.getByRole('combobox', { name: 'タグ' });
    await field.fill('旅行 ごはん ');
    const chips = page.locator('li.tag-chip');
    await expect(chips).toHaveCount(2);
    for (let i = 0; i < 2; i += 1) {
      const look = await stickyLook(chips.nth(i));
      expect(LIGHT.map(rgb)).toContain(look.background);
      expect(look.radius).toBe('0px');
      expect(look.shadow).not.toBe('none');
      expectTilted(look.rotate);
    }
    const box = await page.getByRole('button', { name: 'タグ「旅行」を外す' }).boundingBox();
    expect(box?.width).toBeGreaterThanOrEqual(32);
    expect(box?.height).toBeGreaterThanOrEqual(32);

    await page.goto('/search');
    await page.getByRole('combobox', { name: /タグ/ }).fill('旅行 ');
    const searchChip = page.locator('li.tag-chip');
    await expect(searchChip).toHaveCount(1);
    const look = await stickyLook(searchChip.first());
    expect(LIGHT.map(rgb)).toContain(look.background);
    expect(look.radius).toBe('0px');
    expect(look.shadow).not.toBe('none');
    expectTilted(look.rotate);
  });

  test('the same tag has the same color on different diaries (US1-4)', async ({ page }) => {
    await seedStyledDiary(owner, pastDate(1), { style: 'line', body: 'いちにちめ' }, ['旅行', 'ごはん']);
    await seedStyledDiary(owner, pastDate(2), { style: 'line', body: 'ふつかめ' }, ['散歩', '旅行']);
    const colorOf = async (date: string) => {
      await page.goto(`/users/${handle}/diaries/${date}`);
      const note = page.getByRole('button', { name: '旅行 のタグで検索' });
      await expect(note).toBeVisible();
      return (await stickyLook(note)).background;
    };
    expect(await colorOf(pastDate(1))).toBe(await colorOf(pastDate(2)));
  });

  test('in dark mode the notes use the dark palette and keep the text contrast (US1-5, SC-003)', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'dark' });
    const date = pastDate(1);
    await seedStyledDiary(owner, date, { style: 'line', body: 'くらい がめん' }, ['旅行', 'ごはん', '仕事']);
    await page.goto(`/users/${handle}/diaries/${date}`);
    const notes = page.getByRole('button', { name: /のタグで検索$/ });
    await expect(notes).toHaveCount(3);
    for (let i = 0; i < 3; i += 1) expect(DARK.map(rgb)).toContain((await stickyLook(notes.nth(i))).background);
    await expectNoColorContrastViolations(page);

    await page.goto(`/diaries/new?date=${pastDate(2)}`);
    await page.getByRole('tab', { name: '1行日記' }).click();
    await page.getByRole('combobox', { name: 'タグ' }).fill('旅行 ごはん ');
    const chips = page.locator('li.tag-chip');
    await expect(chips).toHaveCount(2);
    for (let i = 0; i < 2; i += 1) expect(DARK.map(rgb)).toContain((await stickyLook(chips.nth(i))).background);
    await expectNoColorContrastViolations(page);
  });

  test('at 360px, long and emoji tags do not overflow or overlap (US1-6, FR-003, FR-007, SC-006)', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    const long = 'あ'.repeat(20);
    const tags = [long, '😀😀😀😀😀', '旅行', 'ごはん', '仕事', '散歩', '読書', '誕生日', 'travel', '家族'];
    const date = pastDate(1);
    await seedStyledDiary(owner, date, { style: 'line', body: 'せまい がめん' }, tags);

    const expectLaidOut = async (selector: string) => {
      const noScroll = await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);
      expect(noScroll).toBe(true);
      const rects = await page.locator(selector).evaluateAll((els) =>
        els.map((el) => {
          const text = [...el.querySelectorAll('span')].find((s) => s.textContent !== '×' && s.textContent !== '#') ?? el;
          const r = text.getBoundingClientRect();
          return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: window.innerWidth };
        }),
      );
      expect(rects).toHaveLength(tags.length);
      for (const r of rects) {
        expect(r.left).toBeGreaterThanOrEqual(0);
        expect(r.right).toBeLessThanOrEqual(r.width);
      }
      for (let i = 0; i < rects.length; i += 1) {
        for (let j = i + 1; j < rects.length; j += 1) {
          const a = rects[i];
          const b = rects[j];
          if (a === undefined || b === undefined) continue;
          const overlap = a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
          expect(overlap, `付箋 ${String(i)} と ${String(j)} の文字が重なる`).toBe(false);
        }
      }
    };

    await page.goto(`/users/${handle}/diaries/${date}`);
    await expect(page.getByRole('button', { name: /のタグで検索$/ })).toHaveCount(tags.length);
    await expectLaidOut('.diary-tags button');

    await page.goto(`/diaries/new?date=${pastDate(2)}`);
    await page.getByRole('tab', { name: '1行日記' }).click();
    await page.getByRole('combobox', { name: 'タグ' }).fill(`${tags.join(' ')} `);
    await expect(page.locator('li.tag-chip')).toHaveCount(tags.length);
    await expectLaidOut('li.tag-chip');
  });

  test('hovering a note in the view changes its shadow and underlines it (FR-008)', async ({ page }) => {
    const date = pastDate(1);
    await seedStyledDiary(owner, date, { style: 'line', body: 'ほばー' }, ['旅行']);
    await page.goto(`/users/${handle}/diaries/${date}`);
    const note = page.getByRole('button', { name: '旅行 のタグで検索' });
    await expect(note).toBeVisible();
    const read = () => note.evaluate((el) => ({ shadow: getComputedStyle(el).boxShadow, line: getComputedStyle(el).textDecorationLine }));
    const before = await read();
    expect(before.line).toBe('none');
    await note.hover();
    const after = await read();
    expect(after.shadow).not.toBe(before.shadow);
    expect(after.line).toBe('underline');
  });
});
