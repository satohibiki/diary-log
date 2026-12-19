// 027: 表紙・裏表紙。みんなの日記の一覧とノートの中で同じ部品を使う(憲章 VII)。
// 色・デザインは引数にしない(人ごとに切り替えない。FR-007)。部品の中にリンク・ボタン・フォーカスできる要素を置かない
import type { CSSProperties } from 'react';
import type { CoverDecoration, UserSummary } from '@diary/shared';
import { AuthorIcon } from '../diary/AuthorIcon.tsx';
import { formatJapaneseDate } from '../../lib/dates.ts';

/** 035: 飾りの位置・大きさ。数値だけを CSS のカスタムプロパティに入れる(文字列の CSS を組み立てない。ADR-0024) */
const styleOf = (d: CoverDecoration) => ({ '--x': d.x, '--y': d.y, '--size': d.size }) as CSSProperties;

const classOf = (d: CoverDecoration) => (d.kind === 'emoji' ? 'cover-decoration cover-decoration--emoji' : 'cover-decoration');

/** 編集画面で、飾りをボタンとして描くための引数(表示では渡さない) */
export type DecorationEditing = {
  selected: number | null;
  onSelect: (index: number) => void;
};

/** 編集画面の飾りのボタンの印。ドラッグ・ピンチは板で受け、この印から飾りを特定する */
export const DECORATION_INDEX_ATTRIBUTE = 'data-cover-index';

/**
 * 035・038: 表紙・裏表紙の飾りの層。表示(一覧・ノート・めくりの写し)と編集画面で同じものを使う(憲章 VII)。
 * 配列の順番が重なり順。0 個のときは何も描かない。文字は React の文字列として描く(FR-017)。
 * editing を渡すと、飾りを選べるボタンとして描く
 */
export function CoverDecorationLayer({
  decorations,
  editing,
  hidden = false,
  label,
}: {
  decorations: CoverDecoration[];
  /** 読み上げの層の名前(表紙は「表紙の飾り」、裏表紙は「裏表紙の飾り」) */
  label: string;
  editing?: DecorationEditing;
  /** 読み上げの対象にしない(一覧のリンクの中。名前は 027 のままにし、飾りは aria-describedby の補足で伝える) */
  hidden?: boolean;
}) {
  if (decorations.length === 0) return null;
  return (
    <div className="cover-decorations" {...(hidden ? { 'aria-hidden': true } : { role: 'group', 'aria-label': label })}>
      {decorations.map((d, i) =>
        editing ? (
          // 順番が識別子(並べ替えは保存の集まり全体の置き換え)
          <button
            // eslint-disable-next-line @eslint-react/no-array-index-key -- 配列の位置が重なり順そのもの
            key={i}
            type="button"
            className={classOf(d)}
            style={styleOf(d)}
            aria-label={`${d.kind === 'emoji' ? '絵文字' : 'テキスト'}の飾り: ${d.text}`}
            aria-pressed={editing.selected === i}
            onClick={() => {
              editing.onSelect(i);
            }}
            {...{ [DECORATION_INDEX_ATTRIBUTE]: i }}
          >
            {d.text}
          </button>
        ) : (
          <span
            // eslint-disable-next-line @eslint-react/no-array-index-key -- 配列の位置が重なり順そのもの
            key={i}
            className={classOf(d)}
            style={styleOf(d)}
          >
            {d.text}
          </span>
        ),
      )}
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
  editing,
  decorationsHidden = false,
}: {
  owner: UserSummary;
  latestDate?: string;
  avatarVersion: number;
  decorations: CoverDecoration[];
  /** 編集画面だけ: 飾りをボタンとして描く */
  editing?: DecorationEditing;
  /** 一覧のリンクの中: 飾りを読み上げの名前に入れない */
  decorationsHidden?: boolean;
}) {
  return (
    <div className="cover-board cover-board--front">
      <CoverDecorationLayer decorations={decorations} label="表紙の飾り" hidden={decorationsHidden} {...(editing ? { editing } : {})} />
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

/**
 * 裏表紙。利用者の情報・日記の内容を置かない(027 FR-005)。板とリングは CSS だけで描く。
 * 038: 飾りだけを描く。ラベルがないので、板全体に飾りを置ける。editing を渡すと編集画面の板になる
 */
export function BackCover({ decorations, editing }: { decorations: CoverDecoration[]; editing?: DecorationEditing }) {
  return (
    <div className="cover-board cover-board--back">
      <CoverDecorationLayer decorations={decorations} label="裏表紙の飾り" {...(editing ? { editing } : {})} />
    </div>
  );
}
