// 日記に付いたタグの表示(022 contracts/ui.md)。0 個なら何も描画しない。文字として描画する(FR-020)。
// 037: 付箋の見た目。色の番号だけを data-color に出す(色は styles.css。タグの文字を属性・CSS に入れない)。
// タグは検索へのボタンで、押すと、そのタグを検索画面へ渡して /search へ移る。リンクにしない(URL にタグを載せないため。research.md §6)
import { useNavigate } from 'react-router';
import { tagColor } from '../../lib/tag-color.ts';
import { setPendingTag } from '../search/pending-tag.ts';

function TagList({ tags }: { tags: string[] }) {
  const navigate = useNavigate();
  return (
    <ul aria-label="タグ" className="diary-tags">
      {tags.map((tag) => (
        <li key={tag}>
          <button
            type="button"
            className="sticky-note"
            data-color={String(tagColor(tag))}
            aria-label={`${tag} のタグで検索`}
            onClick={() => {
              setPendingTag(tag);
              void navigate('/search');
            }}
          >
            <span aria-hidden="true">#</span>
            <span aria-hidden="true">{tag}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

export function DiaryTags({ tags }: { tags: string[] }) {
  if (tags.length === 0) return null;
  return <TagList tags={tags} />;
}
