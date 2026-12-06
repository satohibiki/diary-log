// カレンダーの1日の見た目と動作を決める規則(013、research.md §6)。DOM を持たない純粋関数で、組み合わせを網羅してテストする

export type DayKind = 'own' | 'own-and-following' | 'following' | 'none' | 'future';

export type DayStateInput = {
  date: string;
  /** 端末の今日(YYYY-MM-DD) */
  today: string;
  /** 自分の日記がある */
  own: boolean;
  /** 閲覧を許可されたフォロー中の人の日記がある(書いた人・件数は持たない) */
  following: boolean;
  /** 自分の日記がお気に入り */
  favorite: boolean;
  /** 本人のハンドル */
  handle: string;
};

export type DayState = {
  kind: DayKind;
  className: string;
  /** 読み上げ。誰が書いたか・件数は含めない(FR-007) */
  label: string;
  /** リンク先。未来の日付は null(リンクなし) */
  to: string | null;
};

/** 上から順に判定する。未来の日付は own・following を無視して印もリンクも付けない */
export function dayState({ date, today, own, following, favorite, handle }: DayStateInput): DayState {
  const [, mm, dd] = date.split('-').map(Number);
  const day = `${String(mm)}月${String(dd)}日`;
  if (date > today) return { kind: 'future', className: 'day future', label: day, to: null };
  const view = `/users/${handle}/diaries/${date}`;
  // お気に入りは自分の日記にだけ付く(010)
  const star = own && favorite;
  if (own && following) {
    return {
      kind: 'own-and-following',
      className: `day has-diary has-following${star ? ' favorite' : ''}`,
      label: `${day} 絵日記あり みんなの日記あり${star ? ' お気に入り' : ''}`,
      to: view,
    };
  }
  if (own) {
    return {
      kind: 'own',
      className: `day has-diary${star ? ' favorite' : ''}`,
      label: `${day} 絵日記あり${star ? ' お気に入り' : ''}`,
      to: view,
    };
  }
  if (following) return { kind: 'following', className: 'day following-only has-following', label: `${day} みんなの日記あり`, to: view };
  return { kind: 'none', className: 'day', label: `${day} 絵日記を書く`, to: `/diaries/new?date=${date}` };
}
