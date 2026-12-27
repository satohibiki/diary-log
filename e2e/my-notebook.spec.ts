// 025: 下部ツールバーの「自分の日記」から、自分のノートをめくって読む
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from './helpers/test.ts';
import type { BrowserContext, Page } from '@playwright/test';
import { uniqueHandle } from './helpers/auth.ts';
import { tabTo } from './helpers/keyboard.ts';
import { seedFollow, seedStyledDiary, seedTextDiaries, seedUser, signInAs, type SeededUser } from './helpers/seed-session.ts';

// 対象は Chromium と WebKit(023 の notebook.spec.ts と同じ)
test.skip(({ browserName }) => browserName === 'firefox', 'Chromium と WebKit で確かめる');

const ORIGIN = 'https://localhost:5173';
const jan = (n: number) => `2026-01-${String(n).padStart(2, '0')}`;
const bodyOf = (date: string) => `ぺーじ ${date}`;
const MINE = '自分の日記';
const toolbar = (page: Page) => page.getByRole('navigation', { name: 'ツールバー' });
const mine = (page: Page) => toolbar(page).getByRole('link', { name: MINE, exact: true });
const region = (page: Page, who: SeededUser) => page.getByRole('region', { name: `${who.handle}さんのノート` });
const prev = (page: Page) => page.getByRole('button', { name: '前のページ' });
const next = (page: Page) => page.getByRole('button', { name: '次のページ' });
// 024: 「前」にめくる間は入ってくる日記の写しがめくる紙にもあるため、動かない層(.notebook__page)で確かめる
const shows = (page: Page, date: string) => expect(page.locator('.notebook__page').getByText(bodyOf(date), { exact: true })).toBeVisible();
const EMPTY = 'まだ絵日記がありません。';
// 029 FR-019 による仕様変更(025 US1-2 の置き換え): 自分のノートは、今日の日記がなければ今日のページで開く。
// seed の日記は今日(テストを実行する日)の日記ではないため、どの手順でも最初は今日のページになる
const todayHeading = (page: Page) => page.getByRole('heading', { name: '今日の日記を書く' });
/** 今日のページで開いたことを確かめ、「前のページ」で最後の日記のページへめくる */
async function leaveToday(page: Page) {
  await expect(todayHeading(page)).toBeVisible();
  await prev(page).click();
}

/** 日記を1月1日〜1月3日に書いた利用者(非公開)を作り、ログインする */
async function writer(context: BrowserContext, prefix = 'my', dates = [jan(1), jan(2), jan(3)]): Promise<SeededUser> {
  const user = await seedUser(uniqueHandle(prefix), 'private');
  await seedTextDiaries(user, dates, bodyOf);
  await signInAs(context, user);
  return user;
}

