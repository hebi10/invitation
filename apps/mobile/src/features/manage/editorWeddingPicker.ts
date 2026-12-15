import { isValidWeddingDateTime } from '../../../../../src/contracts/weddingDateTime';
import { KOREA_UTC_OFFSET_HOURS } from '../../lib/invitationProductPolicy';

export type CalendarMonth = { year: number; month: number };
export type PickerTime = { period: '오전' | '오후'; hour: number; minute: number };

const padded = (unit: number) => String(unit).padStart(2, '0');

export function calendarMonth(value: string, now = Date.now()): CalendarMonth {
  if (/^\d{8}$/.test(value)) {
    const year = Number(value.slice(0, 4));
    const month = Number(value.slice(4, 6)) - 1;
    if (isValidWeddingDateTime({ year, month, day: 1, hour: 0, minute: 0 })) return { year, month };
  }
  // Keep the displayed month in Korea's time zone even when the device is abroad.
  return calendarMonthFromUtc(new Date(now + KOREA_UTC_OFFSET_HOURS * 3600000));
}

export function moveCalendarMonth({ year, month }: CalendarMonth, offset: -1 | 1) {
  const next = calendarMonthFromUtc(new Date(Date.UTC(year, month + offset, 1)));
  return isValidWeddingDateTime({ ...next, day: 1, hour: 0, minute: 0 }) ? next : null;
}

function calendarMonthFromUtc(date: Date): CalendarMonth {
  return { year: date.getUTCFullYear(), month: date.getUTCMonth() };
}

export function calendarWeeks({ year, month }: CalendarMonth) {
  const firstDay = new Date(Date.UTC(year, month, 1)).getUTCDay();
  const count = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return Array.from({ length: Math.ceil((firstDay + count) / 7) }, (_, row) =>
    Array.from({ length: 7 }, (_, column) => {
      const day = row * 7 + column + 1 - firstDay;
      return day < 1 || day > count ? null : day;
    })
  );
}

export function dateInput({ year, month }: CalendarMonth, day: number) {
  return String(year) + padded(month + 1) + padded(day);
}

export function readPickerTime(value: string): PickerTime | null {
  if (!/^\d{4}$/.test(value)) return null;
  const hour = Number(value.slice(0, 2));
  const minute = Number(value.slice(2));
  if (hour > 23 || minute > 59) return null;
  return { period: hour < 12 ? '오전' : '오후', hour: hour % 12 || 12, minute };
}

export function timeInput({ period, hour, minute }: PickerTime) {
  return padded(hour % 12 + (period === '오후' ? 12 : 0)) + padded(minute);
}
