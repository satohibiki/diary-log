// 新規の書きかけのキーを日付ごとに分けたため(003 FR-003)、新規の書きかけは日付ごとの関数で確かめる
import { beforeEach, describe, expect, it } from 'vitest';
import {
  clearAllDrafts,
  clearCoverDraft,
  clearDraft,
  clearDraftsOfDate,
  clearNewDraft,
  isEmptyDraft,
  listNewDraftDates,
  loadCoverDraft,
  loadDraft,
  loadNewDraft,
  migrateLegacyNewDraft,
  saveCoverDraft,
  saveDraft,
  saveNewDraft,
  type Draft,
} from '../src/lib/draft-store.ts';

beforeEach(async () => {
  await clearAllDrafts();
});

const text = (date: string, body = 'かきかけ'): Draft => ({ date, body, weather: '', image: null });

describe('draft store', () => {
  it('saves and restores a draft including the image', async () => {
    const image = new Blob(['img'], { type: 'image/png' });
    await saveNewDraft('alice', { date: '2026-11-07', body: 'かきかけ', weather: 'sunny', image });
    const draft = await loadNewDraft('alice', '2026-11-07');
    expect(draft).toMatchObject({ date: '2026-11-07', body: 'かきかけ', weather: 'sunny' });
    expect(draft?.image).toBeInstanceOf(Blob);
  });

  it('keeps drafts separate per user and per diary', async () => {
    await saveNewDraft('alice', text('2026-11-07', 'a'));
    await saveDraft('alice', '2026-11-01', { date: '2026-11-01', body: 'edit', weather: 'rainy', image: null });
    expect(await loadNewDraft('bobby', '2026-11-07')).toBeNull();
    expect((await loadDraft('alice', '2026-11-01'))?.body).toBe('edit');
  });

  it('keeps new drafts separate per date', async () => {
    await saveNewDraft('alice', text('2026-11-08', '8か'));
    await saveNewDraft('alice', text('2026-11-22', '22にち'));
    expect((await loadNewDraft('alice', '2026-11-22'))?.body).toBe('22にち');
    expect((await loadNewDraft('alice', '2026-11-08'))?.body).toBe('8か');
  });

  it('does not keep an empty new draft, and removes an earlier one', async () => {
    await saveNewDraft('alice', { date: '2026-11-22', body: '  \n', weather: '', image: null });
    expect(await loadNewDraft('alice', '2026-11-22')).toBeNull();
    await saveNewDraft('alice', text('2026-11-22'));
    await saveNewDraft('alice', { date: '2026-11-22', body: '', weather: '', image: null });
    expect(await loadNewDraft('alice', '2026-11-22')).toBeNull();
  });

  it('tells whether a draft is empty', () => {
    expect(isEmptyDraft({ date: '2026-11-22', body: ' \n\t', weather: '', image: null })).toBe(true);
    expect(isEmptyDraft({ date: '2026-11-22', body: 'a', weather: '', image: null })).toBe(false);
    expect(isEmptyDraft({ date: '2026-11-22', body: '', weather: 'sunny', image: null })).toBe(false);
    expect(isEmptyDraft({ date: '2026-11-22', body: '', weather: '', image: new Blob(['x']) })).toBe(false);
  });

  it('lists the dates of non-empty new drafts of the user, newest first', async () => {
    await saveNewDraft('alice', text('2026-11-15'));
    await saveNewDraft('alice', text('2026-11-08'));
    await saveNewDraft('alice', text('2026-11-22'));
    await saveNewDraft('bobby', text('2026-11-20'));
    await saveDraft('alice', '2026-11-01', text('2026-11-01'));
    await saveDraft('alice', 'new', text('2026-11-03'));
    expect(await listNewDraftDates('alice')).toEqual(['2026-11-22', '2026-11-15', '2026-11-08']);
  });

  it('clears a draft after saving', async () => {
    await saveNewDraft('alice', text('2026-11-15'));
    await saveNewDraft('alice', text('2026-11-22'));
    await clearNewDraft('alice', '2026-11-15');
    expect(await loadNewDraft('alice', '2026-11-15')).toBeNull();
    expect(await loadNewDraft('alice', '2026-11-22')).not.toBeNull();
    await saveDraft('alice', '2026-11-01', text('2026-11-01'));
    await clearDraft('alice', '2026-11-01');
    expect(await loadDraft('alice', '2026-11-01')).toBeNull();
  });

  it('clears every draft on logout', async () => {
    await saveNewDraft('alice', text('2026-11-07', 'a'));
    await saveNewDraft('bobby', text('2026-11-07', 'b'));
    await clearAllDrafts();
    expect(await loadNewDraft('alice', '2026-11-07')).toBeNull();
    expect(await loadNewDraft('bobby', '2026-11-07')).toBeNull();
  });
});

