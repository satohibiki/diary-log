// 051: 日記の文章の音声入力。偽のマイク(合成の音)で、押す → 止める → 文字が入る → 保存、と、外へ通信しないことを確かめる。
// 文字にする処理(whisper.cpp)は CI・開発のサーバーに設定しないため、可否と文字にする API は page.route で応答する(research.md §11)
import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { expect, test } from './helpers/test.ts';
import { uniqueHandle } from './helpers/auth.ts';
import { seedUser, signInAs } from './helpers/seed-session.ts';

const ORIGIN = 'https://localhost:5173';

// 偽のマイク: getUserMedia を、440Hz の合成の音を流す MediaStream に差し替える(声は含まない)。録音(MediaRecorder)と変換は本物が動く。
// chromium の `--use-fake-device-for-media-stream` は、この開発の Mac のヘッドレスでは getUserMedia が戻らなかったため使わない(ブラウザーに依存しない)
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = () => {
      const context = new AudioContext();
      const oscillator = context.createOscillator();
      oscillator.frequency.value = 440;
      const destination = context.createMediaStreamDestination();
      oscillator.connect(destination);
      oscillator.start();
      return Promise.resolve(destination.stream);
    };
  });
});

test.beforeEach(async ({ context }) => {
  await signInAs(context, await seedUser(uniqueHandle('voice'), 'public'));
});

async function stubVoiceApi(page: Page, text: string) {
  await page.route('**/api/v1/me/voice-transcriptions/availability', (route) => route.fulfill({ json: { available: true } }));
  await page.route('**/api/v1/me/voice-transcriptions', (route) => route.fulfill({ json: { text } }));
}

/** ページが出したすべての要求の URL を記録する */
function recordUrls(page: Page) {
  const urls: string[] = [];
  page.on('request', (request) => {
    urls.push(request.url());
  });
  return urls;
}

test.describe('with a fake microphone', () => {
  // Playwright の WebKit は、合成の音の MediaStream の録音が動かない。押す前までの確認(下の US2-4)は WebKit でも行う
  test.skip(({ browserName }) => browserName === 'webkit', 'Playwright の WebKit では録音が動かない');

  test('US1 and SC-002: press, stop, the text goes in, save; every request stays on this origin', async ({ page, browserName }) => {
    // CI の Linux の Firefox(headless)では AudioContext が suspended のまま動かず、合成の音が無音で録音される。
    // 無音は FR-016 により送られず「聞き取れませんでした」になるため、文字が入らない。アプリの不具合ではない(Mac の Firefox では通る)
    test.skip(browserName === 'firefox' && Boolean(process.env.CI), 'CI の Linux の Firefox では偽のマイクが無音になる');
    await stubVoiceApi(page, 'きょうは はれでした');
    const urls = recordUrls(page);
    await page.goto('/diaries/new?date=2026-11-01');
    await page.getByRole('tab', { name: 'テキスト日記' }).click();
    await page.getByLabel('晴れ').check();

    await page.getByRole('button', { name: '音声入力' }).click();
    await expect(page.getByRole('button', { name: '聞き取りを止める' })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#diary-voice-status')).toHaveText('聞き取り中です');
    await page.waitForTimeout(1200);
    await page.getByRole('button', { name: '聞き取りを止める' }).click();
    await expect(page.getByLabel('文章')).toHaveValue('きょうは はれでした');
    await expect(page.getByRole('button', { name: '音声入力' })).toBeEnabled();

    await page.getByRole('button', { name: '保存する' }).click();
    await expect(page.getByText('きょうは はれでした')).toBeVisible();
    const external = urls.filter((url) => /^https?:/.test(url) && new URL(url).origin !== ORIGIN);
    expect(external).toEqual([]);
  });

  test('US3: switching the style tab while listening stops it', async ({ page }) => {
    await stubVoiceApi(page, 'x');
    await page.goto('/diaries/new?date=2026-11-02');
    await page.getByRole('button', { name: '音声入力' }).click();
    await expect(page.locator('#diary-voice-status')).toHaveText('聞き取り中です');
    await page.getByRole('tab', { name: 'テキスト日記' }).click();
    await expect(page.locator('#diary-voice-status')).toHaveText('');
    await expect(page.getByRole('button', { name: '音声入力' })).toHaveAttribute('aria-pressed', 'false');
    await expect(page.getByLabel('文章')).toHaveValue('');
  });

  test('Edge Cases: a long result does not make the page scroll sideways at 360px', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'mobile-360', '360px 幅の project だけ');
    await stubVoiceApi(page, 'あ'.repeat(300));
    await page.goto('/diaries/new?date=2026-11-03');
    await page.getByRole('tab', { name: 'テキスト日記' }).click();
    await page.getByRole('button', { name: '音声入力' }).click();
    await page.waitForTimeout(800);
    await page.getByRole('button', { name: '聞き取りを止める' }).click();
    await expect(page.getByLabel('文章')).toHaveValue('あ'.repeat(300));
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  });

  test('US1-9: has no serious accessibility violations while idle and while listening', async ({ page }) => {
    await stubVoiceApi(page, 'x');
    await page.goto('/diaries/new?date=2026-11-04');
    await page.getByRole('tab', { name: 'テキスト日記' }).click();
    const check = async () => {
      const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
      expect(results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => v.id)).toEqual([]);
    };
    await check();
    await page.getByRole('button', { name: '音声入力' }).click();
    await expect(page.locator('#diary-voice-status')).toHaveText('聞き取り中です');
    await check();
  });
});

test('US2-4: without MediaRecorder the button is disabled with the reason, and the rest still works', async ({ page }) => {
  await page.addInitScript(() => {
    Reflect.deleteProperty(window, 'MediaRecorder');
  });
  await page.goto('/diaries/new?date=2026-11-05');
  await expect(page.getByRole('button', { name: '音声入力' })).toBeDisabled();
  await expect(page.locator('#diary-voice-status')).toHaveText('このブラウザーでは音声入力を使えません');
  await page.getByRole('tab', { name: 'テキスト日記' }).click();
  await page.getByLabel('文章').fill('てでかく');
  await expect(page.getByLabel('文章')).toHaveValue('てでかく');
});
