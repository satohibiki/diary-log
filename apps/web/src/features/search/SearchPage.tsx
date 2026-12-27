/* eslint-disable @eslint-react/set-state-in-effect -- 日記のタグから開いたとき、モジュール内の受け渡し(外部の値)を1回読んで条件の状態に反映するため */
// 日記の検索画面(022 contracts/ui.md)。条件と結果は画面のメモリにだけ持つ。URL・history.state・Web Storage・IndexedDB には入れない(FR-019)
import { useCallback, useEffect, useId, useRef, useState, type SubmitEvent } from 'react';
import { useLocation } from 'react-router';
import { KEYWORD_MAX_COUNT, KEYWORD_MAX_LENGTH, searchRequestSchema, splitKeywords, type ListedDiaryPage } from '@diary/shared';
import { api, ApiError } from '../../lib/api-client.ts';
import { UserFacingError } from '../../lib/errors.ts';
import { useOwnTags } from '../../lib/own-tags.ts';
import { TagInput, type TagInputHandle } from '../diary/TagInput.tsx';
import { DiaryList } from '../social/DiaryList.tsx';
import { takePendingTag } from './pending-tag.ts';

const NO_CONDITION = 'タグかキーワードを入力してください。';
const TOO_MANY_KEYWORDS = `キーワードは${String(KEYWORD_MAX_COUNT)}個まで、1つあたり${String(KEYWORD_MAX_LENGTH)}文字までです。`;
/** 失敗の文。タグ・キーワードを含めない(FR-019)。0 件の表示とは別に示す(FR-026) */
const SEARCH_RATE_LIMITED = '検索の回数が多すぎます。しばらく待ってから、もう一度お試しください。';
const SEARCH_FAILED = '検索できませんでした。接続を確認して、もう一度お試しください。';

type Query = { tags: string[]; keywords: string[]; id: number };
type Summary = { count: number; more: boolean };

export function SearchPage() {
  const location = useLocation();
  const keywordId = useId();
  const { tags: ownTags, failed: ownTagsFailed } = useOwnTags();
  const [tags, setTags] = useState<string[]>([]);
  const [keywordText, setKeywordText] = useState('');
  const [query, setQuery] = useState<Query | null>(null);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [conditionError, setConditionError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const tagHandleRef = useRef<TagInputHandle | null>(null);
  const lastIdRef = useRef(0);

  /** 条件を確かめ、検索を始める。条件がなければ送らない(FR-014) */
  const start = useCallback((nextTags: string[], keywords: string[]) => {
    if (nextTags.length === 0 && keywords.length === 0) {
      setConditionError(NO_CONDITION);
      return;
    }
    const parsed = searchRequestSchema.safeParse({ tags: nextTags, keywords });
    if (!parsed.success) {
      setConditionError(TOO_MANY_KEYWORDS);
      return;
    }
    setConditionError(null);
    setSummary(null);
    lastIdRef.current += 1;
    setQuery({ tags: parsed.data.tags, keywords: parsed.data.keywords, id: lastIdRef.current });
  }, []);

    // 日記のタグから開いたとき: 渡されたタグだけを条件にして、すぐに検索する。渡されたタグは1回読むと消える
  useEffect(() => {
    const tag = takePendingTag();
    if (tag === null) return;
    setTags([tag]);
    setKeywordText('');
    start([tag], []);
  }, [location.key, start]);

  const submit = (event: SubmitEvent) => {
    event.preventDefault();
    // 入力欄に残っているタグを確定する。確定できないときは、タグ欄に示した文のまま検索しない
    const committed = tagHandleRef.current?.commit() ?? { tags };
    if ('error' in committed) return;
    start(committed.tags, splitKeywords(keywordText));
  };

  const fetchPage = useCallback(
    async (cursor: string | null): Promise<ListedDiaryPage> => {
      if (query === null) throw new Error('検索の条件がありません');
      try {
        return await api<ListedDiaryPage>('/search', {
          method: 'POST',
          json: { tags: query.tags, keywords: query.keywords, ...(cursor === null ? {} : { cursor }) },
        });
      } catch (error) {
        // 回数制限は原因が違うため文を分ける。検索語は含めない(FR-019)
        throw new UserFacingError(error instanceof ApiError && error.status === 429 ? SEARCH_RATE_LIMITED : SEARCH_FAILED);
      }
    },
    [query],
  );

  return (
    <section aria-labelledby="search-heading">
      <h1 id="search-heading">日記を検索</h1>
      <form role="search" noValidate onSubmit={submit}>
        <TagInput
          value={tags}
          onChange={(next) => {
            setTags(next);
            setConditionError(null);
          }}
          suggestions={ownTags}
          suggestionsFailed={ownTagsFailed}
          label="タグ"
          handleRef={tagHandleRef}
        />
        <p>
          <label htmlFor={keywordId}>キーワード</label>
          <input
            id={keywordId}
            type="search"
            value={keywordText}
            autoComplete="off"
            aria-describedby={`${keywordId}-help`}
            onChange={(event) => {
              setKeywordText(event.target.value);
              setConditionError(null);
            }}
          />
        </p>
        <p id={`${keywordId}-help`} className="tag-notice">
          本文に含まれる言葉。空白で区切ると、すべてを含む日記を探します。
        </p>
        {conditionError && (
          <p role="alert" className="error">
            {conditionError}
          </p>
        )}
        <p>
          <button type="submit" className="primary" disabled={pending} aria-busy={pending}>
            検索
          </button>
        </p>
      </form>
      {summary !== null && summary.count > 0 && <p role="status">{`${String(summary.count)} 件${summary.more ? '以上' : ''}見つかりました`}</p>}
      {query && (
        <DiaryList
          key={query.id}
          fetchPage={fetchPage}
          empty="該当する日記はありません。"
          likes
          openLink
          // 049: 件数と「検索中」は、今の条件の一覧の最後に始めた読み込みだけに従う
          onPageLoaded={(page, cursor) => {
            setSummary((previous) => ({ count: (cursor !== null && previous ? previous.count : 0) + page.items.length, more: page.nextCursor !== null }));
          }}
          onPendingChange={setPending}
        />
      )}
    </section>
  );
}
