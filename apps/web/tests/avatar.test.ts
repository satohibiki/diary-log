// 021: プロフィール画像の URL と読み込みの番号(contracts/ui.md「lib/avatar.ts」)
import { describe, expect, it } from 'vitest';
import { avatarPath, nextAvatarVersion } from '../src/lib/avatar.ts';

describe('avatarPath', () => {
  it('builds the path of the avatar on the same origin', () => {
    expect(avatarPath('bob')).toBe('/api/v1/users/bob/avatar');
  });

  it('keeps special characters inside the handle segment (T5)', () => {
    expect(avatarPath('../me?x=1#y')).toBe('/api/v1/users/..%2Fme%3Fx%3D1%23y/avatar');
  });
});

describe('nextAvatarVersion', () => {
  it('returns a positive integer that increases on every call', () => {
    const first = nextAvatarVersion();
    const second = nextAvatarVersion();
    expect(Number.isInteger(first)).toBe(true);
    expect(first).toBeGreaterThan(0);
    expect(second).toBeGreaterThan(first);
  });

  // プロフィール画面は 0 から数えた ?v= を使う。同じ URL になると、ブラウザが変更前の画像を使い回す
  it('does not collide with the small numbers of the profile screen (FR-010)', () => {
    expect(nextAvatarVersion()).toBeGreaterThan(1_000_000);
  });
});
