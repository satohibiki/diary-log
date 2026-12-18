// 027: 表紙・裏表紙。みんなの日記の一覧とノートの中で同じ部品を使う(憲章 VII)。
// 色・デザインは引数にしない(人ごとに切り替えない。FR-007)。部品の中にリンク・ボタン・フォーカスできる要素を置かない
import type { CSSProperties } from 'react';
import type { CoverDecoration, UserSummary } from '@diary/shared';
import { AuthorIcon } from '../diary/AuthorIcon.tsx';
import { formatJapaneseDate } from '../../lib/dates.ts';

/** 035: 飾りの位置・大きさ。数値だけを CSS のカスタムプロパティに入れる(文字列の CSS を組み立てない。ADR-0024) */
const styleOf = (d: CoverDecoration) => ({ '--x': d.x, '--y': d.y, '--size': d.size }) as CSSProperties;

/**
 * 035: 表紙の飾りの層。表示(一覧・ノート・めくりの写し)と編集画面で同じものを使う(憲章 VII)。
 * 配列の順番が重なり順。0 個のときは何も描かない。文字は React の文字列として描く(FR-017)
 */
export function CoverDecorationLayer({ decorations }: { decorations: CoverDecoration[] }) {
  if (decorations.length === 0) return null;
  return (
    <div className="cover-decorations" role="group" aria-label="表紙の飾り">
      {decorations.map((d, i) => (
        // 順番が識別子(並べ替えは保存の集まり全体の置き換え)
        // eslint-disable-next-line @eslint-react/no-array-index-key -- 配列の位置が重なり順そのもの
        <span key={i} className={d.kind === 'emoji' ? 'cover-decoration cover-decoration--emoji' : 'cover-decoration'} style={styleOf(d)}>
          {d.text}
        </span>
      ))}
    </div>
  );
}

/**
 * 表紙。ラベルにプロフィール画像・「〇〇さんのノート」・最新の日付だけを出す(FR-003、FR-004)。ニックネームは React の文字列として描く(FR-027)。
 * 029: 日記が0件の自分のノートだけ latestDate を省き、日付を出さない
 */
export function FrontCover({
  owner,
  latestDate,
  avatarVersion,
  decorations,
}: {
  owner: UserSummary;
  latestDate?: string;
  avatarVersion: number;
  decorations: CoverDecoration[];
}) {
  return (
    <div className="cover-board cover-board--front">
      <CoverDecorationLayer decorations={decorations} />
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
