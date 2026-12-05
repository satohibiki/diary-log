/** 表示専用の星マーク。お気に入りの日記にだけ表示し、操作を持たない。色に頼らず、記号と読み上げのラベルで伝える(FR-006) */
export function FavoriteStar({ favorite }: { favorite: boolean }) {
  if (!favorite) return null;
  return (
    <span className="favorite-star" role="img" aria-label="お気に入り">
      ★
    </span>
  );
}
