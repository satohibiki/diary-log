// 027: 表紙・裏表紙。みんなの日記の一覧とノートの中で同じ部品を使う(憲章 VII)。
// 色・デザインは引数にしない(人ごとに切り替えない。FR-007)。部品の中にリンク・ボタン・フォーカスできる要素を置かない
import type { UserSummary } from '@diary/shared';
import { AuthorIcon } from '../diary/AuthorIcon.tsx';
import { formatJapaneseDate } from '../../lib/dates.ts';

/**
 * 表紙。ラベルにプロフィール画像・「〇〇さんのノート」・最新の日付だけを出す(FR-003、FR-004)。ニックネームは React の文字列として描く(FR-027)。
 * 029: 日記が0件の自分のノートだけ latestDate を省き、日付を出さない
 */
export function FrontCover({ owner, latestDate, avatarVersion }: { owner: UserSummary; latestDate?: string; avatarVersion: number }) {
  return (
    <div className="cover-board cover-board--front">
      <div className="cover-board__label">
        <AuthorIcon author={owner} version={avatarVersion} />
        <span className="cover-board__name">{owner.nickname}さんのノート</span>
        {latestDate !== undefined && (
          <>
            {' '}
            <span className="cover-board__latest">最新 {formatJapaneseDate(latestDate)}</span>
          </>
        )}
      </div>
    </div>
  );
}

/** 裏表紙。利用者の情報・日記の内容を置かない(FR-005)。板とリングは CSS だけで描く */
export function BackCover() {
  return <div className="cover-board cover-board--back" />;
}
