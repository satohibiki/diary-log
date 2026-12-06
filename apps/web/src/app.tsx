import { createBrowserRouter, Outlet, RouterProvider, useNavigate, type RouteObject } from 'react-router';
import { useEffect, useMemo } from 'react';
import { Layout } from './components/Layout.tsx';
import { RequireAuth } from './components/RequireAuth.tsx';
import { setUnauthorizedHandler } from './lib/api-client.ts';
import { routes, publicRoutes } from './routes.tsx';

function UnauthorizedRedirect() {
  const navigate = useNavigate();
  useEffect(() => {
    setUnauthorizedHandler(() => {
      const path = window.location.pathname;
      if (!publicRoutes.some((r) => r.path === path)) void navigate('/login', { replace: true });
    });
  }, [navigate]);
  return null;
}

/** 画面の定義。入力中の移動の確認(useBlocker)のため、データルーターで組み立てる(011 research.md §12) */
export const appRoutes: RouteObject[] = [
  {
    element: (
      <>
        <UnauthorizedRedirect />
        <Outlet />
      </>
    ),
    children: [
      ...publicRoutes.map((r) => ({ path: r.path, element: r.element })),
      {
        element: (
          <RequireAuth>
            <Layout />
          </RequireAuth>
        ),
        children: routes.map((r) => ({ path: r.path, element: r.element })),
      },
    ],
  },
];

export function App() {
  const router = useMemo(() => createBrowserRouter(appRoutes), []);
  return <RouterProvider router={router} />;
}
