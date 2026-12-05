// 006: 端末の共有機能(Web Share API)の判定と受け渡し(contracts/share-ui.md §2、§4)
import { afterEach, describe, expect, it, vi } from 'vitest';
import { UserFacingError } from '../src/lib/errors.ts';
import { canShareFiles, shareContent, UnsupportedShareError } from '../src/features/share/web-share.ts';

const jpeg = () => new File([new Uint8Array([0xff, 0xd8, 0xff, 0xd9])], 'diary-2026-11-07.jpg', { type: 'image/jpeg' });

function stubNavigator(share: unknown, canShare: unknown) {
  Object.defineProperty(navigator, 'share', { value: share, configurable: true });
  Object.defineProperty(navigator, 'canShare', { value: canShare, configurable: true });
}

afterEach(() => {
  Reflect.deleteProperty(navigator, 'share');
  Reflect.deleteProperty(navigator, 'canShare');
});

describe('canShareFiles', () => {
  it('is false when share or canShare is missing', () => {
    stubNavigator(undefined, vi.fn(() => true));
    expect(canShareFiles()).toBe(false);
    stubNavigator(vi.fn(), undefined);
    expect(canShareFiles()).toBe(false);
  });

  it('follows canShare({ files: [JPEG] })', () => {
    const canShare = vi.fn<(data: ShareData) => boolean>(() => false);
    stubNavigator(vi.fn(), canShare);
    expect(canShareFiles()).toBe(false);
    const arg = canShare.mock.calls[0]?.[0];
    expect(arg?.files?.[0]?.type).toBe('image/jpeg');
    stubNavigator(vi.fn(), vi.fn(() => true));
    expect(canShareFiles()).toBe(true);
  });
});

describe('shareContent', () => {
  it('passes only files for a page image (no title, url, or text)', async () => {
    const share = vi.fn<(data: ShareData) => Promise<void>>(() => Promise.resolve());
    stubNavigator(share, vi.fn(() => true));
    const file = jpeg();
    await expect(shareContent({ format: 'page', file })).resolves.toBe('shared');
    expect(share).toHaveBeenCalledTimes(1);
    const arg = share.mock.calls[0]?.[0];
    expect(Object.keys(arg ?? {})).toEqual(['files']);
    expect(arg?.files).toEqual([file]);
  });

  it('passes files and text for photo and text (no title or url)', async () => {
    const share = vi.fn<(data: ShareData) => Promise<void>>(() => Promise.resolve());
    stubNavigator(share, vi.fn(() => true));
    const file = jpeg();
    await shareContent({ format: 'photo-text', file, text: '2026年11月7日(土)\n天気: 晴れ\n\nほんぶん' });
    const arg = share.mock.calls[0]?.[0];
    expect(Object.keys(arg ?? {}).sort()).toEqual(['files', 'text']);
    expect(arg?.files).toEqual([file]);
    expect(arg?.text).toBe('2026年11月7日(土)\n天気: 晴れ\n\nほんぶん');
  });

  it('treats AbortError as a cancellation', async () => {
    stubNavigator(vi.fn(() => Promise.reject(new DOMException('', 'AbortError'))), vi.fn(() => true));
    await expect(shareContent({ format: 'page', file: jpeg() })).resolves.toBe('cancelled');
  });

  it.each([
    ['NotAllowedError', new DOMException('secret detail', 'NotAllowedError')],
    ['TypeError', new TypeError('secret detail')],
  ])('turns %s into a user-facing error without the original message', async (_name, error) => {
    stubNavigator(vi.fn(() => Promise.reject(error)), vi.fn(() => true));
    const result = shareContent({ format: 'page', file: jpeg() });
    await expect(result).rejects.toBeInstanceOf(UserFacingError);
    await expect(result).rejects.toThrow('共有できませんでした');
    await expect(result).rejects.not.toThrow('secret detail');
  });

  it('throws UnsupportedShareError without calling share when canShare rejects the content', async () => {
    const share = vi.fn(() => Promise.resolve());
    stubNavigator(share, vi.fn(() => false));
    const result = shareContent({ format: 'page', file: jpeg() });
    await expect(result).rejects.toBeInstanceOf(UnsupportedShareError);
    await expect(result).rejects.toThrow('この環境では共有できません');
    expect(share).not.toHaveBeenCalled();
  });

  it('calls share synchronously so the user activation is kept', () => {
    const share = vi.fn(() => Promise.resolve());
    stubNavigator(share, vi.fn(() => true));
    void shareContent({ format: 'page', file: jpeg() });
    expect(share).toHaveBeenCalledTimes(1);
  });
});

// 008: 画像のない日記の「テキスト」(contracts/editor-ui.md §5)
describe('shareContent text', () => {
  it('passes only the text (no files, title or url)', async () => {
    const share = vi.fn<(data: ShareData) => Promise<void>>(() => Promise.resolve());
    const canShare = vi.fn<(data: ShareData) => boolean>(() => true);
    stubNavigator(share, canShare);
    await expect(shareContent({ format: 'text', text: '2026年12月5日(土)\n\nいちぎょう' })).resolves.toBe('shared');
    expect(Object.keys(share.mock.calls[0]?.[0] ?? {})).toEqual(['text']);
    expect(canShare.mock.calls[0]?.[0]).toEqual({ text: '2026年12月5日(土)\n\nいちぎょう' });
  });

  it('throws UnsupportedShareError when the text cannot be shared', async () => {
    const share = vi.fn(() => Promise.resolve());
    stubNavigator(share, vi.fn(() => false));
    await expect(shareContent({ format: 'text', text: 'x' })).rejects.toBeInstanceOf(UnsupportedShareError);
    expect(share).not.toHaveBeenCalled();
  });
});

