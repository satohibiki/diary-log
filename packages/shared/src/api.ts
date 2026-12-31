// API の応答の型(contracts/openapi.yaml に対応)
import type { CoverDecoration, CoverSide } from './cover.ts';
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
/** 022: tags は閲覧を許可された日記1件ごとのタグ(0〜10 個、正規化後の表記)。他人の日記でも閲覧できればある */
/** 010: favorite は閲覧を許可された日記1件ごとの印(件数・集約は返さない。FR-013a) */
type DiaryBase = { date: string; author: UserSummary; favorite: boolean; tags: string[] };

/** 057: 公開済み。draft: false */
export type PublishedDiary = DiaryBase & { draft: false; body: string } & (
  | { style: 'picture'; weather: Weather; imageUrl: string }
  | { style: 'text'; weather: Weather; imageUrl: null }
  | { style: 'line'; weather: Weather | null; imageUrl: null }
);

/** 057: 下書き。本人にだけ返る。文章は空のことがあり、天気は null のことがあり、絵日記でも画像がない(imageUrl: null)ことがある */
export type DraftDiary = DiaryBase & { draft: true; body: string } & (
  | { style: 'picture'; weather: Weather | null; imageUrl: string | null }
  | { style: 'text'; weather: Weather | null; imageUrl: null }
  | { style: 'line'; weather: Weather | null; imageUrl: null }
);

export type Diary = PublishedDiary | DraftDiary;

/** 057: GET /me/drafts の応答。本人の下書きの日付(新しい順、重複なし) */
export type DraftDates = { dates: string[] };

/**
 * GET /me/diaries?month= の応答(010、013)。どれも日付の古い順で重複なし。
 * favoriteDates は dates の部分集合。followingDates は、閲覧を許可されたフォロー中の人の日記がある日付だけで、
 * 書いた人・件数を持たない(013 FR-007)。dates と重なることがある
 */
export type CalendarMonth = { dates: string[]; favoriteDates: string[]; followingDates: string[] };

/** PUT /me/diaries/:date/favorite の応答(010) */
export type FavoriteState = { favorite: boolean };

export type DiaryPage = { items: Diary[]; nextCursor: string | null };

/** 020: 日記カードに表示する件数。閲覧者が閲覧画面で見られる「いいね」・コメントの数(保存しない) */
export type ReactionCounts = {
  /** 閲覧者に見える「いいね」の数 */
  likeCount: number;
  /** 閲覧者に見えるコメントの数(日記の本人のコメントを含む) */
  commentCount: number;
};

/** 020: 件数を持つ日記(お気に入り一覧・新しい反応の一覧の項目) */
export type CountedDiary = Diary & ReactionCounts;
export type CountedDiaryPage = { items: CountedDiary[]; nextCursor: string | null };

/** 012・020: みんなの日記の一覧・ユーザーページの項目。042: 日記1件の取得(GET /users/:handle/diaries/:date)の応答も同じ形(ADR-0027)。閲覧者本人の状態と、閲覧者に見える件数を持つ(書き手・コメントの内容・未読を持たない) */
export type ListedDiary = CountedDiary & {
  /** 閲覧者自身がこの日記に「いいね」済みか */
  liked: boolean;
  /** 閲覧者が日記の本人でないとき true(本人の日記には操作を出さない) */
  canLike: boolean;
};
export type ListedDiaryPage = { items: ListedDiary[]; nextCursor: string | null };

/** 035・038: 本人の表紙・裏表紙の飾りの経路(画面・サーバーが共有する) */
export const COVER_API_PATHS = { front: '/me/cover', back: '/me/back-cover' } as const satisfies Record<CoverSide, string>;

/** 035: 本人の表紙の飾り(GET /me/cover・PUT /me/cover の応答、PUT の要求) */
export type CoverDecorations = { decorations: CoverDecoration[] };

/** 023: みんなの日記の表紙1冊。件数・日付の一覧・本文を持たない */
export type NotebookCover = { author: UserSummary; latestDate: string; coverDecorations: CoverDecoration[] };
export type NotebookCoverPage = { items: NotebookCover[]; nextCursor: string | null };
/** 023: ノートのページのまとまり。items は日付の古い順 */
/** 038: backCoverDecorations は裏表紙の飾り(一覧 NotebookCover には含めない) */
export type NotebookSlice = {
  items: ListedDiary[];
  hasOlder: boolean;
  hasNewer: boolean;
  latestDate: string | null;
  coverDecorations: CoverDecoration[];
  backCoverDecorations: CoverDecoration[];
};

export type FollowList = { approved: UserSummary[]; pending: UserSummary[] };

export type Passkey = { id: string; name: string; createdAt: string; lastUsedAt: string | null };

export type WebAuthnOptions<T> = { challengeId: string; options: T };

/** 011: 反応の書き手。ハンドル(ID)・メールアドレスを持たない(FR-020) */
export type ReactionAuthor = { nickname: string; avatarUrl: string | null; isMe: boolean };

export type Like = { id: string; author: ReactionAuthor };
/** canLike: 閲覧者が本人でないとき true。liked: 閲覧者自身の「いいね」の有無。件数・日時・未読を持たない */
export type LikeList = { items: Like[]; liked: boolean; canLike: boolean };

/** 011・020: PUT …/like の成功の応答。likeCount は操作の後に閲覧者に見える「いいね」の数 */
export type LikeState = { liked: boolean; likeCount: number };

/**
 * 014: GET /me/reactions/unread-count の応答。本人専用で、本人の日記に他人が付けた未読の「いいね」・コメントの件数の合計。
 * 0 以上の整数で、上限で丸めない(表示の「99+」は画面で決める)。サーバーにも端末にも保存しない
 */
export type UnreadCount = { count: number };

/** canDelete: 書き手が自分、または閲覧者が日記の本人 */
export type Comment = { id: string; body: string; author: ReactionAuthor; canDelete: boolean };
export type CommentPage = { items: Comment[]; nextCursor: string | null };

/** GET /me/tags の応答(022): 本人の日記に付いているタグ。重複なし、新しい日記から見つかった順 */
export type OwnTags = { tags: string[] };