// 修正前の書きかけ(キー `<user>:new`)の移行(003 FR-008)。修正前と同じ saveDraft(user, 'new', …) で作る
describe('migrateLegacyNewDraft', () => {
  it('moves a non-empty legacy draft to the key of its date', async () => {
    const image = new Blob(['img'], { type: 'image/png' });
    await saveDraft('alice', 'new', { date: '2026-11-08', body: 'まえの', weather: 'cloudy', image });
    await migrateLegacyNewDraft('alice');
    const moved = await loadNewDraft('alice', '2026-11-08');
    expect(moved).toMatchObject({ date: '2026-11-08', body: 'まえの', weather: 'cloudy' });
    expect(moved?.image).toBeInstanceOf(Blob);
    expect(await loadDraft('alice', 'new')).toBeNull();
  });

  it('drops an empty legacy draft', async () => {
    await saveDraft('alice', 'new', { date: '2026-11-08', body: '', weather: '', image: null });
    await migrateLegacyNewDraft('alice');
    expect(await loadDraft('alice', 'new')).toBeNull();
    expect(await listNewDraftDates('alice')).toEqual([]);
    expect(await loadNewDraft('alice', '2026-11-08')).toBeNull();
  });

  it('keeps the existing new draft when both exist', async () => {
    await saveNewDraft('alice', text('2026-11-08', 'あたらしい'));
    await saveDraft('alice', 'new', text('2026-11-08', 'ふるい'));
    await migrateLegacyNewDraft('alice');
    expect((await loadNewDraft('alice', '2026-11-08'))?.body).toBe('あたらしい');
    expect(await loadDraft('alice', 'new')).toBeNull();
  });

  it('fails and keeps the legacy draft when its date is invalid', async () => {
    await saveDraft('alice', 'new', text('2026-02-30'));
    await expect(migrateLegacyNewDraft('alice')).rejects.toThrow();
    expect(await loadDraft('alice', 'new')).not.toBeNull();
  });

  it('does nothing without a legacy draft and leaves other users alone', async () => {
    await saveDraft('bobby', 'new', text('2026-11-08'));
    await migrateLegacyNewDraft('alice');
    expect(await listNewDraftDates('alice')).toEqual([]);
    expect(await loadDraft('bobby', 'new')).not.toBeNull();
  });
});

