// 045: E2E のテストを同時に実行するための、排他の fixture を持つ test と expect。
// すべての spec は、`test`・`expect` をこのファイルから import する(eslint.config.js で `@playwright/test` からの値の import を禁止している)。
//
// 同時に動くテストが共有するもののうち、干渉するのは次の 2 つだけだった(specs/045-e2e-test-speedup/research.md §3)。
// - マシンの CPU: 性能の測定(e2e/performance.spec.ts)は、他のテストが動いていない間に測る
// - IP 単位の回数制限(rate_limits): 登録・ログイン・復旧のテストは、同じ IP の回数を取り合うため、1 本ずつ実行する
// どちらも PostgreSQL の advisory lock で排他する(contracts/e2e-runner.md R2、plan.md §3)。ロックは、テスト用の DB(.env の DATABASE_URL)にだけ作る。データは読み書きしない
import { test as base, expect } from '@playwright/test';
import pg from 'pg';
import { resetRateLimits } from './seed-session.ts';

export { expect };

/** 排他の指定。`test.use({ exclusive: 'performance' })` のように使う */
export type Exclusive = 'performance' | 'ip-rate-limit';

/** ロックを待つ上限(ミリ秒)。超えたら、ロックの名前を含むメッセージでテストを失敗させる(憲章 VIII) */
const LOCK_WAIT_MS = 60_000;

type Lock = { key: number; name: string };
type Mode = 'shared' | 'exclusive';

// ロックのキー。この 2 つだけで、ほかの場所には書かない。取る順は常に「実行のロック → IP のロック」(待ち合い(デッドロック)を防ぐ)
/** すべてのテストが持つ。通常は共有、性能の測定は排他 */
const RUN_LOCK: Lock = { key: 4_500_001, name: '実行のロック' };
/** IP の回数制限を使うテストが排他で持つ */
const IP_LOCK: Lock = { key: 4_500_002, name: 'IP の回数制限のロック' };

const MODE_LABEL: Record<Mode, string> = { shared: '共有', exclusive: '排他' };
const LOCK_NOT_AVAILABLE = '55P03';

async function acquire(client: pg.Client, lock: Lock, mode: Mode): Promise<void> {
  const fn = mode === 'shared' ? 'pg_advisory_lock_shared' : 'pg_advisory_lock';
  try {
    await client.query(`select ${fn}($1::bigint)`, [lock.key]);
  } catch (error) {
    // lock_timeout(接続ごとに設定)を超えたとき
    if (error instanceof Error && 'code' in error && error.code === LOCK_NOT_AVAILABLE) {
      throw new Error(`${lock.name}(${MODE_LABEL[mode]}) を ${String(LOCK_WAIT_MS / 1000)} 秒待っても取れませんでした`, { cause: error });
    }
    throw error;
  }
}

async function release(client: pg.Client, lock: Lock, mode: Mode): Promise<void> {
  const fn = mode === 'shared' ? 'pg_advisory_unlock_shared' : 'pg_advisory_unlock';
  await client.query(`select ${fn}($1::bigint)`, [lock.key]);
}

type TestFixtures = {
  /** 排他の指定。既定は指定なし(実行のロックを共有で持つ) */
  exclusive: Exclusive | undefined;
  /** ロックを持つテストごとの自動の fixture */
  _lockGuard: undefined;
};

type WorkerFixtures = {
  /** ロックを持つための DB の接続(worker ごとに 1 本。ロックは接続に結びつく) */
  _lockClient: pg.Client;
  // Playwright の組み込みの fixture(型には出ない)。下の `browser` の上書きが依存する。
  // 依存の理由: `playwright._defaultLaunchOptions` を設定するのが、この fixture だからである(下のコメントを参照)
  _browserOptions: unknown;
};

