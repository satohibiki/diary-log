// 054 の webkit の診断用。main にマージしない。段階 4 の前に削除する。
// 045 の排他の fixture を持つ test を拡張し、テストの開始時に IndexedDB の open・記入画面の要素・URL の変化の記録を入れる。
// 失敗したときだけ、開いているページごとに `[054-webkit] test=…` の 1 行を出す。残すのは種類・時刻・長さ・真偽値だけで、
// 入力した値・エラーの文言・URL のパスの中身・スタックの文字列は残さない。
import type { Page } from '@playwright/test';
import { expect, test as base } from './test.ts';

export { expect };

/** ページの中で動く記録の仕組み。open は聞くだけ(引数・戻り値・イベントの順序は変えない) */
const recorder = () => {
  const w = window as unknown as { __idb054?: string[]; __dom054?: string[] };
  if (w.__idb054) return;
  const log: string[] = [];
  w.__idb054 = log;
  const dom: string[] = [];
  w.__dom054 = dom;
  const t0 = performance.now();
  const mark = (kind: string) => dom.push(`${String(Math.round(performance.now() - t0))}:${kind}`);

  // eslint-disable-next-line @typescript-eslint/unbound-method -- this を apply で渡すため
  const original = IDBFactory.prototype.open;
  IDBFactory.prototype.open = function (this: IDBFactory, ...args: Parameters<IDBFactory['open']>) {
    // 呼んだ側は、スタックに Playwright の評価(テストの hasDraft)が含まれるかの真偽値だけで分ける
    const who = /UtilityScript|__playwright|evaluate/i.test(new Error().stack ?? '') ? 'test' : 'app';
    const request = original.apply(this, args);
    let upgraded = false;
    request.addEventListener('upgradeneeded', () => {
      upgraded = true;
    });
    request.addEventListener('success', () => {
      log.push(`${who}:${upgraded ? 'upgraded+success' : 'success'}`);
    });
    request.addEventListener('error', () => {
      log.push(`${who}:${upgraded ? 'upgradeAborted' : 'error'}:${request.error?.name ?? 'unknown'}`);
    });
    return request;
  };

  // 記入画面のフォーム・文章欄の要素の追加・作り直し・削除と、文章欄の値の長さの変化(値そのものは残さない)
  let lastForm: Element | null = null;
  let lastEl: Element | null = null;
  let lastLen = -1;
  const check = () => {
    const form = document.querySelector('form.diary-editor');
    if (form !== lastForm) {
      mark(form ? (lastForm ? 'form-replaced' : 'form-added') : 'form-removed');
      lastForm = form;
    }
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
  document.addEventListener(
    'input',
    (e) => {
      if (e.target instanceof HTMLTextAreaElement) mark('input');
    },
    true,
  );
  window.addEventListener('pageshow', () => {
    mark('pageshow');
  });
  window.addEventListener('popstate', () => {
    mark('nav');
  });
  for (const method of ['pushState', 'replaceState'] as const) {
    // eslint-disable-next-line @typescript-eslint/unbound-method -- this を apply で渡すため
    const fn = history[method];
    history[method] = function (this: History, ...args: Parameters<History['pushState']>) {
      mark('nav');
      fn.apply(this, args);
    };
  }
};

const withLimit = <T>(promise: Promise<T>) =>
  Promise.race([
    promise,
    new Promise<never>((_, reject) => {
      setTimeout(() => {
        reject(new Error('timeout'));
      }, 5000);
    }),
  ]);

const describePage = async (page: Page, title: string, index: number) => {
  const save = page.getByRole('button', { name: '保存する' });
  const hasForm = (await withLimit(save.count())) > 0;
  const loaded = hasForm ? String(await withLimit(save.isEnabled())) : '-';
  const alert = String((await withLimit(page.locator('form.diary-editor > p[role="alert"]').count())) > 0);
  const valueOk = hasForm ? String((await withLimit(page.getByLabel('文章').inputValue())) !== '') : '-';
  const [dom, idb] = await withLimit(
    page.evaluate(() => {
      const w = window as unknown as { __idb054?: string[]; __dom054?: string[] };
      return [(w.__dom054 ?? []).join(','), (w.__idb054 ?? []).join(',')] as const;
    }),
  );
  console.log(`[054-webkit] test=${title} page=${String(index)} loaded=${loaded} alert=${alert} valueOk=${valueOk} dom=${dom} idb=${idb}`);
};

export const test = base.extend<{ _diag054: undefined }>({
  _diag054: [
    async ({ context }, use, testInfo) => {
      await context.addInitScript(recorder);
      await use(undefined);
      if (testInfo.status === testInfo.expectedStatus) return;
      // 記録の失敗は、元のテストの失敗を隠さない(1 行にして、結果は変えない)
      try {
        const pages = context.pages();
        for (const [index, page] of pages.entries()) await describePage(page, testInfo.title, index);
      } catch {
        console.log('[054-webkit] record-failed');
      }
    },
    { auto: true },
  ],
});
