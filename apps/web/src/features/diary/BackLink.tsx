import { Link } from 'react-router';
import { ArrowLeftIcon } from '../../components/icons.tsx';
import { useDismissibleNames } from '../../components/use-dismissible-names.ts';

/**
 * 日記の「いいね」・コメント・みんなの日記のページの、戻るアイコンのリンク(046 FR-008〜FR-012)。
 * 見える文字を持たず、左向きの矢印だけを描く。名前(「日記に戻る」「この日の画面に戻る」)は読み上げ用の文字で持ち、
 * マウスやフォーカスで吹き出しに出す(Esc で消せる)。014・032・042 のアイコンのリンクと同じ考え方で、既存の `.icon-link` の大きさ・色・フォーカスを使う。
 * リンクのままなので、移動先・ブラウザーの戻る・新しいタブで開く操作は変わらない
 */
export function BackLink({ to, name }: { to: string; name: '日記に戻る' | 'この日の画面に戻る' }) {
  const nameHandlers = useDismissibleNames();
  return (
    <p className="back-link-row">
      <Link to={to} className="icon-link back-link" {...nameHandlers}>
        <ArrowLeftIcon />
        <span className="icon-link__name">{name}</span>
      </Link>
    </p>
  );
}

/**
 * 戻るアイコンと、その右の同じ行の見出し(h1)(055 FR-001・FR-004)。「いいね」・コメント・日付のみんなの日記の3つのページ(4か所)が使い、並べ方の規則は `.back-link-heading` の1か所にまとめる。
 * DOM の順序は 戻るリンク → h1 のまま(読み上げ・Tab の順を変えない。FR-006)。見出しは文字列で受け、テキストとしてだけ描く(脅威 T1)
 */
export function BackLinkHeading({ to, name, heading }: { to: string; name: '日記に戻る' | 'この日の画面に戻る'; heading: string }) {
  return (
    <div className="back-link-heading">
      <BackLink to={to} name={name} />
      <h1>{heading}</h1>
    </div>
  );
}
