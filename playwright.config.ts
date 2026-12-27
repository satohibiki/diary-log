import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: 'e2e',
  // 045: テストを同時に実行して、実行時間を短くする。干渉する共有のもの(性能の測定の CPU、IP 単位の回数制限)は、
  // e2e/helpers/test.ts の排他のロックで守る。CI の実行環境は 4 vCPU で、開発サーバー・DB・メールサーバーも載るため 2 worker にする。
  // 手元は Playwright の既定(論理コア数の半分)。`--workers=N` で変えられる
  fullyParallel: true,
  workers: process.env.CI ? 2 : undefined,
  forbidOnly: Boolean(process.env.CI),
  retries: 0,
  // 開発サーバー(Vite)では、まれに 1 つの API 要求が 5.0 秒遅れて届く(診断は specs/044-like-count-ui/research.md §11)。
  // expect の既定(5 秒)がその遅れと同じ長さのため、状態が現れるのを待つ上限だけを 15 秒にする。待つ条件(表示・属性・件数)は各テストが明示している
  expect: { timeout: 15_000 },
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: 'https://localhost:5173',
    ignoreHTTPSErrors: true,
    // 045: 手元(`CI` がないとき)は trace を記録しない。失敗したテストの trace を残す `retain-on-failure` は、webkit の画面の記録のために、
    // 手元の Mac の WindowServer を止めることがあった(specs/045-e2e-test-speedup/research.md §10)。CI では、これまでどおり失敗したテストの trace を残す。
    // 手元で trace を見たいときは、対象のテストを絞って `--trace=retain-on-failure` を付ける(例: `npm run test:e2e -- e2e/xxx.spec.ts --project=chromium --trace=retain-on-failure`)
    trace: process.env.CI ? 'retain-on-failure' : 'off',
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'firefox', use: { ...devices['Desktop Firefox'] } },
    { name: 'webkit', use: { ...devices['Desktop Safari'] } },
    {
      name: 'mobile-360',
      use: { ...devices['Desktop Chrome'], viewport: { width: 360, height: 740 }, hasTouch: true },
    },
  ],
  webServer: [
    {
      command: 'npm run dev',
      url: 'https://localhost:5173',
      ignoreHTTPSErrors: true,
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
    },
    {
      // 性能の測定(SC-004)用に、本番用にビルドした画面を配信する。API は開発用サーバーへ転送する
      command: 'npm run build -w @diary/web && npm exec -w @diary/web -- vite preview --port 4173 --strictPort',
      url: 'https://localhost:4173',
      ignoreHTTPSErrors: true,
      reuseExistingServer: !process.env.CI,
      timeout: 180_000,
    },
  ],
});
