import { expect } from './test.ts';
import type { Page } from '@playwright/test';

/** 045: 端末の下書き(IndexedDB の diary-drafts)に、この本文が書かれているかを 1 回だけ読む */
export const hasDraft = (page: Page, text: string): Promise<boolean> =>
  page.evaluate(
    (needle) =>
      new Promise<boolean>((resolve) => {
        const request = indexedDB.open('diary-drafts', 1);
        // まだ作られていないときは、空の DB を作ってしまわないよう作成を取り消す(待つ側が繰り返す)
        request.onupgradeneeded = () => {
          request.transaction?.abort();
        };
        request.onsuccess = () => {
          const db = request.result;
          const all = db.transaction('drafts').objectStore('drafts').getAll();
          all.onsuccess = () => {
            db.close();
            resolve(JSON.stringify(all.result).includes(needle));
          };
          all.onerror = () => {
            db.close();
            resolve(false);
          };
        };
        request.onerror = () => {
          resolve(false);
        };
      }),
    text,
  );

/** 045: 端末の下書き(IndexedDB の diary-drafts)に、この本文が書かれるのを待つ */
export const expectDraftSaved = (page: Page, text: string) =>
  expect.poll(() => hasDraft(page, text)).toBe(true);
