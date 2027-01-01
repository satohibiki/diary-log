import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ClipboardEvent, type KeyboardEvent, type ReactNode } from 'react';
import { Link } from 'react-router';
import {
  graphemeLength,
  hasLineBreak,
  IMAGE_MAX_BYTES,
  isEmptyDraftInput,
  STYLE_RULES,
  WEATHERS,
  type Diary,
  type DiaryStyle,
  type DraftDates,
  type Weather,
} from '@diary/shared';
import { DiaryPage } from '../../components/DiaryPage.tsx';
import { ErrorMessage } from '../../components/ErrorMessage.tsx';
import { useMe } from '../../components/RequireAuth.tsx';
import { api, ApiError } from '../../lib/api-client.ts';
import { formatDiaryDay, formatJapaneseDate, todayLocal } from '../../lib/dates.ts';
import {
  clearDraftsOfDate,
  clearNewDraft,
  isEmptyDraft,
  type Draft,
  listNewDraftDates,
  loadDraft,
  loadNewDraft,
  migrateLegacyNewDraft,
  saveDraft,
  saveNewDraft,
} from '../../lib/draft-store.ts';
import { UserFacingError } from '../../lib/errors.ts';
import { ruledHeight } from '../../lib/ruled-lines.ts';
import { STYLE_LABELS } from '../../lib/styles.ts';
import { WEATHER_LABELS } from '../../lib/weather.ts';
import { useOwnTags } from '../../lib/own-tags.ts';
import { DraftLabel } from './DraftLabel.tsx';
import { StyleTabs, styleTabId } from './StyleTabs.tsx';
import { TagInput, tagErrorText, type TagInputHandle } from './TagInput.tsx';
import { useVoiceInput } from './voice/use-voice-input.ts';
import { VoiceInputButton } from './voice/VoiceInputButton.tsx';

const DRAFT_DELAY_MS = 500;

/**
 * 部品が外れるときの書きかけの書き込み。次に開く部品は、書きかけを読む前にこれを待つ。
 * めくって離れた直後に記入画面・編集画面・今日のページを開いても、書いた内容を読めるようにする(FR-009、FR-012)
 */
let pendingFlush: Promise<unknown> = Promise.resolve();
const PANEL_ID = 'diary-style-panel';
const TAGS_NOTICE_ID = 'diary-tags-notice';

/** 1行日記に入れる文字列から改行を除く(貼り付け・ドロップ。Edge Cases) */
const stripLineBreaks = (value: string) => value.replace(/\r\n|\r|\n/g, '');

export type DiaryFormTarget =
  | { kind: 'new'; date: string; fixedDate: boolean }
  | { kind: 'edit'; date: string };

export type DiaryFormProps = {
  target: DiaryFormTarget;
  heading: ReactNode;
  /** 保存に成功し、書きかけを消したあとに呼ぶ。draft は下書き保存のときだけ true(公開のときは渡さない。057) */
  onSaved: (date: string, draft?: boolean) => void | Promise<void>;
  /** 部品が外れたあとの書きかけの保存の失敗(外れる前の失敗は部品の中に表示する) */
  onDraftError?: (error: unknown) => void;
  /** 部品が外れたあとに届いた保存の失敗(外れる前の失敗は部品の中に表示する) */
  onSaveError?: (error: unknown) => void;
  /** 保存の要求を始めた・終えたとき(ノートが、保存中は今日のページへ戻っても入力させないために使う。029 監査 L4) */
  onSavingChange?: (saving: boolean) => void;
};

/**
 * 絵日記の入力・検証・保存・書きかけの部品。記入画面・編集画面・ノートの今日のページが共有する(029 research.md §3)
 * target を変えるときは key で作り直す
 */
