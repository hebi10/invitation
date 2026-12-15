import assert from 'node:assert/strict';
import {
  calendarMonth,
  calendarWeeks,
  dateInput,
  moveCalendarMonth,
  readPickerTime,
  timeInput,
} from '../apps/mobile/src/features/manage/editorWeddingPicker';
import {
  getWeddingDateTimeInputError,
  getWeddingSchedulePreview,
} from '../apps/mobile/src/features/manage/editorWeddingDateTime';

const koreaNewYear = Date.UTC(2026, 11, 31, 15);
assert.deepEqual(calendarMonth('', koreaNewYear), { year: 2027, month: 0 });
assert.deepEqual(calendarMonth('', koreaNewYear - 1), { year: 2026, month: 11 });
assert.deepEqual(calendarMonth('20261331', koreaNewYear), { year: 2027, month: 0 });
const feb = calendarMonth('20280229', koreaNewYear);
assert.deepEqual(feb, { year: 2028, month: 1 });
assert.deepEqual(moveCalendarMonth({ year: 2027, month: 11 }, 1), { year: 2028, month: 0 });
assert.deepEqual(moveCalendarMonth({ year: 2028, month: 0 }, -1), { year: 2027, month: 11 });
assert.equal(moveCalendarMonth({ year: 1900, month: 0 }, -1), null);
assert.equal(moveCalendarMonth({ year: 9999, month: 11 }, 1), null);
const weeks = calendarWeeks(feb);
assert.deepEqual(weeks[0], [null, null, 1, 2, 3, 4, 5]);
assert.deepEqual(weeks.at(-1), [27, 28, 29, null, null, null, null]);
assert.equal(calendarWeeks({ year: 2026, month: 7 }).length, 6);
assert.equal(calendarWeeks({ year: 2027, month: 1 }).flat().filter(Boolean).length, 28);
assert.equal(dateInput(feb, 9), '20280209');

for (let hour = 0; hour < 24; hour++) {
  for (let minute = 0; minute < 60; minute++) {
    const value = String(hour).padStart(2, '0') + String(minute).padStart(2, '0');
    const picker = readPickerTime(value);
    assert.ok(picker);
    assert.equal(picker.period, hour < 12 ? '오전' : '오후');
    assert.equal(picker.hour, hour % 12 || 12);
    assert.equal(picker.minute, minute);
    assert.equal(timeInput(picker), value);
  }
}
for (const invalid of ['', '1:30', '2400', '1260', '9', 'x012']) assert.equal(readPickerTime(invalid), null);
const inputs = { weddingDateInput: dateInput(feb, 29), weddingTimeInput: timeInput({ period: '오후', hour: 12, minute: 5 }) };
assert.equal(getWeddingDateTimeInputError(inputs), null);
assert.equal(getWeddingSchedulePreview(inputs)?.label, '2028년 2월 29일 화요일 · 오후 12:05');
assert.ok(getWeddingDateTimeInputError({ ...inputs, weddingDateInput: '20270229' }));

const midnight = {
  weddingDateInput: dateInput(calendarMonth('', koreaNewYear), 1),
  weddingTimeInput: timeInput({ period: '오전', hour: 12, minute: 0 }),
};
const period = { enabled: true, startDate: '2026-12-31T15:00:00Z', endDate: '2026-12-31T15:00:59Z' };
assert.equal(getWeddingSchedulePreview(midnight, period)?.outsidePeriod, false);
assert.equal(getWeddingSchedulePreview({ ...midnight, weddingTimeInput: '0001' }, period)?.outsidePeriod, true);
assert.equal(getWeddingSchedulePreview({ weddingDateInput: '20261231', weddingTimeInput: '2359' }, period)?.outsidePeriod, true);
assert.equal(getWeddingSchedulePreview({ ...midnight, weddingTimeInput: '2400' }, period), null);
console.log('모바일 예식 달력, 오전·오후 시간 선택, 한국 시간·공개 기간 경계 검증 통과');