/** ノートの見た目(024)。縁の丸みとリングの背景画像がある */
async function expectNotebookLook(page: Page) {
  const article = page.locator('.notebook__page article.diary-page').first();
  await expect(article).toBeVisible();
  await expect(article).toHaveCSS('border-top-left-radius', '8px');
  const ring = await article.evaluate((el) => getComputedStyle(el, '::before').backgroundImage);
  expect(ring).toMatch(/\.svg"\)$/);
}

test.describe('US1: open my notebook from the toolbar', () => {
  test('has four items in order, opens the latest page, and marks the current screen (US1-1〜US1-4、SC-001)', async ({ page, context }) => {
    const a = await writer(context);
    const b = await seedUser(uniqueHandle('mb'), 'public');
    await page.goto('/calendar');
    await expect(page.getByRole('button', { name: '前の月' })).toBeVisible();
    await expect(toolbar(page).getByRole('link')).toHaveText([/^自分の日記/, /^みんなの日記/, /^フォロー/, /^新しい反応/]);

    await mine(page).click();
    await expect(page).toHaveURL(`/users/${a.handle}`);
    await expect(region(page, a)).toBeVisible();
    // 029 FR-019 による仕様変更(025 US1-2 の置き換え): 今日のページで開く。ノートの見た目(024)は 1月3日のページで確かめる
    await leaveToday(page);
    await shows(page, jan(3));
    await expect(page.getByText(bodyOf(jan(2)), { exact: true })).toHaveCount(0);
    await expectNotebookLook(page);
    await expect(mine(page)).toHaveAttribute('aria-current', 'page');
    // 色以外の手がかり: 上端の線と太字
    const marks = await mine(page).evaluate((el) => {
      const style = getComputedStyle(el);
      return { top: parseFloat(style.borderTopWidth), weight: Number(style.fontWeight) };
    });
    expect(marks.top).toBeGreaterThan(0);
    expect(marks.weight).toBeGreaterThanOrEqual(600);

    // 直接 URL を開いても同じ。他人のページでは現在の画面にならない
    await page.goto(`/users/${a.handle}`);
    await leaveToday(page);
    await shows(page, jan(3));
    await expect(mine(page)).toHaveAttribute('aria-current', 'page');
    await page.goto(`/users/${b.handle}`);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(mine(page)).not.toHaveAttribute('aria-current', 'page');
  });

  test('is not shown on the screens opened without signing in (US1-5)', async ({ page, context }) => {
    await writer(context);
    await page.goto('/profile');
    await expect(toolbar(page)).toBeVisible();
    await page.getByRole('button', { name: 'ログアウト' }).click();
    await expect(page).toHaveURL(/\/login$/);
    for (const path of ['/login', '/signup', '/recover', '/privacy']) {
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await expect(toolbar(page)).toHaveCount(0);
    }
  });

  test('can be chosen and opened with the keyboard only (SC-003)', async ({ page, context }) => {
    const a = await writer(context);
    await page.goto('/calendar');
    await expect(page.getByRole('button', { name: '前の月' })).toBeVisible();
    await tabTo(page, MINE, 'link');
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(`/users/${a.handle}`);
    // 029 FR-019 による仕様変更: 今日のページで開く。キーボードだけで開けることの確認は残す
    await leaveToday(page);
    await shows(page, jan(3));
  });

  test('opens the notebook of the user who signed in again, never the previous one (Edge Cases)', async ({ page, context }) => {
    const a = await writer(context, 'ma');
    const c = await seedUser(uniqueHandle('mc'), 'private');
    await seedTextDiaries(c, [jan(7)], bodyOf);
    await page.goto('/profile');
    await page.getByRole('button', { name: 'ログアウト' }).click();
    await expect(page).toHaveURL(/\/login$/);
    await signInAs(context, c);
    await page.goto('/calendar');
    await expect(page.getByRole('button', { name: '前の月' })).toBeVisible();
    await mine(page).click();
    await expect(page).toHaveURL(`/users/${c.handle}`);
    // 029 FR-019 による仕様変更: 今日のページで開く。「前のページ」で C の 1月7日
    await leaveToday(page);
    await shows(page, jan(7));
    expect(page.url()).toContain(c.handle);
    expect(page.url()).not.toContain(a.handle);
    await expect(page.getByText(bodyOf(jan(3)), { exact: true })).toHaveCount(0);
  });

  test('goes to the login screen without showing diaries when the session is gone (Edge Cases)', async ({ page, context }) => {
    await writer(context);
    // 件数 0 のときは画面に何も出ないため、ツールバーの件数の確認の応答は、画面を開く前に登録して待つ
    const unread = page.waitForResponse((res) => res.url().includes('/me/reactions/unread-count'));
    await page.goto('/calendar');
    await expect(page.getByRole('button', { name: '前の月' })).toBeVisible();
    // 月の日記の読み込みが終わった(カレンダーの表と凡例が出た)ことと、件数の確認が終わったことを待ってから、Cookie を消す。
    // 読み込みが残っていると、401 による移動が押す操作とぶつかり、押すリンクが見つからなくなる(026)
    await expect(page.getByText('自分の日記がある日')).toBeVisible();
    await unread;
    await context.clearCookies();
    await mine(page).click();
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByText('ぺーじ', { exact: false })).toHaveCount(0);
  });
});

