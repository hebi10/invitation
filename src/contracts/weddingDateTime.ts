export type WeddingDateTime = {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
};

export function isValidWeddingDateTime(value: WeddingDateTime | null | undefined): value is WeddingDateTime {
  if (!value) return false;
  const { year, month, day, hour, minute } = value;
  return Number.isInteger(year) && year >= 1900 && year <= 9999 &&
    Number.isInteger(month) && month >= 0 && month <= 11 &&
    Number.isInteger(day) && day >= 1 && day <= new Date(Date.UTC(year, month + 1, 0)).getUTCDate() &&
    Number.isInteger(hour) && hour >= 0 && hour <= 23 &&
    Number.isInteger(minute) && minute >= 0 && minute <= 59;
}

export function formatWeddingTimeLabel({ hour, minute }: WeddingDateTime) {
  return `${hour < 12 ? '오전' : '오후'} ${hour % 12 || 12}:${String(minute).padStart(2, '0')}`;
}

// Earlier invitation editors stored the ceremony time separately as Korean text.
export function parseLegacyWeddingTime(value: string) {
  const time = value.trim().match(/^(?:(오전|오후)\s*)?(\d{1,2})(?::(\d{2})|\s*시(?:\s*(\d{1,2})\s*분)?)$/);
  if (!time) return null;
  const [, period, hourText, colonMinute, koreanMinute] = time;
  const clockHour = Number(hourText);
  const minute = Number(colonMinute ?? koreanMinute ?? '0');
  if (minute > 59 || (period ? clockHour < 1 || clockHour > 12 : clockHour > 23)) return null;
  return {
    hour: period ? clockHour % 12 + (period === '오후' ? 12 : 0) : clockHour,
    minute,
  };
}

export function formatWeddingDateTimeLabel(value: WeddingDateTime, includeTime = true) {
  const { year, month, day } = value;
  const date = `${year}. ${month + 1}. ${day}.`;
  return includeTime ? `${date} · ${formatWeddingTimeLabel(value)}` : date;
}
