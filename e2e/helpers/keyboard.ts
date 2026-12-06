// E2E 用: Tab だけで、名前のついた要素にフォーカスを移す(マウスと直接の移動を使わない)
import type { Page } from '@playwright/test';

export async function tabTo(page: Page, name: string | RegExp, role: 'button' | 'link' | 'textbox') {
  // macOS の WebKit は Safari の既定どおり、Option+Tab でボタンやリンクへ移動する(入力欄は Tab)
  const key = page.context().browser()?.browserType().name() === 'webkit' && role !== 'textbox' ? 'Alt+Tab' : 'Tab';
  const target = typeof name === 'string' ? page.getByRole(role, { name, exact: true }) : page.getByRole(role, { name }).first();
  for (let i = 0; i < 60; i++) {
    await page.keyboard.press(key);
    if (await target.evaluate((el) => el === document.activeElement)) return;
  }
  throw new Error(`Tab で「${String(name)}」に到達できませんでした`);
}
