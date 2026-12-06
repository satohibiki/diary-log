import type { ReactionAuthor } from '@diary/shared';

/**
 * 反応の書き手の表示。ニックネームとアバターだけで、ハンドルは出さない(FR-020)。
 * アバターは装飾(名前は文字で伝える)。アバターがなければ画像を出さない(既存の画面と同じ)
 */
export function Author({ author }: { author: ReactionAuthor }) {
  return (
    <>
      {author.avatarUrl !== null && <img className="avatar small" src={author.avatarUrl} alt="" />}
      <span className="reaction__nickname">{author.nickname}</span>
      {author.isMe && <span className="reaction__me">(あなた)</span>}
    </>
  );
}