test.describe('US2: flip my notebook', () => {
  test('flips with the buttons, arrow keys and swipes, with the ends disabled and no turn when motion is reduced (US2-1〜US2-4、US2-6)', async ({ browser }) => {
    const context = await browser.newContext({ ignoreHTTPSErrors: true, hasTouch: true });
    try {
      const a = await writer(context);
      const page = await context.newPage();
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.goto('/calendar');
      await mine(page).click();
      // 029 FR-019・FR-014 による仕様変更: 今日のページで開き、「次のページ」は裏表紙へ使える。「前のページ」で 1月3日になってから、今の手順を続ける
      await expect(todayHeading(page)).toBeVisible();
      await expect(next(page)).toBeEnabled();
      await prev(page).click();
      await shows(page, jan(3));
      // 027 FR-011〜FR-014・FR-024 による仕様変更(025 US2-2・US2-3 の置き換え): 自分のノートでも表紙・裏表紙
      await expect(next(page)).toBeEnabled();
      await prev(page).click();
      await shows(page, jan(2));
      await expect(page.locator('.notebook__turn')).toHaveCount(0);
      await page.keyboard.press('ArrowLeft');
      await shows(page, jan(1));
      await page.keyboard.press('ArrowLeft');
      await expect(page.locator('.notebook__page .cover-board--front')).toBeVisible();
      await expect(prev(page)).toBeDisabled();
      await page.keyboard.press('ArrowRight');
      await shows(page, jan(1));
      await page.locator('.notebook__stage').evaluate((stage) => {
        const init = { pointerId: 7, pointerType: 'touch', bubbles: true, cancelable: true, isPrimary: true };
        stage.dispatchEvent(new PointerEvent('pointerdown', { ...init, clientX: 200, clientY: 200 }));
        stage.dispatchEvent(new PointerEvent('pointerup', { ...init, clientX: 100, clientY: 200 }));
      });
      await shows(page, jan(2));
      await page.locator('.notebook__stage').evaluate((stage) => {
        const init = { pointerId: 8, pointerType: 'touch', bubbles: true, cancelable: true, isPrimary: true };
        stage.dispatchEvent(new PointerEvent('pointerdown', { ...init, clientX: 100, clientY: 200 }));
        stage.dispatchEvent(new PointerEvent('pointerup', { ...init, clientX: 200, clientY: 210 }));
      });
      await shows(page, jan(1));
      expect(page.url()).toContain(a.handle);
    } finally {
      await context.close();
    }
  });

  test('shows the turning leaf by default (US2-1)', async ({ page, context }) => {
    const a = await writer(context);
    await page.goto(`/users/${a.handle}`);
    // 029 FR-019 による仕様変更: 今日のページで開く。「前のページ」でめくりの枠が出て 1月3日
    await expect(todayHeading(page)).toBeVisible();
    await prev(page).click();
    await expect(page.locator('.notebook__turn')).toHaveAttribute('aria-hidden', 'true');
    await shows(page, jan(3));
  });

  test('keeps the page on reload and when going back (US2-5)', async ({ page, context }) => {
    const a = await writer(context);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/calendar');
    await mine(page).click();
    // 029 FR-019 による仕様変更: 今日のページで開く。「前のページ」1回で 1月3日、もう1回で 1月2日
    await leaveToday(page);
    await shows(page, jan(3));
    await expect(page).toHaveURL(`/users/${a.handle}?date=${jan(3)}`);
    await prev(page).click();
    await shows(page, jan(2));
    await expect(page).toHaveURL(`/users/${a.handle}?date=${jan(2)}`);
    await page.reload();
    await shows(page, jan(2));
    await toolbar(page).getByRole('link', { name: /^フォロー/ }).click();
    await expect(page).toHaveURL('/connections');
    await page.goBack();
    await expect(page).toHaveURL(`/users/${a.handle}?date=${jan(2)}`);
    await shows(page, jan(2));
  });

  test('reads every page even when the owner is private (US2-6)', async ({ page, context }) => {
    const a = await writer(context);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(`/users/${a.handle}`);
    // 029 FR-019 による仕様変更: 今日のページで開く。「前のページ」1回のあと 3→2→1
    await leaveToday(page);
    for (const day of [3, 2, 1]) {
      await shows(page, jan(day));
      if (day > 1) await prev(page).click();
    }
  });

  // 027 FR-011〜FR-014・FR-024 による仕様変更(025 Edge Cases の置き換え): 1件のノートは 表紙 ⇄ 1件 ⇄ 裏表紙
  test('goes front cover, the diary, back cover for a notebook of one diary (Edge Cases)', async ({ page, context }) => {
    const a = await writer(context, 'mo', [jan(5)]);
    await page.goto(`/users/${a.handle}`);
    // 029 FR-014・FR-019 による仕様変更: 1件のノートは 表紙 ⇄ 1月5日 ⇄ 今日のページ ⇄ 裏表紙。開くと今日のページ
    await expect(todayHeading(page)).toBeVisible();
    await expect(prev(page)).toBeEnabled();
    await expect(next(page)).toBeEnabled();
    await prev(page).click();
    await shows(page, jan(5));
    await prev(page).click();
    await expect(page.locator('.notebook__page .cover-board--front')).toBeVisible();
    await expect(prev(page)).toBeDisabled();
    await next(page).click();
    await shows(page, jan(5));
    await next(page).click();
    await expect(todayHeading(page)).toBeVisible();
    await next(page).click();
    await expect(page.locator('.notebook__page .cover-board--back')).toBeVisible();
    await expect(next(page)).toBeDisabled();
  });

  test('opens nothing for a date without a diary or a malformed date (Edge Cases)', async ({ page, context }) => {
    const a = await writer(context);
    for (const date of ['2026-01-09', '2026-13-40']) {
      await page.goto(`/users/${a.handle}?date=${date}`);
      await expect(page.getByText('このページは開けません。日記がないか、閲覧できません。')).toBeVisible();
      await expect(page.getByText('ぺーじ', { exact: false })).toHaveCount(0);
    }
  });
});

