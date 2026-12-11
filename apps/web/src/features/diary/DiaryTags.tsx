// 日記に付いたタグの表示(022 contracts/ui.md)。0 個なら何も描画しない。文字として描画する(FR-020)
export function DiaryTags({ tags }: { tags: string[] }) {
  if (tags.length === 0) return null;
  return (
    <ul aria-label="タグ" className="diary-tags">
      {tags.map((tag) => (
        <li key={tag}>
          <span aria-hidden="true">#</span>
          {tag}
        </li>
      ))}
    </ul>
  );
}
