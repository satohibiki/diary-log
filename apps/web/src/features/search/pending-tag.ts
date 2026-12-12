// 日記に表示されたタグを選んだとき、検索画面へ渡すタグ。モジュール内の変数だけに持ち、1回読むと消える。
// URL・history.state・Web Storage・IndexedDB には入れない(022 research.md §6、FR-019)
let pending: string | null = null;

export function setPendingTag(tag: string): void {
  pending = tag;
}

/** 渡されたタグを取り出す。取り出すと消えるため、戻る・再読み込みでは再検索しない */
export function takePendingTag(): string | null {
  const tag = pending;
  pending = null;
  return tag;
}
