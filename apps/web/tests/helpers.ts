import { render } from '@testing-library/react';
import { createElement, type ReactNode } from 'react';
import { createMemoryRouter, RouterProvider, type RouteObject } from 'react-router';
import { vi } from 'vitest';
import { RequireAuth } from '../src/components/RequireAuth.tsx';

const ME_URL = '/api/v1/me';
const DRAFTS_URL = '/api/v1/me/drafts';

type Reply = { status: number; body?: unknown; contentType?: string };

/** fetch を差し替え、パスごとに応答を返す。呼び出しを記録する */
export function mockFetch(routes: Record<string, Reply | ((init: RequestInit | undefined) => Reply)>) {
  const calls: { url: string; init: RequestInit | undefined }[] = [];
  const fn = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    const method = init?.method ?? 'GET';
    // 025: Layout と UserPage は useMe() を使うため、RequireAuth の内側で描く。その GET /me は、
    // テストが定めていなければ me(alice)を返し、calls には記録しない(各テストの呼び出しの期待値を変えないため)
    const implicitMe = url === ME_URL && method === 'GET' && !(`${method} ${url}` in routes) && !(url in routes);
    // 057: 新規の記入画面は GET /me/drafts を読む。テストが定めていなければ、下書きなし({ dates: [] })を返し、記録しない
    const implicitDrafts = url === DRAFTS_URL && method === 'GET' && !(`${method} ${url}` in routes) && !(url in routes);
    if (!implicitMe && !implicitDrafts) calls.push({ url, init });
    const route = implicitMe ? { status: 200, body: me } : implicitDrafts ? { status: 200, body: { dates: [] } } : (routes[`${method} ${url}`] ?? routes[url]);
    if (!route) return Promise.reject(new TypeError(`unexpected fetch ${method} ${url}`));
    const reply = typeof route === 'function' ? route(init) : route;
    const headers = new Headers();
    if (reply.body !== undefined) {
      headers.set('content-type', reply.contentType ?? (reply.status >= 400 ? 'application/problem+json' : 'application/json'));
    }
    return Promise.resolve(
      new Response(reply.body === undefined ? null : JSON.stringify(reply.body), { status: reply.status, headers }),
    );
  });
  vi.stubGlobal('fetch', fn);
  return calls;
}

export const me = {
  handle: 'alice',
  nickname: 'ありす',
  email: 'alice@example.com',
  visibility: 'private',
  hasAvatar: false,
  hasPassword: false,
  passwordChangedAt: null,
};

/**
 * データルーターで画面を描画する。入力中の移動の確認(useBlocker)はデータルーターでだけ働くため、
 * アプリ(app.tsx)と同じ種類のルーターを使う
 */
export function renderRoutes(routes: RouteObject[], initialEntries: string[]) {
  const router = createMemoryRouter(routes, { initialEntries });
  return { router, ...render(createElement(RouterProvider, { router })) };
}

/** 025: ログイン中の文脈(useMe())の内側で画面を描く。GET /me は mockFetch が既定で me を返す */
export function signedIn(element: ReactNode): ReactNode {
  return createElement(RequireAuth, null, element);
}

/** 025: 自前の fetch を差し替えるテスト用。GET /me だけ me(alice)で答え、それ以外は渡した関数に任せる */
export function withImplicitMe(
  other: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>,
): (input: RequestInfo | URL, init?: RequestInit) => Promise<Response> {
  return (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    if (url === ME_URL && (init?.method ?? 'GET') === 'GET') {
      return Promise.resolve(new Response(JSON.stringify(me), { status: 200, headers: { 'content-type': 'application/json' } }));
    }
    return other(input, init);
  };
}

/** 044: 「いいね」のボタンの状態を、ハートの塗りつぶし(付けている)と線だけ(付けていない)で読む。文字の ♥/♡ ではなく svg の fill で見分ける(FR-002) */
export const heartOf = (element: Element): '♥' | '♡' | undefined => {
  const fill = element.querySelector('svg')?.getAttribute('fill');
  return fill === 'currentColor' ? '♥' : fill === 'none' ? '♡' : undefined;
};

/** 044: 「ハート + 件数」の件数の数字(.like-tally__count) */
export const tallyOf = (element: Element): string | null | undefined => element.querySelector('.like-tally__count')?.textContent;

/** 047: 保留中の応答。テストが解決する順序を決める */
export type DeferredCall = {
  url: string;
  method: string;
  init: RequestInit | undefined;
  resolve: (reply: Reply) => void;
  reject: (error: unknown) => void;
};

/**
 * 047: fetch を差し替え、呼ばれるたびに保留中の応答を返す。テストが URL と呼ばれた順で選び、好きな順に解決できる。
 * GET /me は mockFetch と同じく me をすぐ返し、記録しない
 */
export function deferredFetch() {
  const calls: DeferredCall[] = [];
  const fn = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    const method = init?.method ?? 'GET';
    if (url === ME_URL && method === 'GET') {
      return Promise.resolve(new Response(JSON.stringify(me), { status: 200, headers: { 'content-type': 'application/json' } }));
    }
    const { promise, resolve, reject } = Promise.withResolvers<Response>();
    calls.push({
      url,
      method,
      init,
      resolve: (reply) => {
        const headers = new Headers();
        if (reply.body !== undefined) {
          headers.set('content-type', reply.contentType ?? (reply.status >= 400 ? 'application/problem+json' : 'application/json'));
        }
        resolve(new Response(reply.body === undefined ? null : JSON.stringify(reply.body), { status: reply.status, headers }));
      },
      reject,
    });
    return promise;
  });
  vi.stubGlobal('fetch', fn);
  return calls;
}