test.describe('US3: only my own diaries', () => {
  test('shows only my pages and no other diary in the responses (US3-1〜US3-3、SC-005、FR-013)', async ({ browser }) => {
    const context = await browser.newContext({ ignoreHTTPSErrors: true });
    try {
      const a = await seedUser(uniqueHandle('xa'), 'private');
      const b = await seedUser(uniqueHandle('xb'), 'public');
      await seedFollow(a, b);
      await seedTextDiaries(a, [jan(1), jan(2), jan(3)], bodyOf);
      await seedStyledDiary(a, jan(4), { style: 'text', body: '<script>window.__xss = 1</script>', weather: 'sunny' }, ['<b>たぐ</b>']);
      await seedTextDiaries(b, [jan(2), jan(5)], (date) => `びーの ${date}`);
      await signInAs(context, a);
      const page = await context.newPage();
      await page.emulateMedia({ reducedMotion: 'reduce' });
      const responses: string[] = [];
      page.on('response', (res) => {
        if (/\/api\/v1\/users\/[^/]+\/notebook/.test(res.url())) void res.text().then((text) => responses.push(text));
      });
      await page.goto('/calendar');
      await mine(page).click();
      await expect(page).toHaveURL(`/users/${a.handle}`);
      // 029 FR-019 による仕様変更: 今日のページで開く。「前のページ」で 1月4日(スクリプトの文字列の表示と非実行の確認)
      await expect(todayHeading(page)).toBeVisible();
      await prev(page).click();
      await expect(page.locator('.notebook__page').getByText('<script>window.__xss = 1</script>')).toBeVisible();
      expect(await page.evaluate(() => (window as unknown as { __xss?: number }).__xss)).toBeUndefined();
      await prev(page).click();
      for (const day of [3, 2, 1]) {
        await shows(page, jan(day));
        if (day > 1) await prev(page).click();
      }
      // 027 FR-011・FR-013・FR-024 による仕様変更(025 US3 の置き換え): 1月1日から「前のページ」で表紙が出て、表紙で前へは使えない。他人の日記が含まれないことの確認は残す
      await expect(prev(page)).toBeEnabled();
      await prev(page).click();
      await expect(page.locator('.notebook__page .cover-board--front')).toBeVisible();
      await expect(prev(page)).toBeDisabled();
      await expect(page.getByText('びーの', { exact: false })).toHaveCount(0);
      await expect.poll(() => responses.length).toBeGreaterThan(0);
      for (const text of responses) {
        expect(text).not.toContain('びーの');
        expect(text).not.toContain(jan(5));
      }
      // B のページは自分の日記ではない
      await expect(mine(page)).toHaveAttribute('href', `/users/${a.handle}`);
      await page.goto(`/users/${b.handle}`);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await expect(mine(page)).not.toHaveAttribute('aria-current', 'page');
    } finally {
      await context.close();
    }
  });
});

