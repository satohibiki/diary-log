import type { Diary } from '@diary/shared';
import { DiaryPage } from '../../components/DiaryPage.tsx';
import { formatDiaryDay, formatJapaneseDate } from '../../lib/dates.ts';
import { WEATHER_ICONS, WEATHER_LABELS } from '../../lib/weather.ts';
import { AuthorIcon } from './AuthorIcon.tsx';
import { DiaryTags } from './DiaryTags.tsx';
import { DraftLabel } from './DraftLabel.tsx';
import { FavoriteStar } from './FavoriteStar.tsx';

/** avatarVersion: 日記を読み込んだときに採った番号。書き手のアイコンの URL に付ける(021) */
export function DiaryCard({ diary, avatarVersion }: { diary: Diary; avatarVersion: number }) {
  const fullDate = formatJapaneseDate(diary.date);
  return (
    <DiaryPage
      heading={
        <header className="diary-page__heading">
          <h2>{fullDate}</h2>
          <FavoriteStar favorite={diary.favorite} />
          <p className="diary-page__author">
            <AuthorIcon author={diary.author} version={avatarVersion} />
            <span className="diary-page__nickname">{diary.author.nickname}</span>
          </p>
          {/* 058: 下書きのラベルは見出しの行の右端に置く(日付欄に入れると天気欄が崩れる) */}
          {diary.draft && <DraftLabel />}
        </header>
      }
      // 008: 絵の枠は絵日記だけ。1行日記は罫線1行のページ(FR-011)
      picture={diary.style === 'picture' ? diary.imageUrl === null ? <></> : <img src={diary.imageUrl} alt={`${fullDate}の絵`} /> : undefined}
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
        <>
          <p className="ruled-text" aria-label="文章">
            {diary.body}
          </p>
          <DiaryTags tags={diary.tags} />
        </>
      }
    />
  );
}
