import { useCallback, useEffect, useState } from 'react';
import type { CalendarMonth } from '@diary/shared';
import { Link, useSearchParams } from 'react-router';
import { ErrorMessage } from '../../components/ErrorMessage.tsx';
import { useMe } from '../../components/RequireAuth.tsx';
import { api } from '../../lib/api-client.ts';
import { todayLocal } from '../../lib/dates.ts';
import { useAction } from '../../lib/use-action.ts';
import { dayState } from './day-state.ts';

const WEEKDAYS = ['日', '月', '火', '水', '木', '金', '土'];

function shiftMonth(month: string, delta: number): string {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(Date.UTC(y ?? 0, (m ?? 1) - 1 + delta, 1));
  return d.toISOString().slice(0, 7);
}

/** 月のカレンダーを、日曜始まりの週ごとに並べる。前後の空白は null */
function weeksOf(month: string): (string | null)[][] {
  const [y, m] = month.split('-').map(Number);
  const first = new Date(Date.UTC(y ?? 0, (m ?? 1) - 1, 1));
  const days = new Date(Date.UTC(y ?? 0, m ?? 1, 0)).getUTCDate();
  const cells: (string | null)[] = Array.from({ length: first.getUTCDay() }, () => null);
  for (let d = 1; d <= days; d += 1) cells.push(`${month}-${String(d).padStart(2, '0')}`);
  while (cells.length % 7 !== 0) cells.push(null);
  return Array.from({ length: cells.length / 7 }, (_, i) => cells.slice(i * 7, i * 7 + 7));
}

export function CalendarPage() {
  const me = useMe();
  const today = todayLocal();
  const currentMonth = today.slice(0, 7);
  const [search, setSearch] = useSearchParams();
  const requested = search.get('month');
  const month = requested && /^\d{4}-(0[1-9]|1[0-2])$/.test(requested) && requested <= currentMonth ? requested : currentMonth;
  const [dates, setDates] = useState<Set<string> | null>(null);
  const [favoriteDates, setFavoriteDates] = useState<Set<string>>(() => new Set());
  // 013: 閲覧を許可されたフォロー中の人の日記がある日付(書いた人・件数は持たない)
  const [followingDates, setFollowingDates] = useState<Set<string>>(() => new Set());

  const load = useAction(
    useCallback(async (target: string) => {
      setDates(null);
      const res = await api<CalendarMonth>(`/me/diaries?month=${target}`);
      setFavoriteDates(new Set(res.favoriteDates));
      setFollowingDates(new Set(res.followingDates));
      setDates(new Set(res.dates));
    }, []),
  );
  const { run } = load;
  useEffect(() => {
    void run(month);
  }, [run, month]);

  const [y, m] = month.split('-').map(Number);
  const go = (delta: number) => {
    setSearch({ month: shiftMonth(month, delta) });
  };

  return (
    <section className="calendar" aria-labelledby="calendar-heading">
      <div className="calendar-nav">
        <button
          type="button"
          onClick={() => {
            go(-1);
          }}
        >
          前の月
        </button>
        <h1 id="calendar-heading">{`${String(y)}年${String(m)}月`}</h1>
        <button
          type="button"
          disabled={month >= currentMonth}
          onClick={() => {
            go(1);
          }}
        >
          次の月
        </button>
      </div>
      <ErrorMessage error={load.error} />
      {dates && (
        <table className="calendar-grid">
          <thead>
            <tr>
              {WEEKDAYS.map((w) => (
                <th key={w} scope="col">
                  {w}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {weeksOf(month).map((week) => (
              <tr key={week.find((d) => d !== null) ?? 'empty'}>
                {week.map((date, i) => (
                  <td key={date ?? `blank-${String(i)}`}>
                    {date && (
                      <DayCell
                        date={date}
                        today={today}
                        own={dates.has(date)}
                        following={followingDates.has(date)}
                        favorite={favoriteDates.has(date)}
                        handle={me.handle}
                      />
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {dates && <Legend />}
    </section>
  );
}

/** 色だけに頼らない説明(FR-008)。見本は読み上げず、説明の文字だけを読ませる */
function Legend() {
  return (
    <ul className="calendar-legend">
      <li>
        <span className="legend-sample day has-diary" aria-hidden="true" /> 自分の日記がある日
      </li>
      <li>
        <span className="legend-sample day following-only" aria-hidden="true" /> みんなの日記だけがある日
      </li>
      <li>• みんなの日記もある</li>
      <li>★ お気に入り</li>
    </ul>
  );
}

/** 見た目・読み上げ・リンク先は dayState が決める。ここは描画だけを行う */
function DayCell(props: { date: string; today: string; own: boolean; following: boolean; favorite: boolean; handle: string }) {
  const state = dayState(props);
  const dd = Number(props.date.split('-')[2]);
  // 色に頼らず記号で示し、読み上げは aria-label が伝える(FR-006、FR-008)
  const marks = (
    <>
      {dd}
      {state.kind !== 'future' && props.own && props.favorite && (
        <span className="day__star" aria-hidden="true">
          ★
        </span>
      )}
      {(state.kind === 'own-and-following' || state.kind === 'following') && (
        <span className="day__following" aria-hidden="true">
          •
        </span>
      )}
    </>
  );
  if (state.to === null) {
    return (
      <span className={state.className} aria-label={state.label}>
        {marks}
      </span>
    );
  }
  return (
    <Link className={state.className} to={state.to} aria-label={state.label}>
      {marks}
    </Link>
  );
}