test.describe('US4: nothing written yet', () => {
  // 029 FR-006a による仕様変更(025 FR-010 の置き換え): 0件の自分のノートは今日のページで開き、4つのボタンがある。「まだ絵日記がありません」「絵日記を書く」はない。
  // キーボードだけで今日のページの文章欄へ移って入力できる
  test('opens on the today page with the four buttons and lets me type with the keyboard (US4-1、US4-2、SC-003、029 FR-006a)', async ({ page, context }) => {
    const c = await seedUser(uniqueHandle('mz'), 'private');
    await signInAs(context, c);
    await page.goto('/calendar');
    await expect(page.getByRole('button', { name: '前の月' })).toBeVisible();
    await mine(page).click();
    await expect(page).toHaveURL(`/users/${c.handle}`);
    await expect(todayHeading(page)).toBeVisible();
    await expect(page.getByText(EMPTY)).toHaveCount(0);
    await expect(page.getByRole('link', { name: '絵日記を書く' })).toHaveCount(0);
    await expect(page.locator('.notebook__controls .notebook__arrow')).toHaveCount(4);
    await tabTo(page, '文章', 'textbox');
    await page.keyboard.type('きーぼーど');
    await expect(page.getByLabel('文章')).toHaveValue('きーぼーど');
  });

  // 029 FR-006a・SC-008 による仕様変更: 失敗の表示・空の文がないことは残し、今日のページ・表紙がないことの確認を足す(強める)
  test('shows a failure, not the empty sentence, the today page or the cover, when the notebook cannot be read (FR-010、029 SC-008)', async ({ page, context }) => {
    const c = await seedUser(uniqueHandle('mf'), 'private');
    await signInAs(context, c);
    // 025: notebook の要求だけを失敗させる。ユーザーの要求まで失敗させると、0件・失敗の分岐を確かめられない
    await page.route('**/users/*/notebook*', (route) => route.abort());
    await page.goto('/calendar');
    await expect(page.getByRole('button', { name: '前の月' })).toBeVisible();
    await mine(page).click();
    await expect(page.getByRole('alert')).toBeVisible();
    await expect(page.getByText(EMPTY)).toHaveCount(0);
    await expect(page.getByRole('link', { name: '絵日記を書く' })).toHaveCount(0);
    await expect(todayHeading(page)).toHaveCount(0);
    await expect(page.locator('.cover-board')).toHaveCount(0);
  });
});