// 008: 書きかけに選んでいたスタイルを保持する(data-model.md の「書きかけ」、research.md §13)
describe('draft store with styles', () => {
  /** IndexedDB に値を直接書き込む(この機能の追加前の書きかけや、不正な値を作るため) */
  function putRaw(key: string, value: unknown): Promise<void> {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open('diary-drafts', 1);
      request.onsuccess = () => {
        const db = request.result;
        const tx = db.transaction('drafts', 'readwrite');
        tx.objectStore('drafts').put(value, key);
        tx.oncomplete = () => {
          db.close();
          resolve();
        };
        tx.onerror = () => {
          reject(tx.error ?? new Error('put failed'));
        };
      };
      request.onerror = () => {
        reject(request.error ?? new Error('open failed'));
      };
    });
  }

  it('keeps the style of new and edit drafts', async () => {
    await saveNewDraft('alice', { date: '2026-11-07', style: 'line', body: 'いち', weather: '', image: null });
    await saveDraft('alice', '2026-11-01', { date: '2026-11-01', style: 'text', body: 'ぶん', weather: 'rainy', image: null });
    expect(await loadNewDraft('alice', '2026-11-07')).toMatchObject({ style: 'line', body: 'いち' });
    expect(await loadDraft('alice', '2026-11-01')).toMatchObject({ style: 'text', body: 'ぶん' });
  });

  it('keeps the image while a style without images is selected', async () => {
    const image = new Blob(['img'], { type: 'image/png' });
    await saveNewDraft('alice', { date: '2026-11-07', style: 'text', body: 'ぶん', weather: 'sunny', image });
    const draft = await loadNewDraft('alice', '2026-11-07');
    expect(draft?.style).toBe('text');
    expect(draft?.image).toBeInstanceOf(Blob);
  });

  it('reads a draft saved before styles existed as a picture diary', async () => {
    await putRaw('alice:new:2026-11-07', { date: '2026-11-07', body: 'まえの', weather: 'sunny', image: null });
    expect(await loadNewDraft('alice', '2026-11-07')).toMatchObject({ style: 'picture', body: 'まえの' });
  });

  it('fails to load a draft with an unknown style and keeps it', async () => {
    await putRaw('alice:new:2026-11-07', { date: '2026-11-07', style: 'photo', body: 'のこす', weather: '', image: null });
    await expect(loadNewDraft('alice', '2026-11-07')).rejects.toThrow();
    await putRaw('alice:2026-11-01', { date: '2026-11-01', style: 'photo', body: 'のこす', weather: '', image: null });
    await expect(loadDraft('alice', '2026-11-01')).rejects.toThrow();
    expect(await listNewDraftDates('alice')).toEqual(['2026-11-07']);
  });

  it('does not keep a draft that only changed the style', async () => {
    await saveNewDraft('alice', { date: '2026-11-07', style: 'line', body: '', weather: '', image: null });
    expect(await listNewDraftDates('alice')).toEqual([]);
    expect(isEmptyDraft({ date: '2026-11-07', style: 'line', body: ' ', weather: '', image: null })).toBe(true);
  });

  it('reads a migrated legacy draft as a picture diary', async () => {
    await putRaw('alice:new', { date: '2026-11-08', body: 'まえの', weather: 'cloudy', image: null });
    await migrateLegacyNewDraft('alice');
    expect(await loadNewDraft('alice', '2026-11-08')).toMatchObject({ style: 'picture', body: 'まえの' });
  });
});


// 022: タグを書きかけに保持する(US1-9)
describe('draft store tags', () => {
  it('keeps the tags of a new draft and of an edit draft', async () => {
    await saveNewDraft('alice', { ...text('2026-11-07'), tags: ['旅行', 'Travel'] });
    await saveDraft('alice', '2026-11-01', { ...text('2026-11-01'), tags: ['家族'] });
    expect((await loadNewDraft('alice', '2026-11-07'))?.tags).toEqual(['旅行', 'Travel']);
    expect((await loadDraft('alice', '2026-11-01'))?.tags).toEqual(['家族']);
  });

  it('reads a draft saved before tags existed without tags, so it cannot be mistaken for "no tags" (US1, research.md §10)', async () => {
    await saveNewDraft('alice', { ...text('2026-11-07'), body: 'ふるい' });
    await saveDraft('alice', '2026-11-01', text('2026-11-01'));
    expect((await loadNewDraft('alice', '2026-11-07'))?.tags).toBeUndefined();
    expect((await loadDraft('alice', '2026-11-01'))?.tags).toBeUndefined();
  });

  it('keeps a draft that has only tags', async () => {
    await saveNewDraft('alice', { date: '2026-11-07', body: '', weather: '', image: null, tags: ['旅行'] });
    expect(await loadNewDraft('alice', '2026-11-07')).not.toBeNull();
    expect(await listNewDraftDates('alice')).toEqual(['2026-11-07']);
    expect(isEmptyDraft({ date: '2026-11-07', body: '', weather: '', image: null, tags: ['旅行'] })).toBe(false);
    expect(isEmptyDraft({ date: '2026-11-07', body: '', weather: '', image: null, tags: [] })).toBe(true);
  });
});

