import type { ReactNode } from 'react';
import { LoginPage } from './features/auth/LoginPage.tsx';
import { PrivacyPage } from './features/legal/PrivacyPage.tsx';
import { RecoveryPage } from './features/auth/RecoveryPage.tsx';
import { SignupPage } from './features/auth/SignupPage.tsx';
import { SecuritySettings } from './features/auth/SecuritySettings.tsx';
import { CoverEditorPage } from './features/cover/CoverEditorPage.tsx';
import { DiaryEditor, NewDiaryEditor } from './features/diary/DiaryEditor.tsx';
import { DayFriendsPage } from './features/diary/DayFriendsPage.tsx';
import { DiaryCommentsPage } from './features/diary/DiaryCommentsPage.tsx';
import { DiaryLikesPage } from './features/diary/DiaryLikesPage.tsx';
import { DiaryView } from './features/diary/DiaryView.tsx';
import { FavoritesPage } from './features/favorites/FavoritesPage.tsx';
import { NewReactionsPage } from './features/reactions/NewReactionsPage.tsx';
import { SearchPage } from './features/search/SearchPage.tsx';
import { CalendarPage } from './features/calendar/CalendarPage.tsx';
import { ProfilePage } from './features/profile/ProfilePage.tsx';
import { ConnectionsPage } from './features/social/ConnectionsPage.tsx';
import { FeedPage } from './features/social/FeedPage.tsx';
import { UserPage } from './features/social/UserPage.tsx';
import { Navigate } from 'react-router';

type RouteDef = { path: string; element: ReactNode };

/** ログインせずに開ける画面 */
export const publicRoutes: RouteDef[] = [
  { path: '/login', element: <LoginPage /> },
  { path: '/signup', element: <SignupPage /> },
  { path: '/recover', element: <RecoveryPage /> },
  { path: '/privacy', element: <PrivacyPage /> },
];

/** ログインが必要な画面 */
export const routes: RouteDef[] = [
  { path: '/', element: <Navigate to="/calendar" replace /> },
  { path: '/calendar', element: <CalendarPage /> },
  { path: '/favorites', element: <FavoritesPage /> },
  { path: '/search', element: <SearchPage /> },
  { path: '/reactions', element: <NewReactionsPage /> },
  { path: '/profile', element: <ProfilePage /> },
  { path: '/feed', element: <FeedPage /> },
  { path: '/connections', element: <ConnectionsPage /> },
  { path: '/users/:handle', element: <UserPage /> },
  { path: '/settings/security', element: <SecuritySettings /> },
  { path: '/cover/edit', element: <CoverEditorPage key="front" side="front" /> },
  { path: '/back-cover/edit', element: <CoverEditorPage key="back" side="back" /> },
  { path: '/diaries/new', element: <NewDiaryEditor /> },
  { path: '/diaries/:date/edit', element: <DiaryEditor /> },
  { path: '/users/:handle/diaries/:date', element: <DiaryView /> },
  { path: '/users/:handle/diaries/:date/likes', element: <DiaryLikesPage /> },
  { path: '/users/:handle/diaries/:date/comments', element: <DiaryCommentsPage /> },
  { path: '/users/:handle/diaries/:date/friends', element: <DayFriendsPage /> },
];
