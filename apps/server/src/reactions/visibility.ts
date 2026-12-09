// 「閲覧者に見える反応か」の判定。閲覧画面の一覧・アバターと、日記カードの件数が共有する(020 research.md §2、憲章 VII)
import { inArray } from 'drizzle-orm';
import type { ReactionCounts } from '@diary/shared';
import type { AppDeps } from '../app.ts';
import type { Db } from '../platform/db/client.ts';
import { diaryComments, diaryLikes } from '../platform/db/schema.ts';
import { blockedUserIds } from '../social/view-policy.ts';
import { readComment, readLike, usersByIds } from './repository.ts';

type Executor = Pick<Db, 'select' | 'selectDistinct' | 'insert' | 'update' | 'delete'>;

/**
 * 閲覧者から見えない書き手の集合(011 FR-008c、ADR-0013 決定6)。日記の本人には常にすべて見せるため空。
 * 本人でない閲覧者には、どちらかの向きにブロックがある利用者の反応を除く。除いたことは応答のどこにも示さない
 */
export function hiddenWriters(db: Pick<Db, 'select'>, viewerId: string, ownerId: string): Promise<ReadonlySet<string>> {
  return ownerId === viewerId ? Promise.resolve(new Set<string>()) : blockedUserIds(db, viewerId);
}

/** 見える書き手なら、その利用者を返す。隠す書き手と、存在しない利用者の反応は見せない・数えない */
export function visibleWriter<T>(writerId: string, hidden: ReadonlySet<string>, writers: ReadonlyMap<string, T>): T | undefined {
  return hidden.has(writerId) ? undefined : writers.get(writerId);
}

/** countVisibleReactions に渡した日記の件数。ない場合は不具合なので失敗にする(0 件で隠さない。憲章 VIII) */
export function countsFor(counts: ReadonlyMap<string, ReactionCounts>, diaryId: string): ReactionCounts {
  const found = counts.get(diaryId);
  if (!found) throw new Error('反応の件数を求めていません');
  return found;
}

/**
 * 渡された日記ごとの、閲覧者に見える「いいね」・コメントの数。反応のない日記も 0 件として含める。
 * 呼ぶ側は、閲覧を許可された日記だけを渡す。件数は保存せず、全行を復号・検査して数える
 * (復号できない行は失敗にする。少ない件数で隠さない。憲章 VIII)。未読の印は読むだけで変えない
 */
export async function countVisibleReactions(
  deps: Pick<AppDeps, 'db' | 'cipher' | 'secrets'>,
  targets: readonly { id: string; ownerId: string }[],
  viewerId: string,
  db: Executor,
): Promise<ReadonlyMap<string, ReactionCounts>> {
  if (targets.length === 0) return new Map();
  const ids = targets.map((t) => t.id);
  const likes = (await db.select().from(diaryLikes).where(inArray(diaryLikes.diaryId, ids))).map((row) => ({
    diaryId: row.diaryId,
    writerId: readLike(deps, row).userId,
  }));
  const comments = (await db.select().from(diaryComments).where(inArray(diaryComments.diaryId, ids))).map((row) => ({
    diaryId: row.diaryId,
    writerId: readComment(deps, row).authorId,
  }));

  // 本人でない閲覧者に隠す書き手は、日記の持ち主によらず同じ。日記ごとに問い合わせず、1回だけ読む
  const others = targets.find((t) => t.ownerId !== viewerId);
  const hiddenOnOthers = others ? await hiddenWriters(db, viewerId, others.ownerId) : new Set<string>();
  const hiddenOnOwn: ReadonlySet<string> = new Set();
  const writers = await usersByIds(deps, [...likes, ...comments].map((r) => r.writerId), db);

  const counts = new Map(
    targets.map((t) => [t.id, { likeCount: 0, commentCount: 0, hidden: t.ownerId === viewerId ? hiddenOnOwn : hiddenOnOthers }]),
  );
  const tally = (reactions: typeof likes, key: keyof ReactionCounts) => {
    for (const { diaryId, writerId } of reactions) {
      const count = counts.get(diaryId);
      if (count && visibleWriter(writerId, count.hidden, writers)) count[key] += 1;
    }
  };
  tally(likes, 'likeCount');
  tally(comments, 'commentCount');
  return new Map([...counts].map(([id, { likeCount, commentCount }]) => [id, { likeCount, commentCount }]));
}
