import { readFileSync } from 'node:fs';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

// 開発時は mkcert の証明書で HTTPS を提供し、/api を API サーバーへ転送する(research.md §18)。
// .env の APP_ORIGIN が localhost 以外(例: https://MacBook-Pro-5.local:5173)のときだけ、
// 同じネットワークの別の端末から接続できるよう全てのネットワークで待ち受ける
export default defineConfig(({ command, mode }) => {
  // assetsInlineLimit: 0 … 資源(リングの SVG など)を data: URL に埋め込まず、同じ配信元のファイルとして出す。
  // 本番の CSP は img-src 'self' blob: で data: の画像を拒否するため(ADR-0023)。
  // Vite は開発サーバーでもこの値で埋め込むかを決めるため、開発でも本番と同じ配り方になるよう serve にも指定する
  const assetsInlineLimit = 0;
  if (command !== 'serve') {
    return { plugins: [react()], build: { outDir: 'dist', sourcemap: false, assetsInlineLimit } };
  }
  const { APP_ORIGIN } = loadEnv(mode, new URL('../..', import.meta.url).pathname, '');
  if (!APP_ORIGIN) throw new Error('.env に APP_ORIGIN を設定してください');
  const { hostname } = new URL(APP_ORIGIN);
  const lan = hostname !== 'localhost';
  return {
    plugins: [react()],
    build: { assetsInlineLimit },
    server: {
      port: 5173,
      strictPort: true,
      host: lan ? true : 'localhost',
      allowedHosts: lan ? [hostname] : [],
      https: {
        cert: readFileSync(new URL('../../.certs/localhost.pem', import.meta.url)),
        key: readFileSync(new URL('../../.certs/localhost-key.pem', import.meta.url)),
      },
      proxy: { '/api': { target: 'http://localhost:3000' } },
    },
  };
});
