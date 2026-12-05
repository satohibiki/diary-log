// API の応答の型(contracts/openapi.yaml に対応)
import type { Visibility, Weather } from './schemas.ts';

export type Problem = {
  type: string;
  title: string;
  status: number;
  detail?: string;
  errors?: { field: string; code: string }[];
};

export type Me = {
  handle: string;
  nickname: string;
  email: string;
  visibility: Visibility;
  hasAvatar: boolean;
  /** 004 FR-016 */
  hasPassword: boolean;
  passwordChangedAt: string | null;
};

export type UserSummary = { handle: string; nickname: string; hasAvatar: boolean };

/** 008: スタイルで判別する。画像は絵日記だけが持ち、天気は1行日記でだけ null になりうる */
/** 010: favorite は閲覧を許可された日記1件ごとの印(件数・集約は返さない。FR-013a) */
export type Diary = { date: string; body: string; author: UserSummary; favorite: boolean } & (
  | { style: 'picture'; weather: Weather; imageUrl: string }
  | { style: 'text'; weather: Weather; imageUrl: null }
  | { style: 'line'; weather: Weather | null; imageUrl: null }
);

/** GET /me/diaries?month= の応答(010)。favoriteDates は dates の部分集合で、どちらも日付の古い順 */
export type CalendarMonth = { dates: string[]; favoriteDates: string[] };

/** PUT /me/diaries/:date/favorite の応答(010) */
export type FavoriteState = { favorite: boolean };

export type DiaryPage = { items: Diary[]; nextCursor: string | null };

export type FollowList = { approved: UserSummary[]; pending: UserSummary[] };

export type Passkey = { id: string; name: string; createdAt: string; lastUsedAt: string | null };

export type WebAuthnOptions<T> = { challengeId: string; options: T };