test.describe('US5: from my page to the view screen', () => {
  test('opens the view screen with edit and delete, shows counts without a like button, and drops a deleted page (US5-1〜US5-3、FR-009)', async ({ browser }) => {
    const context = await browser.newContext({ ignoreHTTPSErrors: true });
    const bContext = await browser.newContext({ ignoreHTTPSErrors: true });
    try {
      const a = await seedUser(uniqueHandle('ua'), 'public');
      const b = await seedUser(uniqueHandle('ub'));
      await seedFollow(b, a);
      await seedTextDiaries(a, [jan(1), jan(2), jan(3)], bodyOf);
      await signInAs(context, a);
      await signInAs(bContext, b);
      const like = await bContext.request.put(`/api/v1/users/${a.handle}/diaries/${jan(2)}/like`, { data: { liked: true }, headers: { origin: ORIGIN } });
      expect(like.status()).toBe(200);
      const comment = await bContext.request.post(`/api/v1/users/${a.handle}/diaries/${jan(2)}/comments`, { data: { body: 'こめんと' }, headers: { origin: ORIGIN } });
      expect(comment.status()).toBe(201);

      const page = await context.newPage();
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.goto('/calendar');
      await mine(page).click();
      // 029 FR-019 による仕様変更: 今日のページで開く。1月2日へは「前のページ」2回
      await leaveToday(page);
      await prev(page).click();
      await shows(page, jan(2));
      // いいねは付けられず、件数が表示される
      await expect(page.getByRole('button', { name: /^いいね/ })).toHaveCount(0);
      await expect(page.locator('.card-reactions')).toContainText('1');
      await expect(page.getByRole('link', { name: /^コメントを見る 1件/ })).toBeVisible();

      await page.getByRole('link', { name: /^コメントを見る/ }).click();
      // 042 FR-009 による仕様変更: コメントのリンクの移動先はコメントのページ(本人の日記の7つのアイコンがそろっている)
      await expect(page).toHaveURL(`/users/${a.handle}/diaries/${jan(2)}/comments`);
      await expect(page.getByRole('link', { name: '編集する' })).toBeVisible();
      await expect(page.getByRole('button', { name: '削除する' })).toBeVisible();
      await expect(mine(page)).not.toHaveAttribute('aria-current', 'page');

      page.on('dialog', (dialog) => void dialog.accept());
      await page.getByRole('button', { name: '削除する' }).click();
      await expect(page.getByRole('button', { name: '削除する' })).toHaveCount(0);
      await mine(page).click();
      // 削除のあと「自分の日記」→ 今日のページ →「前のページ」で 1月3日 → 1月1日
      await leaveToday(page);
      await shows(page, jan(3));
      await prev(page).click();
      await shows(page, jan(1));
    } finally {
      await bContext.close();
      await context.close();
    }
  });
});

test.describe('Polish', () => {
  test('has no serious accessibility violations on a page and on the empty notebook, with no sideways scroll at 360px (FR-004、SC-004)', async ({ page, context }) => {
    const a = await writer(context);
    await page.setViewportSize({ width: 360, height: 740 });
    const noSideScroll = () => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);
    const serious = async () => {
      const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
      return results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => `${v.id}: ${v.help}`);
    };
    await page.goto(`/users/${a.handle}`);
    // 029 FR-019 による仕様変更: 自分のノートは今日のページで開く。今日のページでも axe と横スクロールを確かめる
    await expect(todayHeading(page)).toBeVisible();
    expect(await noSideScroll()).toBe(true);
    expect(await serious()).toEqual([]);
    await prev(page).click();
    await shows(page, jan(3));
    expect(await noSideScroll()).toBe(true);
    expect(await serious()).toEqual([]);

    const c = await seedUser(uniqueHandle('me'), 'private');
    await signInAs(context, c);
    await page.goto(`/users/${c.handle}`);
    // 029 FR-006a による仕様変更: 空の文の確認を今日のページの確認に置き換える
    await expect(todayHeading(page)).toBeVisible();
    expect(await noSideScroll()).toBe(true);
    expect(await serious()).toEqual([]);
  });

  test('leaves no diary content or date in the device storage and sends no request to another origin (FR-011〜FR-013)', async ({ page, context }) => {
    const a = await writer(context);
    const outside: string[] = [];
    page.on('request', (request) => {
      const url = new URL(request.url());
      if (url.origin !== ORIGIN && url.protocol.startsWith('http')) outside.push(request.url());
    });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/calendar');
    await mine(page).click();
    // 029 FR-019 による仕様変更: 今日のページで開く。1月1日へは「前のページ」3回
    await leaveToday(page);
    await prev(page).click();
    await prev(page).click();
    await shows(page, jan(1));
    const stored = await page.evaluate(async () => {
      const dump: string[] = [];
      for (const storage of [localStorage, sessionStorage]) for (let i = 0; i < storage.length; i++) dump.push(`${storage.key(i) ?? ''}=${storage.getItem(storage.key(i) ?? '') ?? ''}`);
      dump.push(JSON.stringify(history.state));
      for (const db of await indexedDB.databases()) dump.push(`idb:${db.name ?? ''}`);
      for (const name of await caches.keys()) {
        dump.push(`cache:${name}`);
        for (const request of await (await caches.open(name)).keys()) dump.push(request.url);
      }
      return dump.join('\n');
    });
    expect(stored).not.toMatch(/ぺーじ|2026-01/);
    expect(outside).toEqual([]);
    expect(page.url()).toContain(a.handle);
  });
});
