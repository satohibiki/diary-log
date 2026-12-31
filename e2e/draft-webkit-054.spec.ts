// 054 の webkit の診断用。main にマージしない。段階 4 の前に削除する。
import type { Page } from '@playwright/test';
import { expect, test } from './helpers/test.ts';
import { seedUser, signInAs } from './helpers/seed-session.ts';
import { uniqueHandle } from './helpers/auth.ts';
import { expectDraftSaved, hasDraft } from './helpers/draft.ts';

test.beforeEach(async ({ context }) => {
  await signInAs(context, await seedUser(uniqueHandle('dia')));
});

// IndexedDB の open の結果だけを window に残す(引数・戻り値・イベントの順序は変えない。聞くだけ)。
// 呼んだ側は、スタックに Playwright の評価(テストの hasDraft)が含まれるかの真偽値だけで分ける。文言・DB の中身は残さない
const recordOpens = (page: Page) =>
  page.addInitScript(() => {
    const log: string[] = [];
    (window as unknown as { __idb054: string[] }).__idb054 = log;
    // 文章欄の要素の追加・削除と、値の長さの変化だけを残す(値そのものは残さない)。時刻は最初の記録からのミリ秒
    const dom: string[] = [];
    (window as unknown as { __dom054: string[] }).__dom054 = dom;
    const t0 = performance.now();
    const mark = (kind: string) => dom.push(`${String(Math.round(performance.now() - t0))}:${kind}`);
    let lastLen = -1;
    let lastEl: Element | null = null;
    const check = () => {
      const el = document.querySelector('textarea');
      if (el !== lastEl) {
        mark(el ? (lastEl ? 'replaced' : 'added') : 'removed');
        lastEl = el;
        lastLen = -1;
      }
      if (el && el.value.length !== lastLen) {
        lastLen = el.value.length;
        mark(`len=${String(lastLen)}`);
      }
    };
    setInterval(check, 10);
    document.addEventListener('input', (e) => {
      if (e.target instanceof HTMLTextAreaElement) mark('input');
    }, true);
    window.addEventListener('pageshow', () => {
      mark('pageshow');
    });
    // eslint-disable-next-line @typescript-eslint/unbound-method -- this を apply で渡すため
    const original = IDBFactory.prototype.open;
    IDBFactory.prototype.open = function (this: IDBFactory, ...args: Parameters<IDBFactory['open']>) {
      const stack = new Error().stack ?? '';
      const who = /UtilityScript|__playwright|evaluate/i.test(stack) ? 'test' : 'app';
      const request = original.apply(this, args);
      let upgraded = false;
      request.addEventListener('upgradeneeded', () => {
        upgraded = true;
      });
      request.addEventListener('success', () => {
        log.push(`${who}:${upgraded ? 'upgraded+success' : 'success'}`);
      });
      request.addEventListener('error', () => {
        const name = request.error?.name ?? 'unknown';
        log.push(`${who}:${upgraded ? 'upgradeAborted' : 'error'}:${name}`);
      });
      return request;
    };
  });

const state = async (page: Page, at: 'fill' | 'end', variant: string) => {
  const loaded = await page.getByRole('button', { name: '保存する' }).isEnabled();
  const alert = (await page.locator('form.diary-editor > p[role="alert"]').count()) > 0;
  const valueOk = (await page.getByLabel('文章').inputValue()) === '8かのぶん';
  const saved = at === 'fill' ? '-' : String(await hasDraft(page, '8かのぶん'));
  const idb =
    at === 'end'
      ? ` idb=${(await page.evaluate(() => (window as unknown as { __idb054: string[] }).__idb054)).join(',')}`
      : '';
  const dom =
    at === 'end'
      ? ` dom=${(await page.evaluate(() => (window as unknown as { __dom054: string[] }).__dom054)).join(',')}`
      : '';
  console.log(
    `[054-webkit] variant=${variant} at=${at} loaded=${String(loaded)} alert=${String(alert)} valueOk=${String(valueOk)} saved=${saved}${idb}${dom}`,
  );
};

const run = async (page: Page, variant: 'W1' | 'W2') => {
  await recordOpens(page);
  await page.clock.setFixedTime(new Date(2026, 10, 8, 9, 0));
  await page.goto('/diaries/new');
  await page.getByLabel('文章').fill('8かのぶん');
  await state(page, 'fill', variant);
  try {
    if (variant === 'W2') await expect(page.getByRole('button', { name: '保存する' })).toBeEnabled();
    await expectDraftSaved(page, '8かのぶん');
  } catch (error) {
    await state(page, 'end', variant);
    throw error;
  }
  await state(page, 'end', variant);
};

test('054 W1: fill right after goto, then wait for the draft', async ({ page }) => {
  await run(page, 'W1');
});

test('054 W2: wait for the form to be ready, fill, then wait for the draft', async ({ page }) => {
  await run(page, 'W2');
});
