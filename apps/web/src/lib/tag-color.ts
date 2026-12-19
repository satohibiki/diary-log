// タグの付箋の色の番号(037 research.md §2)。
// 色はタグの文字から毎回決める。保存しない(Q1 = A、憲章 II: データの最小化)。
// タグの文字をログ・外部へ出さない(FR-019)。依存を持たない。
import { tagKey } from '@diary/shared';

/** 付箋の色の数。styles.css の `--note-0`〜`--note-5` と合わせる */
export const TAG_COLOR_COUNT = 6;

/** FNV-1a 32bit。暗号の強さは要らない(色を散らすだけ) */
function fnv1a32(text: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash;
}

/** タグの付箋の色の番号(0〜5)。tagKey が等しいタグは同じ番号(FR-005) */
export function tagColor(tag: string): number {
  return fnv1a32(tagKey(tag)) % TAG_COLOR_COUNT;
}
