/**
 * 057: 下書きの日記の日付の横に置く「下書き」ラベル。文字と枠線で示し(色だけに頼らない)、読み上げにも含める。
 * 表示箇所(閲覧画面・一覧・ノート・下書きの続きの記入画面)はこの部品に統一する(憲章 VII)
 */
export function DraftLabel() {
  return <span className="draft-label">下書き</span>;
}
