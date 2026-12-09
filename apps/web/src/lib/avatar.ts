// 021: プロフィール画像の URL。パスの組み立てはここだけで定義する(憲章 VII)

/** プロフィール画像のパス。ハンドルは encodeURIComponent で包む */
export function avatarPath(handle: string): string {
  return `/api/v1/users/${encodeURIComponent(handle)}/avatar`;
}

// プロフィール画面は画像を変えた回数(0 から)を ?v= に使う。同じ URL にならないよう、離れた値から数える
let version = 1_000_000;

/**
 * 日記の読み込みごとに1つ採る番号。ブラウザは同じ文書の中で同じ URL の画像を使い回すため、
 * URL に付けて、変更前のアイコンが残らないようにする(FR-010、research.md §3)
 */
export function nextAvatarVersion(): number {
  version += 1;
  return version;
}