// 035 data-model.md §3: 表紙の編集の下書き(キー `<user>:cover`)
describe('cover draft (035)', () => {
  const decorations = [
    { kind: 'text' as const, text: '2027年の日記', x: 0.5, y: 0.3, size: 0.12 },
    { kind: 'emoji' as const, text: '🌸', x: 0.8, y: 0.15, size: 0.2 },
  ];

  it('saves, loads and clears a draft, keeping the order', async () => {
    expect(await loadCoverDraft('alice', 'front')).toBeNull();
    await saveCoverDraft('alice', 'front', decorations);
    expect(await loadCoverDraft('alice', 'front')).toEqual(decorations);
    await clearCoverDraft('alice', 'front');
    expect(await loadCoverDraft('alice', 'front')).toBeNull();
  });

  it('keeps an empty set too (a draft that removes every decoration)', async () => {
    await saveCoverDraft('alice', 'front', []);
    expect(await loadCoverDraft('alice', 'front')).toEqual([]);
  });

  it('is separate per user, and does not touch diary drafts', async () => {
    await saveCoverDraft('alice', 'front', decorations);
    await saveNewDraft('alice', text('2026-11-07', 'a'));
    expect(await loadCoverDraft('bobby', 'front')).toBeNull();
    expect((await loadNewDraft('alice', '2026-11-07'))?.body).toBe('a');
    await clearCoverDraft('alice', 'front');
    expect((await loadNewDraft('alice', '2026-11-07'))?.body).toBe('a');
  });

  it('does not appear in the list of new diary drafts', async () => {
    await saveCoverDraft('alice', 'front', decorations);
    await saveNewDraft('alice', text('2026-11-07'));
    expect(await listNewDraftDates('alice')).toEqual(['2026-11-07']);
  });

  it('is removed by clearAllDrafts (logout)', async () => {
    await saveCoverDraft('alice', 'front', decorations);
    await clearAllDrafts();
    expect(await loadCoverDraft('alice', 'front')).toBeNull();
  });

  it('throws on a stored value that breaks the rules, and does not delete it', async () => {
    const broken = [{ kind: 'text', text: 'ひみつ', x: 5, y: 0.5, size: 0.1 }];
    await saveDraft('alice', 'cover', broken as never);
    await expect(loadCoverDraft('alice', 'front')).rejects.toThrow();
    // 消えていない(同じ値で、もう一度読んでも失敗する)
    await expect(loadCoverDraft('alice', 'front')).rejects.toThrow();
  });
});

