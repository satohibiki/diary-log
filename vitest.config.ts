import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

// 性能の計測(SC-002)は、環境変数 PERF=1 のときだけ加える(既定のテストには含めない)
const perfProjects =
  process.env.PERF === '1'
    ? [
        {
          test: {
            name: 'server-perf',
            include: ['apps/server/tests/perf/**/*.test.ts'],
            environment: 'node' as const,
            setupFiles: ['apps/server/tests/helpers/env.ts'],
            globalSetup: ['apps/server/tests/helpers/global-setup.ts'],
            fileParallelism: false,
            testTimeout: 600_000,
            hookTimeout: 600_000,
          },
        },
      ]
    : [];

export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: 'shared',
          include: ['packages/shared/tests/**/*.test.ts'],
          environment: 'node',
        },
      },
      {
        test: {
          name: 'scripts',
          include: ['scripts/tests/**/*.test.ts'],
          environment: 'node',
        },
      },
      {
        test: {
          name: 'server-unit',
          include: ['apps/server/tests/unit/**/*.test.ts'],
          environment: 'node',
          setupFiles: ['apps/server/tests/helpers/env.ts'],
        },
      },
      {
        test: {
          name: 'server-integration',
          include: ['apps/server/tests/integration/**/*.test.ts'],
          environment: 'node',
          setupFiles: ['apps/server/tests/helpers/env.ts'],
          globalSetup: ['apps/server/tests/helpers/global-setup.ts'],
          // 全テストが同じ DB を使うため、ファイル単位でも直列に実行する
          fileParallelism: false,
          testTimeout: 20_000,
          hookTimeout: 30_000,
        },
      },
      {
        plugins: [react()],
        test: {
          name: 'web',
          include: ['apps/web/tests/**/*.test.{ts,tsx}'],
          environment: 'jsdom',
          setupFiles: ['apps/web/tests/setup.ts'],
        },
      },
      ...perfProjects,
    ],
  },
});