export function DiaryForm({ target, heading, onSaved, onDraftError, onSaveError, onSavingChange }: DiaryFormProps) {
  const me = useMe();
  const editing = target.kind === 'edit';
  const fixedDate = target.kind === 'new' && target.fixedDate;
  const slot = target.kind === 'edit' ? target.date : 'new';
  const today = todayLocal();

  // 開く日付は呼び出し側が決め、書きかけの日付で置き換えない(003 FR-001、FR-002)
  const [initialDate] = useState(() => target.date);
  const [date, setDate] = useState(initialDate);
  // 008: 選ばれているスタイル。タブの切り替えは style だけを変え、文章・天気・画像に触れない(FR-004)
  const [style, setStyle] = useState<DiaryStyle>('picture');
  const [body, setBody] = useState('');
  const [weather, setWeather] = useState<Weather | ''>('');
  const [image, setImage] = useState<Blob | null>(null);
  // 022: 確定したタグ。入力欄に残っている文字は、保存のときに TagInput が確定する
  const [tags, setTags] = useState<string[]>([]);
  const [tagError, setTagError] = useState<string | null>(null);
  const tagHandleRef = useRef<TagInputHandle | null>(null);
  const { tags: ownTags, failed: ownTagsFailed } = useOwnTags();
  // 編集時の保存済みの画像。ほかのタブを選んでも保持し、絵日記に戻すと表示する(US5-5)
  const [existingImageUrl, setExistingImageUrl] = useState<string | null>(null);
  // 編集時の保存済みのスタイル。画像の削除の確認の要否に使う(FR-015a)
  const [savedStyle, setSavedStyle] = useState<DiaryStyle | null>(null);
  // 057: この日付の日記が、サーバーに下書きとしてある(続きから書いている・下書き保存した)。保存は PUT になり、日付は変えられない
  const [serverDraft, setServerDraft] = useState(false);
  // 057: サーバーにある下書きの日付(GET /me/drafts)。「書く」の案内に使う
  const [serverDraftDates, setServerDraftDates] = useState<string[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [saving, setSaving] = useState(false);
  // 新規の書きかけがある日付(003 FR-006)。表示では画面の日付を除く
  const [draftDates, setDraftDates] = useState<string[]>([]);
  // 057: 書きかけと下書きを合わせた案内の日付。同じ日付は1つにまとめ、新しい順。画面の日付は除く
  const noticeDates = [...new Set([...draftDates, ...serverDraftDates])].filter((d) => d !== date).sort().reverse();
  // 057: 保存済みの日記がある(編集画面、または下書きの続き)。保存は PUT で、保存済みの画像・スタイルを引き継ぐ
  const persisted = editing || serverDraft;

  // 書きかけは、利用者が入力を変えてから書く。開いただけ・めくって表示しただけでは、読み込んだ日記を端末に書かない(029 research.md §4)
  const dirtyRef = useRef(false);
  // 保存に成功したあとは書きかけを書かない
  const savedRef = useRef(false);
  const unmountedRef = useRef(false);
  // 書きかけの書き込みを順番に行うための鎖。末尾は失敗しない。保存の成功で書きかけを消す前に待つ(029 research.md §5)
  const queueRef = useRef<Promise<void>>(Promise.resolve());
  // 外れたあとに使う、最新の入力と呼び出し側の関数
  const latestRef = useRef({ date, style, body, weather, image, tags });
  const callbacksRef = useRef({ onSaved, onDraftError, onSaveError, onSavingChange });
  useLayoutEffect(() => {
    latestRef.current = { date, style, body, weather, image, tags };
    callbacksRef.current = { onSaved, onDraftError, onSaveError, onSavingChange };
  });

  /** 書きかけを書く。書き込みは順番に行い、保存に成功したあとの分は書かない */
  const writeDraft = useCallback(
    (values: Draft) => {
      const run = queueRef.current.then(async () => {
        if (savedRef.current) return;
        if (editing) {
          await saveDraft(me.handle, slot, values);
          return;
        }
        await saveNewDraft(me.handle, values);
        if (!unmountedRef.current) setDraftDates(await listNewDraftDates(me.handle));
      });
      queueRef.current = run.catch(() => undefined);
      return run;
    },
    [editing, me.handle, slot],
  );
  const touched = () => {
    dirtyRef.current = true;
    // 保存のあとに入力を変えたら、また書きかけを書く
    savedRef.current = false;
  };
  // 入力を変えたことを記録してから反映する(029 research.md §4)
  const updateStyle = (next: DiaryStyle) => {
    // 051: スタイルのタブを切り替えるときは、聞き取りを止める(文章欄の持ち主が変わるため)
    voice.cancel();
    touched();
    setStyle(next);
  };
  const updateBody = (next: string) => {
    touched();
    setBody(next);
  };
  const updateWeather = (next: Weather | '') => {
    touched();
    setWeather(next);
  };
  const updateImage = (next: Blob | null) => {
    touched();
    setImage(next);
  };
  const updateTags = (next: string[]) => {
    touched();
    setTags(next);
  };

  // 部品が外れるとき、未保存の入力を、0.5秒を待たずに書く。失敗は呼び出し側へ伝える(029 research.md §5)
  useEffect(() => {
    unmountedRef.current = false;
    return () => {
      unmountedRef.current = true;
      if (!dirtyRef.current || savedRef.current) return;
      const flushed = writeDraft(latestRef.current).catch((e: unknown) => {
        callbacksRef.current.onDraftError?.(e);
      });
      pendingFlush = Promise.allSettled([pendingFlush, flushed]);
    };
  }, [writeDraft]);

  // 下書き、または編集する絵日記を読み込む。新規では開いた日付の書きかけだけを戻す(003 FR-003)
  useEffect(() => {
    const state = { active: true };
    (async () => {
      await pendingFlush;
      if (!editing) await migrateLegacyNewDraft(me.handle);
      // 057: 新規の画面は、サーバーの下書きの日付を読む。開いた日付に下書きがあれば、その続きとして開く
      // 失敗は画面に示すが、この端末の書きかけの復元は妨げない(憲章 VIII: 黙って捨てない)
      let serverDates: string[] = [];
      if (!editing) {
        try {
          serverDates = (await api<DraftDates>('/me/drafts')).dates;
        } catch (e) {
          if (state.active) setError(e);
        }
      }
      const continuing = !editing && serverDates.includes(initialDate);
      const local = editing ? await loadDraft(me.handle, slot) : await loadNewDraft(me.handle, initialDate);
      // 下書きの続きで、新規のキーに書きかけがなければ、編集のキーの書きかけを使う
      const draft = local ?? (continuing ? await loadDraft(me.handle, initialDate) : null);
      if (!editing) {
        const dates = await listNewDraftDates(me.handle);
        if (state.active) {
          setDraftDates(dates);
          setServerDraftDates(serverDates);
        }
      }
      if (editing || continuing) {
        const diary = await api<Diary>(`/users/${me.handle}/diaries/${editing ? slot : initialDate}`);
        if (!state.active) return;
        setServerDraft(diary.draft);
        setExistingImageUrl(diary.imageUrl);
        setSavedStyle(diary.style);
        // 保存されたスタイルのタブで開く。書きかけがあれば下で書きかけのスタイルに置き換える(FR-015)
        setStyle(diary.style);
        setBody(diary.body);
        setWeather(diary.weather ?? '');
        setTags(diary.tags);
      }
      if (draft && state.active) {
        // 書きかけのスタイルで開く(FR-002)
        setStyle(draft.style);
        setBody(draft.body);
        setWeather(draft.weather as Weather | '');
        setImage(draft.image);
        // tags を持たない書きかけ(022 より前)では、保存済みのタグをそのまま残す
        if (draft.tags !== undefined) setTags(draft.tags);
      }
    })()
      .catch((e: unknown) => {
        if (state.active) setError(e);
      })
      .finally(() => {
        if (state.active) setLoaded(true);
      });
    return () => {
      state.active = false;
    };
  }, [me.handle, slot, editing, initialDate]);

  // 入力の500ms後に下書きを保存する(入力があったときだけ)
  useEffect(() => {
    if (!loaded || !dirtyRef.current) return;
    const timer = setTimeout(() => {
      writeDraft({ date, style, body, weather, image, tags }).catch((e: unknown) => {
        setError(e);
      });
    }, DRAFT_DELAY_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [loaded, writeDraft, date, style, body, weather, image, tags]);

  const preview = useMemo(() => (image ? URL.createObjectURL(image) : null), [image]);
  useEffect(
    () => () => {
      if (preview) URL.revokeObjectURL(preview);
    },
    [preview],
  );

  const rules = STYLE_RULES[style];
  const remaining = rules.bodyMax - graphemeLength(body);
  const lineBreakInLine = !rules.lineBreaks && hasLineBreak(body);

  // 文章欄の高さを、文章が収まる罫線の行数に合わせる(最小8行。002 FR-009)
  const bodyRef = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const el = bodyRef.current;
    if (!el) return;
    const fit = () => {
      try {
        el.style.height = '0px';
        const gap = parseFloat(getComputedStyle(el).lineHeight);
        el.style.height = `${String(ruledHeight(el.scrollHeight, gap, style === 'line' ? 1 : undefined))}px`;
      } catch (e) {
        el.style.height = '';
        setError(e);
      }
    };
    fit();
    window.addEventListener('resize', fit);
    return () => {
      window.removeEventListener('resize', fit);
    };
  }, [body, loaded, style]);

  // 1行日記では改行の入力を止め、貼り付け・ドロップの改行は除く(research.md §9)
  useEffect(() => {
    const el = bodyRef.current;
    if (!el || style !== 'line') return;
    const onBeforeInput = (event: InputEvent) => {
      if (event.inputType === 'insertLineBreak' || event.inputType === 'insertParagraph') event.preventDefault();
      if (event.inputType === 'insertFromDrop' && event.dataTransfer && hasLineBreak(event.dataTransfer.getData('text/plain'))) {
        event.preventDefault();
        insertText(el, stripLineBreaks(event.dataTransfer.getData('text/plain')));
      }
    };
    el.addEventListener('beforeinput', onBeforeInput);
    return () => {
      el.removeEventListener('beforeinput', onBeforeInput);
    };
  }, [style, loaded]);

  /** 選択範囲を text で置き換え、文章の状態に反映する */
  const insertText = (el: HTMLTextAreaElement, text: string) => {
    const start = el.selectionStart;
    const end = el.selectionEnd;
    const next = el.value.slice(0, start) + text + el.value.slice(end);
    updateBody(next);
    requestAnimationFrame(() => {
      el.setSelectionRange(start + text.length, start + text.length);
    });
  };

  // 051: 文字にした結果を、カーソルの位置(選択があれば置き換え)に入れる。改行は除き、上限は切り詰めない(FR-004・FR-005)
  const voice = useVoiceInput({
    onText: (text) => {
      const el = bodyRef.current;
      if (el) insertText(el, stripLineBreaks(text));
    },
  });

  const onBodyKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    // Enter では改行も送信もしない。変換の確定(IME)の Enter は止めない
    if (style === 'line' && event.key === 'Enter' && !event.nativeEvent.isComposing) event.preventDefault();
  };

  const onBodyPaste = (event: ClipboardEvent<HTMLTextAreaElement>) => {
    if (style !== 'line') return;
    const text = event.clipboardData.getData('text/plain');
    if (!hasLineBreak(text)) return;
    event.preventDefault();
    insertText(event.currentTarget, stripLineBreaks(text));
  };

  // 日付を変えたら、書きかけを変更後の日付へ移す。変更後の日付の書きかけを置き換える前に確かめる(003 FR-005)
  const changeDate = async (next: string) => {
    if (persisted || fixedDate) return;
    const existing = await loadNewDraft(me.handle, next);
    if (existing && !isEmptyDraft(existing)) {
      if (!window.confirm(`${formatJapaneseDate(next)}の書きかけを、いま書いている内容で置き換えますか?`)) return;
    }
    const previous = date;
    // 変更後の日付へ書きかけを書き、成功してから変更前の日付の書きかけを消す。途中で失敗しても、どちらかに必ず残る(監査 H1)
    touched();
    await writeDraft({ ...latestRef.current, date: next });
    setDate(next);
    await clearNewDraft(me.handle, previous);
    setDraftDates(await listNewDraftDates(me.handle));
  };

  /** asDraft が true のとき「下書き保存」: 下書きの規則で確かめ、draft='true' を送る(057) */
  const submit = async (asDraft: boolean) => {
    // 051: 保存の操作では、聞き取りを止めて捨てる。保存はその時点の文章欄で行う
    voice.cancel();
    // 入力欄に残っているタグを確定する。確定できない(20文字を超えるなど)ときは、切り詰めずに保存しない(FR-005)
    const committed = tagHandleRef.current?.commit() ?? { tags };
    if ('error' in committed) return;
    const savedTags = committed.tags;
    setTagError(null);
    // 保存時の判定(data-model.md の「保存時の判定」)。下書きは必須項目で止めず、何も入力がないときだけ止める(FR-006)
    if (asDraft) {
      const hasImage = style === 'picture' && (image !== null || (persisted && existingImageUrl !== null));
      if (isEmptyDraftInput({ hasImage, body, weather: weather === '' ? undefined : weather, tags: savedTags })) {
        setError(new UserFacingError('何も入力されていないため、下書き保存できません'));
        return;
      }
    } else {
      const missing: string[] = [];
      if (style === 'picture' && !image && !(persisted && existingImageUrl)) missing.push('絵(画像)');
      if (body.trim() === '') missing.push('文章');
      if (rules.weather === 'required' && weather === '') missing.push('天気');
      if (missing.length > 0) {
        setError(new UserFacingError(`次の項目を入力してください: ${missing.join('、')}`));
        return;
      }
    }
    if (lineBreakInLine) {
      setError(new UserFacingError('1行日記では改行を使えません'));
      return;
    }
    if (remaining < 0) {
      setError(new UserFacingError(`文章は${String(rules.bodyMax)}文字までです(${String(-remaining)}文字多い)`));
      return;
    }
    if (date > today) {
      setError(new UserFacingError('未来の日付は選べません'));
      return;
    }
    // 保存済みの絵日記を画像のないスタイルで保存するときは、画像の削除を確かめる(FR-015a、US5-2〜US5-4)
    const discardImage = persisted && savedStyle === 'picture' && style !== 'picture';
    if (
      discardImage &&
      !window.confirm(
        `${STYLE_LABELS[style]}として保存すると、この日の絵(画像)が削除されます。削除した絵は元に戻せません。保存しますか?`,
      )
    ) {
      return;
    }
    // 選んでいるスタイルで使う項目だけを送る(FR-005)
    const form = new FormData();
    form.set('style', style);
    form.set('body', body);
    if (weather !== '') form.set('weather', weather);
    if (style === 'picture' && image) form.set('image', image, 'image');
    if (!persisted) form.set('date', date);
    if (discardImage) form.set('discardImage', 'true');
    if (asDraft) form.set('draft', 'true');
    // 編集では、すべて外したことを伝えるため、0 個でも送る。省略すると保存済みのタグが残る(contracts/api.md)
    if (persisted || savedTags.length > 0) form.set('tags', JSON.stringify(savedTags));
    setSaving(true);
    callbacksRef.current.onSavingChange?.(true);
    setError(null);
    try {
      const saved = await (persisted
        ? api<Diary>(`/me/diaries/${editing ? slot : date}`, { method: 'PUT', form })
        : api<Diary>('/me/diaries', { method: 'POST', form }));
      // 057: 保存した状態を、この部品の中の以後の保存に反映する(下書き保存のあとは PUT で続きを書く)
      setServerDraft(saved.draft);
      setExistingImageUrl(saved.imageUrl);
      setSavedStyle(saved.style);
      savedRef.current = true;
      dirtyRef.current = false;
      // 外れるときの書きかけの書き込みを待ってから消す(古い書きかけを残さない。監査 M1)
      await queueRef.current;
      // 057: 新規・編集の両方のキーを消す(下書き保存・公開のどちらでも。同じ日付の古い書きかけを残さない)
      await clearDraftsOfDate(me.handle, date);
      await (asDraft ? callbacksRef.current.onSaved(date, true) : callbacksRef.current.onSaved(date));
    } catch (e) {
      // 部品が外れたあとの失敗は、表示する場所がないため呼び出し側へ渡す(憲章 VIII)
      if (unmountedRef.current) callbacksRef.current.onSaveError?.(e);
      // タグの検証エラー(422)は、タグ欄に示す。入力は残す
      const tagCode = e instanceof ApiError ? e.problem.errors?.find((f) => f.field === 'tags')?.code : undefined;
      if (tagCode !== undefined) setTagError(tagErrorText(tagCode));
      setError(e);
    } finally {
      setSaving(false);
      callbacksRef.current.onSavingChange?.(false);
    }
  };

  const exists = error instanceof ApiError && error.problem.type === 'diary-exists';

  return (
    <form
      className="diary-editor"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void submit(false);
      }}
    >
      {heading}
      {!editing && noticeDates.length > 0 && (
        <nav aria-label="書きかけ・下書きの絵日記" className="draft-notice">
          <p>書きかけ・下書きの絵日記があります</p>
          <ul>
            {noticeDates.map((d) => (
              <li key={d}>
                <Link to={`/diaries/new?date=${d}`}>
                  {formatJapaneseDate(d)}
                  {serverDraftDates.includes(d) && '(下書き)'}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      )}
      <StyleTabs value={style} panelId={PANEL_ID} onChange={updateStyle} />
      <div role="tabpanel" id={PANEL_ID} aria-labelledby={styleTabId(style)}>
        <DiaryPage
          heading={
            <div className="diary-page__year-row">
              <p className="diary-page__year">{date.slice(0, 4)}年</p>
              {/* 058: 下書きの続き・下書きの編集のときだけ、年の行の右端に示す(058 FR-001・FR-002) */}
              {serverDraft && <DraftLabel />}
            </div>
          }
          {...(style === 'line' ? { variant: 'line' as const } : {})}
          picture={
            style !== 'picture' ? undefined : <>
              {(preview ?? existingImageUrl) ? (
                <img src={preview ?? existingImageUrl ?? ''} alt="選んだ絵" />
              ) : (
                <p className="diary-page__placeholder">絵を選んでください</p>
              )}
              <div className="diary-page__picture-input">
                <label htmlFor="diary-image">絵(画像)</label>
                <input
                  id="diary-image"
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    if (file.size > IMAGE_MAX_BYTES) {
                      setError(new UserFacingError('画像は10MB までです'));
                      e.target.value = '';
                      return;
                    }
                    updateImage(file);
                  }}
                />
              </div>
            </>
          }
          day={
            <>
              <label htmlFor="diary-date" className="visually-hidden">
                日付
              </label>
              <span aria-hidden="true">{formatDiaryDay(date)}</span>
              <input
                id="diary-date"
                type="date"
                required
                max={today}
                value={date}
                disabled={persisted || fixedDate}
                onClick={(e) => {
                  // 欄のどこを押しても日付の選択を開く(キーボードでは入力欄をそのまま操作できる)
                  e.currentTarget.showPicker();
                }}
                onChange={(e) => {
                  changeDate(e.target.value).catch((err: unknown) => {
                    setError(err);
                  });
                }}
              />
            </>
          }
          weather={
            <fieldset>
              <legend>天気</legend>
              {/* 1行日記では天気は任意。選んだ天気を外せるよう「なし」を出す(research.md §10) */}
              {rules.weather === 'optional' && (
                <label>
                  <input
                    type="radio"
                    name="weather"
                    value=""
                    checked={weather === ''}
                    onChange={() => {
                      updateWeather('');
                    }}
                  />
                  なし
                </label>
              )}
              {WEATHERS.map((w) => (
                <label key={w}>
                  <input
                    type="radio"
                    name="weather"
                    value={w}
                    checked={weather === w}
                    onChange={() => {
                      updateWeather(w);
                    }}
                  />
                  {WEATHER_LABELS[w]}
                </label>
              ))}
            </fieldset>
          }
          body={
            <>
              <label htmlFor="diary-body" className="visually-hidden">
                文章
              </label>
              <textarea
                id="diary-body"
                ref={bodyRef}
                className="ruled-text"
                value={body}
                {...(style === 'line' ? { rows: 1 } : {})}
                aria-describedby={lineBreakInLine ? 'diary-remaining diary-line-break' : 'diary-remaining'}
                onChange={(e) => {
                  updateBody(e.target.value);
                }}
                onKeyDown={onBodyKeyDown}
                onPaste={onBodyPaste}
              />
            </>
          }
        />
      </div>
      <VoiceInputButton state={voice.state} notice={voice.notice} onToggle={() => void voice.toggle()} />
      <p id="diary-remaining" aria-live="polite" className={remaining < 0 ? 'error' : undefined}>
        {remaining < 0 ? `${String(-remaining)} 文字多い` : `残り ${String(remaining)} 文字`}
      </p>
      {lineBreakInLine && (
        <p id="diary-line-break" className="error">
          {STYLE_LABELS.line}では改行を使えません
        </p>
      )}

      <TagInput
        value={tags}
        onChange={(next) => {
          updateTags(next);
          setTagError(null);
        }}
        suggestions={ownTags}
        suggestionsFailed={ownTagsFailed}
        describedBy={TAGS_NOTICE_ID}
        error={tagError}
        handleRef={tagHandleRef}
      />
      {/* 公開設定にかかわらず常に示す(FR-016b) */}
      <p id={TAGS_NOTICE_ID} className="tag-notice">
        公開中の日記のタグは、日記を閲覧できる承認済みのフォロワーにも表示されます。
      </p>

      <p>
        <button type="submit" className="primary" disabled={saving || !loaded}>
          保存する
        </button>
        {/* 057: 公開せずに保存する。必須項目が揃っていなくてもよい(FR-001、FR-006) */}
        {/* 公開済みの絵日記は下書きに戻せないため、公開済みの編集画面では出さない(FR-015a) */}
        {(!editing || serverDraft) && (
          <button
            type="button"
            disabled={saving || !loaded}
            onClick={() => {
              void submit(true);
            }}
          >
            下書き保存
          </button>
        )}
      </p>
      <ErrorMessage error={error} />
      {exists && (
        <p>
          <Link to={`/diaries/${date}/edit`}>その日の絵日記を編集する</Link>
        </p>
      )}
    </form>
  );
}
