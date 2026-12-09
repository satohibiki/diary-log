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
});
