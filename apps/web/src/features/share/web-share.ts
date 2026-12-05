// 006: 端末の共有機能(Web Share API)への受け渡し。サービスは共有先と通信しない(FR-001、FR-012、ADR-0010)
import { UserFacingError } from '../../lib/errors.ts';

/** 共有用の内容。ブラウザのメモリ上だけに存在し、どこにも保存しない(FR-014、data-model.md) */
export type ShareContent =
  /** 1枚の画像(006 US1) */
  | { format: 'page'; file: File }
  /** 画像とテキスト(006 US2)。絵日記のみ */
  | { format: 'photo-text'; file: File; text: string }
  /** 008: テキスト。画像のない日記のみで、ファイルを渡さない */
  | { format: 'text'; text: string };

export type ShareFormat = ShareContent['format'];

export const UNSUPPORTED_SHARE_MESSAGE = 'この環境では共有できません';
const SHARE_FAILED_MESSAGE = '共有できませんでした';

/** 共有機能に対応していない環境。ダウンロードなどの代わりの手段は示さない(FR-011) */
export class UnsupportedShareError extends UserFacingError {
  override name = 'UnsupportedShareError';
  constructor() {
    super(UNSUPPORTED_SHARE_MESSAGE);
  }
}

// 判定用の最小の JPEG(SOI と EOI)。canShare は種類だけを見るため、中身は描画しない
const PROBE_JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);

/** 画像のファイルを端末の共有機能へ渡せるか(contracts/share-ui.md §2) */
export function canShareFiles(): boolean {
  if (typeof navigator.share !== 'function' || typeof navigator.canShare !== 'function') return false;
  const probe = new File([PROBE_JPEG], 'probe.jpg', { type: 'image/jpeg' });
  return navigator.canShare({ files: [probe] });
}

/**
 * 端末の共有機能を開く。title と url は渡さない(FR-008)。
 * 利用者の操作の直後でないと拒否されるため、navigator.share の前に await を置かない(research.md §6)
 */
export async function shareContent(content: ShareContent): Promise<'shared' | 'cancelled'> {
  const data: ShareData =
    content.format === 'photo-text'
      ? { files: [content.file], text: content.text }
      : content.format === 'text'
        ? { text: content.text }
        : { files: [content.file] };
  if (!navigator.canShare(data)) throw new UnsupportedShareError();
  try {
    await navigator.share(data);
    return 'shared';
  } catch (error) {
    // 共有画面を閉じたのは利用者の取り消しで、失敗ではない(FR-019)
    if (error instanceof DOMException && error.name === 'AbortError') return 'cancelled';
    // 元の例外の内容は表示にもログにも出さない(FR-016、FR-018)
    throw new UserFacingError(SHARE_FAILED_MESSAGE);
  }
}
