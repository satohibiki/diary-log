// バックアップのオブジェクトの名前の規則(data-model.md の「バックアップ」)。生成と日付の取り出しはここだけで行う
const PARTS = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Tokyo',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
});

const NAME = /^diary-(\d{4})-(\d{2})-(\d{2})T(\d{2})(\d{2})(\d{2})\+0900\.dump\.age$/;

function tokyoParts(now: Date): Record<'year' | 'month' | 'day' | 'hour' | 'minute' | 'second', string> {
  const get = (type: Intl.DateTimeFormatPartTypes) => {
    const value = PARTS.formatToParts(now).find((part) => part.type === type)?.value;
    if (value === undefined) throw new Error(`日時の ${type} を取り出せません`);
    return value;
  };
  return { year: get('year'), month: get('month'), day: get('day'), hour: get('hour'), minute: get('minute'), second: get('second') };
}

/** Asia/Tokyo の YYYY-MM-DD */
export function tokyoDate(now: Date): string {
  const p = tokyoParts(now);
  return `${p.year}-${p.month}-${p.day}`;
}

export function backupName(now: Date): string {
  const p = tokyoParts(now);
  return `diary-${p.year}-${p.month}-${p.day}T${p.hour}${p.minute}${p.second}+0900.dump.age`;
}

/** 規則に合う名前なら、その日付(Asia/Tokyo の YYYY-MM-DD)を返す。合わない名前や、存在しない日時には undefined を返す */
export function backupDate(name: string): string | undefined {
  const match = NAME.exec(name);
  if (!match) return undefined;
  const [, year, month, day, hour, minute, second] = match;
  const iso = `${String(year)}-${String(month)}-${String(day)}T${String(hour)}:${String(minute)}:${String(second)}+09:00`;
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime()) || backupName(parsed) !== name) return undefined;
  return tokyoDate(parsed);
}