// 038 data-model.md §4: 面ごとの下書き。表紙のキー `<user>:cover` は 035 のまま、裏表紙は `<user>:back-cover`
describe('cover draft per side (038)', () => {
  const decorations = [{ kind: 'text' as const, text: 'おしまい', x: 0.5, y: 0.8, size: 0.12 }];
  const front = [{ kind: 'emoji' as const, text: '🌸', x: 0.8, y: 0.15, size: 0.2 }];

  it('writes the back cover to <user>:back-cover and keeps the front cover draft separate', async () => {
    await saveCoverDraft('alice', 'back', decorations);
    expect(await loadCoverDraft('alice', 'back')).toEqual(decorations);
    expect(await loadCoverDraft('alice', 'front')).toBeNull();
    await saveCoverDraft('alice', 'front', front);
    expect(await loadCoverDraft('alice', 'front')).toEqual(front);
    expect(await loadCoverDraft('alice', 'back')).toEqual(decorations);
  });

  it('keeps the front cover draft under the 035 key <user>:cover', async () => {
    await saveCoverDraft('alice', 'front', front);
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open('diary-drafts');
      req.onsuccess = () => {
        resolve(req.result);
      };
      req.onerror = () => {
        reject(req.error ?? new Error('open'));
      };
    });
    const keys = await new Promise<IDBValidKey[]>((resolve, reject) => {
      const req = db.transaction('drafts', 'readonly').objectStore('drafts').getAllKeys();
      req.onsuccess = () => {
        resolve(req.result);
      };
      req.onerror = () => {
        reject(req.error ?? new Error('keys'));
      };
    });
    db.close();
    expect(keys).toEqual(['alice:cover']);
  });

  it('clearCoverDraft clears only that side', async () => {
    await saveCoverDraft('alice', 'front', front);
    await saveCoverDraft('alice', 'back', decorations);
    await clearCoverDraft('alice', 'back');
    expect(await loadCoverDraft('alice', 'back')).toBeNull();
    expect(await loadCoverDraft('alice', 'front')).toEqual(front);
    await saveCoverDraft('alice', 'back', decorations);
    await clearCoverDraft('alice', 'front');
    expect(await loadCoverDraft('alice', 'front')).toBeNull();
    expect(await loadCoverDraft('alice', 'back')).toEqual(decorations);
  });

  it('throws a back-cover message on an invalid back draft, and does not delete it', async () => {
    await saveDraft('alice', 'back-cover', [{ kind: 'text', text: 'ひみつ', x: 5, y: 0.5, size: 0.1 }] as never);
    await expect(loadCoverDraft('alice', 'back')).rejects.toThrow('保存していない裏表紙の編集を読み込めませんでした');
    await expect(loadCoverDraft('alice', 'back')).rejects.toThrow('保存していない裏表紙の編集を読み込めませんでした');
  });

  it('keeps the front message on an invalid front draft', async () => {
    await saveDraft('alice', 'cover', [{ kind: 'text', text: 'ひみつ', x: 5, y: 0.5, size: 0.1 }] as never);
    await expect(loadCoverDraft('alice', 'front')).rejects.toThrow('保存していない表紙の編集を読み込めませんでした');
  });

  it('clearAllDrafts removes both sides, and neither appears in the new diary drafts', async () => {
    await saveCoverDraft('alice', 'front', front);
    await saveCoverDraft('alice', 'back', decorations);
    expect(await listNewDraftDates('alice')).toEqual([]);
    await clearAllDrafts();
    expect(await loadCoverDraft('alice', 'front')).toBeNull();
    expect(await loadCoverDraft('alice', 'back')).toBeNull();
  });
});

// 057: 下書き保存・公開に成功したとき、同じ日付の新規のキーと編集のキーの両方を消す(research.md §7)
describe('clearDraftsOfDate (057)', () => {
  it('clears both the new and the edit draft of the date, and only that date and user', async () => {
    await saveNewDraft('alice', text('2026-11-07', 'new'));
    await saveDraft('alice', '2026-11-07', { date: '2026-11-07', body: 'edit', weather: '', image: null });
    await saveNewDraft('alice', text('2026-11-06', 'other date'));
    await saveNewDraft('bobby', text('2026-11-07', 'other user'));
    await clearDraftsOfDate('alice', '2026-11-07');
    expect(await loadNewDraft('alice', '2026-11-07')).toBeNull();
    expect(await loadDraft('alice', '2026-11-07')).toBeNull();
    expect((await loadNewDraft('alice', '2026-11-06'))?.body).toBe('other date');
    expect((await loadNewDraft('bobby', '2026-11-07'))?.body).toBe('other user');
  });

  it('does nothing when there is no draft', async () => {
    await expect(clearDraftsOfDate('alice', '2026-11-07')).resolves.toBeUndefined();
  });
});
