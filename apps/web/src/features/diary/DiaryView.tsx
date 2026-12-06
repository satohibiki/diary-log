import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import type { Diary } from '@diary/shared';
import { DiaryPage } from '../../components/DiaryPage.tsx';
import { ErrorMessage } from '../../components/ErrorMessage.tsx';
import { useMe } from '../../components/RequireAuth.tsx';
import { api } from '../../lib/api-client.ts';
import { formatDiaryDay, formatJapaneseDate } from '../../lib/dates.ts';
import { useAction } from '../../lib/use-action.ts';
import { ReactionsPanel } from '../reactions/ReactionsPanel.tsx';
import { ShareDialog } from '../share/ShareDialog.tsx';
import { FavoriteStar } from './FavoriteStar.tsx';
import { FavoriteToggle } from './FavoriteToggle.tsx';
import { WEATHER_ICONS, WEATHER_LABELS } from '../../lib/weather.ts';

export function DiaryCard({ diary }: { diary: Diary }) {
  const fullDate = formatJapaneseDate(diary.date);
  return (
    <DiaryPage
      heading={
        <header className="diary-page__heading">
          <h2>{fullDate}</h2>
          <FavoriteStar favorite={diary.favorite} />
          <p>{diary.author.nickname}</p>
        </header>
      }
      // 008: 絵の枠は絵日記だけ。1行日記は罫線1行のページ(FR-011)
      picture={diary.style === 'picture' ? <img src={diary.imageUrl} alt={`${fullDate}の絵`} /> : undefined}
      {...(diary.style === 'line' ? { variant: 'line' as const } : {})}
      day={formatDiaryDay(diary.date)}
      weather={
        <p className="diary-page__weather-text">
          <span className="diary-page__label">天気</span>
          {/* 天気のない1行日記は見出しだけを残し、値を空欄にする(FR-009) */}
          {diary.weather !== null && (
            <>
              <span aria-hidden="true">{WEATHER_ICONS[diary.weather]}</span> {WEATHER_LABELS[diary.weather]}
            </>
          )}
        </p>
      }
      body={
        <p className="ruled-text" aria-label="文章">
          {diary.body}
        </p>
      }
    />
  );
}

export function DiaryView() {
  const me = useMe();
  const navigate = useNavigate();
  const { handle = '', date = '' } = useParams();
  const [diary, setDiary] = useState<Diary | null>(null);
  const [sharing, setSharing] = useState(false);
  const shareButtonRef = useRef<HTMLButtonElement>(null);

  const load = useAction(
    useCallback(async () => {
      setDiary(await api<Diary>(`/users/${handle}/diaries/${date}`));
    }, [handle, date]),
  );
  const { run } = load;
  useEffect(() => {
    void run();
  }, [run]);

  const remove = useAction(async () => {
    if (!window.confirm(`${formatJapaneseDate(date)}の絵日記を削除しますか? 削除すると元に戻せません。`)) return;
    await api(`/me/diaries/${date}`, { method: 'DELETE' });
    await navigate('/calendar', { replace: true });
  });

  return (
    <>
      <ErrorMessage error={load.error} />
      {diary && <DiaryCard diary={diary} />}
      {diary?.author.handle === me.handle && (
        <FavoriteToggle
          date={date}
          favorite={diary.favorite}
          visibility={me.visibility}
          onChange={(favorite) => {
            setDiary({ ...diary, favorite });
          }}
        />
      )}
      {diary?.author.handle === me.handle && (
        <p className="diary-actions">
          <Link to={`/diaries/${date}/edit`}>編集する</Link>{' '}
          <button type="button" disabled={remove.pending} onClick={() => void remove.run()}>
            削除する
          </button>{' '}
          {/* 006: 共有は自分の日記だけ(FR-002、FR-003)。008: スタイルにかかわらず共有できる(FR-018) */}
          <button
            ref={shareButtonRef}
            type="button"
            onClick={() => {
              setSharing(true);
            }}
          >
            共有する
          </button>
        </p>
      )}
      {sharing && diary?.author.handle === me.handle && (
        <ShareDialog
          diary={diary}
          onClose={() => {
            setSharing(false);
            shareButtonRef.current?.focus();
          }}
        />
      )}
      <ErrorMessage error={remove.error} />
      {/* 011: 日記の読み込みに成功したときだけ、「いいね」・コメントの欄を出す(FR-006) */}
      {diary && <ReactionsPanel handle={handle} date={date} isOwner={diary.author.handle === me.handle} />}
    </>
  );
}
