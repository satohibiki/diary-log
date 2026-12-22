// 006・008: 端末の共有機能(navigator.share)を記録用のスタブに置き換え、渡された内容と共有画像を検査する
import { expect, type Page } from '@playwright/test';

export type RecordedShare = { keys: string[]; files: { name: string; type: string; base64: string }[]; text: string | undefined };

declare global {
  interface Window {
    __shares: RecordedShare[];
    __canvasText: string[];
    __drawImageCount: number;
    /** 040: fillRect が呼ばれたときの fillStyle(付箋の地の色の確認用) */
    __canvasFills: string[];
  }
}

/** navigator.share と canShare を記録用のスタブにし、Canvas に描いた文字と画像の数を記録する */
export async function stubShare(page: Page, options: { canShare?: boolean; shareError?: string } = {}): Promise<void> {
  await page.addInitScript(({ canShare, shareError }) => {
    window.__shares = [];
    window.__canvasText = [];
    window.__drawImageCount = 0;
    window.__canvasFills = [];
    const toBase64 = (bytes: Uint8Array) => {
      let binary = '';
      for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      return btoa(binary);
    };
    Object.defineProperty(navigator, 'share', {
      configurable: true,
      value: async (data: ShareData) => {
        const files = await Promise.all(
          (data.files ?? []).map(async (f) => ({ name: f.name, type: f.type, base64: toBase64(new Uint8Array(await f.arrayBuffer())) })),
        );
        window.__shares.push({ keys: Object.keys(data), files, text: data.text });
        if (shareError) throw new DOMException('', shareError);
      },
    });
    if (canShare === false) {
      Reflect.deleteProperty(Navigator.prototype, 'canShare');
    } else {
      Object.defineProperty(navigator, 'canShare', { configurable: true, value: () => true });
    }
    const proto = CanvasRenderingContext2D.prototype;
    const record = (name: 'fillText' | 'drawImage' | 'fillRect', onCall: (args: unknown[], self: CanvasRenderingContext2D) => void) => {
      const original = Reflect.get(proto, name) as (...args: unknown[]) => unknown;
      Object.defineProperty(proto, name, {
        configurable: true,
        writable: true,
        value(this: CanvasRenderingContext2D, ...args: unknown[]) {
          onCall(args, this);
          return Reflect.apply(original, this, args);
        },
      });
    };
    record('fillText', (args) => {
      window.__canvasText.push(String(args[0]));
    });
    record('fillRect', (_args, self) => {
      window.__canvasFills.push(typeof self.fillStyle === 'string' ? self.fillStyle : '');
    });
    record('drawImage', () => {
      window.__drawImageCount += 1;
    });
  }, options);
}

export const shares = (page: Page) => page.evaluate(() => window.__shares);

/**
 * JPEG のセグメントを画像のデータ(SOS)の手前まで読み、埋め込み情報のセグメントと寸法を返す。
 * APP0(JFIF)と ICC_PROFILE の APP2(色情報)以外の APPn と COM を埋め込み情報として数える(FR-009、T028)
 */
export function readJpeg(bytes: Buffer): { metadata: string[]; width: number; height: number } {
  expect(bytes.readUInt16BE(0)).toBe(0xffd8);
  let offset = 2;
  const metadata: string[] = [];
  let size: { width: number; height: number } | null = null;
  while (offset < bytes.length) {
    const marker = bytes.readUInt16BE(offset);
    if (marker === 0xffda) break;
    const length = bytes.readUInt16BE(offset + 2);
    const icc = marker === 0xffe2 && bytes.toString('latin1', offset + 4, offset + 16) === 'ICC_PROFILE\0';
    if ((marker > 0xffe0 && marker <= 0xffef && !icc) || marker === 0xfffe) metadata.push(marker.toString(16));
    if (marker >= 0xffc0 && marker <= 0xffc2) {
      size = { height: bytes.readUInt16BE(offset + 5), width: bytes.readUInt16BE(offset + 7) };
    }
    offset += 2 + length;
  }
  if (!size) throw new Error('JPEG の SOF が見つかりません');
  return { metadata, ...size };
}
