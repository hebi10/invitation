import assert from 'node:assert/strict';
import fs from 'node:fs';

import {
  applyDerivedWizardDefaults,
  applyWizardDateInputToConfig,
  applyWizardTimeInputToConfig,
  buildWeddingDateObject,
  createInitialWizardConfig,
  prepareWizardConfigForSave,
} from '@/app/page-wizard/pageWizardData';
import * as wizard from '@/app/page-wizard/pageWizardData';
import { getWizardEditorConfig, updateWizardEditorConfig } from '@/app/page-wizard/pageWizardEditorUtils';
import { buildGeneralEventViewModel } from '@/app/_components/generalEvent/generalEventAdapter';
import { buildOpeningInvitationViewModel } from '@/app/_components/opening/openingAdapter';

const config = createInitialWizardConfig('wedding');

assert.equal(
  applyWizardDateInputToConfig(config, '2026-10-24'),
  true,
  'valid date input should update wizard date state'
);
assert.equal(config.weddingDateTime.year, 2026);
assert.equal(config.weddingDateTime.month, 9);
assert.equal(config.weddingDateTime.day, 24);

assert.equal(
  applyWizardTimeInputToConfig(config, '14:30'),
  true,
  'valid time input should update wizard time state'
);
assert.equal(config.weddingDateTime.hour, 14);
assert.equal(config.weddingDateTime.minute, 30);

const invalidConfig = structuredClone(config);
assert.equal(
  applyWizardTimeInputToConfig(invalidConfig, '24:90'),
  false,
  'invalid time input should be ignored'
);
assert.equal(invalidConfig.weddingDateTime.hour, 14);
assert.equal(invalidConfig.weddingDateTime.minute, 30);

const weddingDate = buildWeddingDateObject(config);
assert.ok(weddingDate, 'valid wizard schedule should build a Date object');
assert.equal(weddingDate.getHours(), 14);
assert.equal(weddingDate.getMinutes(), 30);

const prepared = prepareWizardConfigForSave(config, 'qa-schedule-time');
assert.equal(prepared.weddingDateTime.hour, 14);
assert.equal(prepared.weddingDateTime.minute, 30);
// ICU versions use either Korean or Latin day-period labels for ko-KR.
assert.match(prepared.pageData?.ceremonyTime ?? '', /^(?:오후|PM) 2:30$/);
assert.match(prepared.pageData?.ceremony?.time ?? '', /^(?:오후|PM) 2:30$/);

const wedding = fs.readFileSync('src/app/_components/public-invitations/wedding/WeddingBase.tsx', 'utf8');
assert.match(wedding, /<WeddingCover [^>]+page=\{page\} [^>]+time=\{ceremony\?\.time\}/,
  'The saved time is passed separately from the date to all wedding covers');

const fresh = createInitialWizardConfig('wedding');
assert.deepEqual(prepareWizardConfigForSave(fresh, 'empty').weddingDateTime,
  { year: 0, month: 0, day: 0, hour: 0, minute: 0 }, '신규 초안은 일정을 아직 입력하지 않아도 생성할 수 있습니다.');
applyWizardDateInputToConfig(fresh, '2028-02-29');
assert.equal(buildWeddingDateObject(fresh), null, '날짜만 입력한 상태를 자정 예식으로 저장하면 안 됩니다.');
assert.deepEqual(wizard.getWizardScheduleInputs(fresh), { date: '2028-02-29', time: '' });
assert.throws(() => prepareWizardConfigForSave(fresh, 'empty'), /날짜와 시간/);
applyWizardTimeInputToConfig(fresh, '00:00');
assert.equal(buildWeddingDateObject(fresh)?.getHours(), 0);
assert.deepEqual(wizard.getWizardScheduleInputs(prepareWizardConfigForSave(fresh, 'midnight')),
  { date: '2028-02-29', time: '00:00' }, '고객이 선택한 자정은 유효합니다.');
for (const time of ['00:00', '09:05', '23:59']) {
  const draft = createInitialWizardConfig('wedding');
  applyWizardTimeInputToConfig(draft, time);
  assert.deepEqual(wizard.getWizardScheduleInputs(draft), { date: '', time });
  assert.throws(() => prepareWizardConfigForSave(draft, 'time-first'), /날짜와 시간/);
  applyWizardDateInputToConfig(draft, '2027-05-29');
  assert.deepEqual(wizard.getWizardScheduleInputs(draft), { date: '2027-05-29', time });
  applyWizardTimeInputToConfig(draft, '');
  assert.deepEqual(wizard.getWizardScheduleInputs(draft), { date: '2027-05-29', time: '' });
  assert.throws(() => prepareWizardConfigForSave(draft, 'incomplete'), /날짜와 시간/);
  applyWizardTimeInputToConfig(draft, time);
  applyWizardDateInputToConfig(draft, '');
  assert.deepEqual(wizard.getWizardScheduleInputs(draft), { date: '', time });
  assert.throws(() => prepareWizardConfigForSave(draft, 'incomplete'), /날짜와 시간/);
}
const original = structuredClone(prepared);
original.pageData!.themeOverrides = { simple: { ceremonyTime: '오후 1:00' } };
const noted = updateWizardEditorConfig(original, draft => {
  draft.pageData!.ceremonyTimeNote = '오후 12시 30분부터 입장';
});
const storedNote = prepareWizardConfigForSave(noted, original.slug, original);
assert.equal(storedNote.pageData?.ceremonyTimeNote, '오후 12시 30분부터 입장');
assert.equal(storedNote.pageData?.themeOverrides?.simple?.ceremonyTime, '오후 1:00');
assert.equal(applyDerivedWizardDefaults(getWizardEditorConfig(storedNote)).pageData?.ceremonyTimeNote,
  '오후 12시 30분부터 입장');
const cleared = updateWizardEditorConfig(noted, draft => { applyWizardTimeInputToConfig(draft, ''); });
assert.equal(wizard.getWizardScheduleInputs(getWizardEditorConfig(cleared)).time, '');
assert.throws(() => prepareWizardConfigForSave(cleared, original.slug, original), /날짜와 시간/);
const restored = updateWizardEditorConfig(cleared, draft => { applyWizardTimeInputToConfig(draft, '00:00'); });
const reopened = getWizardEditorConfig(prepareWizardConfigForSave(restored, original.slug, original));
assert.deepEqual(wizard.getWizardScheduleInputs(reopened), { date: '2026-10-24', time: '00:00' });
assert.equal(reopened.pageData?.ceremonyTimeNote, '오후 12시 30분부터 입장');
assert.match(wedding, /pageData\?\.ceremonyTimeNote/);
const commonState = { pageConfig: storedNote, weddingDate } as Parameters<typeof buildGeneralEventViewModel>[0];
assert.match(buildGeneralEventViewModel(commonState).timeLabel, /오후 12시 30분부터 입장/);
assert.match(buildOpeningInvitationViewModel(commonState).openingTimeLabel, /오후 12시 30분부터 입장/);
const step = fs.readFileSync('src/app/page-wizard/steps/ScheduleStep.tsx', 'utf8');
assert.match(step, /pageData\.ceremonyTimeNote =/);
assert.doesNotMatch(step, /handleScheduleDetailChange\('ceremony', 'time'/);

console.log('page wizard schedule time checks passed');