export const test = base.extend<TestFixtures, WorkerFixtures>({
  _lockClient: [
    // Playwright は、fixture が使う他の fixture を、第 1 引数の分割代入から読む。依存がなくても分割代入の形が要る
    // eslint-disable-next-line no-empty-pattern
    async ({}, use) => {
      const url = process.env.DATABASE_URL;
      if (!url) throw new Error('DATABASE_URL がありません(.env を確認してください)');
      const client = new pg.Client({ connectionString: url });
      await client.connect();
      await client.query(`set lock_timeout = ${String(LOCK_WAIT_MS)}`);
      await use(client);
      await client.end();
    },
    { scope: 'worker', timeout: 30_000 },
  ],

  exclusive: [undefined, { option: true }],

  _lockGuard: [
    async ({ _lockClient, exclusive }, use, testInfo) => {
      const runMode: Mode = exclusive === 'performance' ? 'exclusive' : 'shared';
      await acquire(_lockClient, RUN_LOCK, runMode);
      let ipHeld = false;
      try {
        if (exclusive === 'ip-rate-limit') {
          await acquire(_lockClient, IP_LOCK, 'exclusive');
          ipHeld = true;
          // 回数を消すと、同時に動く他のテストの利用者ごとの回数も消えるが、減る方向にしか働かない(research.md §3.2)
          await resetRateLimits();
        }
        if (exclusive !== undefined) testInfo.annotations.push({ type: 'exclusive', description: exclusive });
        // 区間は、ロックを取り終えた後の時刻から、外す直前の時刻まで。実際にロックを持っていた区間の内側に収まる(contracts/e2e-runner.md R2)。
        // scripts/e2e-report.ts が、排他を指定したテストの区間に重なりがないことを確かめる
        const start = new Date();
        await use(undefined);
        const end = new Date();
        testInfo.annotations.push({ type: 'lock-held', description: `${start.toISOString()}/${end.toISOString()}` });
      } finally {
        if (ipHeld) await release(_lockClient, IP_LOCK, 'exclusive');
        await release(_lockClient, RUN_LOCK, runMode);
      }
    },
    // ロックの待ちは、テストの制限時間とは別に、fixture の上限で見る。lock_timeout より少し長くして、ロックの名前を含むメッセージで失敗させる
    { auto: true, timeout: LOCK_WAIT_MS + 10_000 },
  ],

  // ブラウザーの起動は、worker の準備のうち最も重い処理である。worker は、担当するプロジェクトが変わるときと、
  // テストが失敗した後に起動し直されるため、性能の測定の最中に起動が重なりうる。起動を、実行のロックの共有ロックを持ったまま行い、
  // 性能の測定(排他ロック)の間は起動しないようにする(plan.md §3.1)。
  //
  // 注意: Playwright の組み込みの `browser`(node_modules/playwright/lib/index.js)と同じ呼び出しを、ロックの中に移したものである。
  // 次の 2 つの内部の仕様に依存するため、@playwright/test を更新したときは、組み込みの `browser` と見比べること。
  // - `_browserOptions`: 組み込みの worker 単位の fixture。起動の設定(headless・channel・launchOptions など)を
  //   `playwright._defaultLaunchOptions` に設定する。`launch()` を引数なしで呼ぶと、この設定が使われる。
  //   この fixture に依存しないと、起動の設定が反映されないまま起動するおそれがある
  // - `playwright._defaultLaunchOptions`: 上記が設定する内部の値。ここでは直接さわらない
  // 組み込みの `connectOptions`(外部のブラウザーへの接続)は扱わない。使うと、ロックの外で起動してしまうため、設定されていれば失敗させる
  browser: [
    async ({ playwright, browserName, connectOptions, _lockClient, _browserOptions }, use) => {
      if (!_browserOptions) throw new Error('起動の設定(_browserOptions)がありません。@playwright/test の内部の仕様が変わった可能性があります');
      if (connectOptions) throw new Error('connectOptions には対応していません(e2e/helpers/test.ts の browser の上書き)');
      await acquire(_lockClient, RUN_LOCK, 'shared');
      let browser;
      try {
        browser = await playwright[browserName].launch();
      } finally {
        await release(_lockClient, RUN_LOCK, 'shared');
      }
      await use(browser);
      await browser.close({ reason: 'Test ended.' });
    },
    // 組み込みは timeout: 0(無制限)。ここでは、ロックを待つ上限と、起動の時間の余裕を足した値にする
    { scope: 'worker', timeout: LOCK_WAIT_MS + 60_000 },
  ],
});
