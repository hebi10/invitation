import assert from 'node:assert/strict';
import { guideEditor, parkingAddress, type GuideRow } from '../src/contracts/weddingGuide';
import { readFileSync } from 'node:fs';

import { buildConfigFromForm } from '../apps/mobile/src/features/manage/buildConfigFromForm';
import { suggestWeddingCopy } from '../apps/mobile/src/features/manage/editorReadiness';
import { prepareLiveDraft } from '../apps/mobile/src/features/manage/liveDraftPreview';
import { buildMobileDraftState } from '../src/app/mobile-draft-preview/buildMobileDraftState';
import { getWeddingDateTimeInputError } from '../apps/mobile/src/features/manage/editorWeddingDateTime';
import { buildManageFormFromDashboard, EDITOR_STEPS, getOnboardingValidationMessage } from '../apps/mobile/src/features/manage/shared';
import type { MobileInvitationDashboard } from '../apps/mobile/src/types/mobileInvitation';
import { WEDDING_INTRO_OPTIONS } from '../apps/mobile/src/lib/weddingIntro';
import { buildPublicInvitationDateFeature } from '../src/app/_components/public-invitations/shared/dateFeatureModel';
import { getCustomerEventPresentation } from '../src/lib/customerEventPresentation';
import { mergeInvitationPageSeed } from '../src/lib/invitationPagePersistence';
import { resolveCeremonyScheduleDetail, resolveInvitationPageDataByTheme } from '../src/lib/invitationThemePageData';
import { buildWeddingCalendar, toKoreanWeddingInstant } from '../src/lib/weddingCalendar';

const read = (path: string) => readFileSync(path, 'utf8');
const pathPrefix = 'apps/mobile/src/features/manage/components/steps/';
const editor = read('apps/mobile/src/components/manage/InvitationEditorWorkspace.tsx');
const styles = read('apps/mobile/src/features/manage/manageStyles.ts');
const basic = read(pathPrefix + 'BasicEditorStep.tsx');
const schedule = read(pathPrefix + 'ScheduleEditorStep.tsx');
const dateTimeFields = read('apps/mobile/src/features/manage/components/WeddingDateTimeFields.tsx');
const onboarding = read('apps/mobile/src/features/manage/components/OnboardingStepContent.tsx');
const location = read(pathPrefix + 'LocationEditorStep.tsx');
const greeting = read(pathPrefix + 'GreetingEditorStep.tsx');
const images = read(pathPrefix + 'ImagesEditorStep.tsx');
const music = read(pathPrefix + 'MusicEditorStep.tsx');
const settings = read(pathPrefix + 'SettingsEditorStep.tsx');
const rows = read('apps/mobile/src/features/manage/components/DelimitedRowsEditor.tsx');
const fixture = read('scripts/fixtures/mobile-editor-capture.tsx.fixture');
const capture = read('scripts/capture-mobile-android.py');
const manage = read('apps/mobile/src/features/screens/manage.tsx');

assert.deepEqual(EDITOR_STEPS.map((step) => step.key), [
  'basic', 'schedule', 'location', 'greeting', 'images', 'music', 'settings',
]);
assert.equal(WEDDING_INTRO_OPTIONS.length, 4, 'All legacy intro styles must remain readable');

const emptyDateTime = { year: 0, month: 0, day: 0, hour: 0, minute: 0 };
const dashboard = {
  page: {
    config: {
      slug: 'wedding-test', displayName: '청첩장', date: '', venue: '웨딩홀',
      weddingDateTime: emptyDateTime,
      couple: { groom: { name: '김도윤' }, bride: { name: '이서연' } },
      metadata: { images: { favicon: '/favicon.ico' } },
      variants: { simple: { available: true, path: '/wedding-test/simple', displayName: '기본 청첩장' } },
    },
    defaultTheme: 'simple', published: false, features: { maxGalleryImages: 18 },
  },
} as unknown as MobileInvitationDashboard;
const newForm = buildManageFormFromDashboard(dashboard);
const saved = buildConfigFromForm({
  dashboard,
  form: { ...newForm, weddingDateInput: '20280229', weddingTimeInput: '1430' },
});
assert.deepEqual(saved.weddingDateTime, { year: 2028, month: 1, day: 29, hour: 14, minute: 30 });
assert.equal(saved.date, '2028년 2월 29일 화요일');
assert.equal(saved.pageData?.ceremonyTime, '오후 2:30');
assert.equal(saved.pageData?.ceremony?.time, '오후 2:30');
const normalized = mergeInvitationPageSeed(undefined, saved as unknown as Record<string, unknown>);
assert.ok(normalized);
assert.equal(getCustomerEventPresentation(normalized).eventDateLabel, '2028. 2. 29. · 오후 2:30');
const simplePageData = resolveInvitationPageDataByTheme(normalized.pageData, 'simple');
assert.equal(resolveCeremonyScheduleDetail(simplePageData, normalized.venue)?.time, '오후 2:30');
const calendarInstant = toKoreanWeddingInstant(normalized.weddingDateTime);
assert.match(buildWeddingCalendar({
  eventDate: calendarInstant, title: '결혼식', location: '웨딩홀',
}) ?? '', /DTSTART:20280229T053000Z/);
const { year, month, day, hour, minute } = normalized.weddingDateTime;
const calendarModel = buildPublicInvitationDateFeature(
  { productTier: 'premium' },
  new Date(year, month, day, hour, minute),
  { mode: 'calendar-countdown', now: new Date('2028-02-28T05:30:00Z'), eventInstant: calendarInstant },
);
assert.equal(calendarModel?.eventDay, 29);
assert.equal(calendarModel?.dateTime, '2028-02-29T05:30:00.000Z');
assert.equal(calendarModel?.remainingDays, 1);

function asStored(config: typeof dashboard.page.config) {
  return { ...dashboard, page: { ...dashboard.page, config } };
}
const savedDashboard = asStored(saved);
const reopenedForm = buildManageFormFromDashboard(savedDashboard);
assert.equal(reopenedForm.weddingDateInput, '20280229');
assert.equal(reopenedForm.weddingTimeInput, '1430');
const visitAndGreeting = {
  ceremonyLocation: '3층 그랜드홀',
  ceremonyAddress: '서울특별시 강남구 테헤란로 123',
  venueGuide: [{ title: '지하철', content: '3번 출구 도보 2분' }, { title: '주차', content: '2시간 무료' }],
  wreathGuide: [{ title: '화환', content: '1층 접수' }],
  greetingMessage: '두 사람의 앞날을\n축복해 주세요.',
  groomAccounts: [{ bank: '은행', accountNumber: '001-002', accountHolder: '김도윤' }],
  brideAccounts: [{ bank: '은행', accountNumber: '003004', accountHolder: '이서연' }],
  ceremonyTimeNote: '오후 2시부터 입장',
};
const savedContent = buildConfigFromForm({
  dashboard: savedDashboard, form: { ...reopenedForm, ...visitAndGreeting },
});
const restoredContent = buildManageFormFromDashboard(asStored(savedContent));
for (const key of Object.keys(visitAndGreeting) as (keyof typeof visitAndGreeting)[]) {
  assert.deepEqual(restoredContent[key], visitAndGreeting[key], `Reopening must preserve ${key}`);
}

const accounts = [
  { bank: '테스트|은행', accountNumber: '001-111', accountHolder: '가명 | 혼주' },
  { bank: '은행', accountNumber: '000|123', accountHolder: '가명' },
];
const webAccount = asStored({ ...saved, pageData: { ...saved.pageData,
  giftInfo: { groomAccounts: accounts, brideAccounts: accounts.slice(1) },
  ceremonyTimeNote: '오후 2시부터 입장',
} });
const resaved = buildConfigFromForm({ dashboard: webAccount, form: {
  ...buildManageFormFromDashboard(webAccount), greetingMessage: '변경', weddingTimeInput: '1530',
} });
const previewData = buildMobileDraftState(prepareLiveDraft(resaved, false).content, new Map()).pageConfig.pageData;
for (const data of [resaved.pageData, previewData]) {
  assert.deepEqual(data?.giftInfo?.groomAccounts, accounts);
  assert.deepEqual(data?.giftInfo?.brideAccounts, accounts.slice(1));
  assert.equal(data?.ceremonyTimeNote, '오후 2시부터 입장');
  assert.equal(data?.ceremonyTime, '오후 3:30');
}

const oldVenue = asStored({ ...saved, pageData: { ...saved.pageData,
  ceremonyAddress: '주소 A', kakaoMap: { latitude: 37, longitude: 127, markerTitle: '웨딩홀' },
} });
const moved = { ...buildManageFormFromDashboard(oldVenue), venue: '새홀', ceremonyAddress: '주소 B',
  kakaoLatitude: '37.62', kakaoLongitude: '127.21' };
const pin = buildConfigFromForm({ dashboard: oldVenue, form: moved }).pageData;
assert.equal(pin?.kakaoMap?.markerTitle, '새홀');
assert.match(decodeURIComponent(pin!.mapUrl!), /새홀,37.62,127.21/);
assert.equal(buildConfigFromForm({ dashboard: oldVenue, form: { ...moved, kakaoMarkerTitle: '입구' } })
  .pageData?.kakaoMap?.markerTitle, '입구');

const personalized = asStored({ ...saved, metadata: {
  ...saved.metadata, title: '김도윤 ♥ 이서연', description: '직접 쓴 기본 설명',
  openGraph: { title: '소중한 분께', description: '김도윤님과 이서연님의 모바일 청첩장입니다.' },
  twitter: { title: '김도윤 · 이서연', description: '따로 쓴 카드 설명' },
} });
const beforeRename = buildManageFormFromDashboard(personalized);
const afterRename = suggestWeddingCopy({ ...beforeRename,
  groom: { ...beforeRename.groom, name: '정현' } }, beforeRename);
const cards = buildConfigFromForm({ dashboard: personalized, form: afterRename }).metadata!;
assert.equal(cards.title, '정현 ♥ 이서연');
assert.equal(cards.openGraph?.title, '소중한 분께');
assert.equal(cards.openGraph?.description, '정현님과 이서연님의 모바일 청첩장입니다.');
assert.equal(cards.twitter?.title, '정현 · 이서연');
assert.equal(cards.twitter?.description, '따로 쓴 카드 설명');
const manual = buildConfigFromForm({ dashboard: personalized, form: { ...afterRename, shareTitle: '새 공유 제목' } });
assert.equal(manual.metadata?.openGraph?.title, '새 공유 제목');

const withMusic = asStored({ ...saved, musicEnabled: true, musicTrackId: 'A',
  musicStoragePath: 'music/a.mp3', musicUrl: 'https://example.org/a.mp3' });
withMusic.page.features = { ...withMusic.page.features, showMusic: true };
const oldTrack = buildManageFormFromDashboard(withMusic);
assert.equal(buildConfigFromForm({ dashboard: withMusic, form: oldTrack }).musicUrl, 'https://example.org/a.mp3');
assert.equal(buildConfigFromForm({ dashboard: withMusic, form: { ...oldTrack,
  musicTrackId: 'B', musicStoragePath: 'music/b.mp3' } }).musicUrl, '');

const fifteenLines = Array.from({ length: 15 }, (_, i) => i === 4 ? '' : '안내 ' + (i + 1)).join('\n');
for (const field of ['venueGuide', 'wreathGuide'] as const) {
  const guides = [{ title: '방문 | 안내', content: fifteenLines }];
  const fromWeb = asStored({ ...saved, pageData: { ...saved.pageData, [field]: guides } });
  const opened = buildManageFormFromDashboard(fromWeb);
  assert.deepEqual(opened[field], guides, '웹에서 쓴 15줄은 하나의 안내여야 합니다.');
  const edited = [{ ...guides[0], content: fifteenLines + '\n1층 | 2층' }, { title: '주차', content: '지하\r\n2시간 무료' }];
  const config = buildConfigFromForm({ dashboard: fromWeb, form: { ...opened, [field]: edited } });
  assert.deepEqual(config.pageData?.[field], edited);
  const { content } = prepareLiveDraft(config, false);
  const preview = buildMobileDraftState(content, new Map());
  assert.deepEqual(preview.pageConfig.pageData?.[field], edited, '편집본에서도 내용, 줄바꿈과 항목 순서가 같아야 합니다.');
  assert.deepEqual(fromWeb.page.config.pageData?.[field], guides, '미리보기에서 원본이 변경되면 안 됩니다.');
  assert.deepEqual(buildManageFormFromDashboard(asStored(config))[field], edited);
  const existing = [...edited, ...edited];
  const older = asStored({ ...saved, pageData: { ...saved.pageData, [field]: existing } });
  assert.deepEqual(buildConfigFromForm({ dashboard: older, form: buildManageFormFromDashboard(older) }).pageData?.[field],
    existing, '추가 한도를 초과하는 기존 안내를 저장할 때 잘라내지 않습니다.');
}
{
  const free = ['지하철', '버스', '기타'].map(title => ({ title, content: fifteenLines }));
  let items: GuideRow[] = [...free];
  let manualTitles: string[] = [];
  const edit = () => guideEditor('venueGuide', items, manualTitles,
    labels => { manualTitles = labels; }, next => { items = next; });
  edit().fixed[3].setField(0, '서울 강동구 천호대로 1026-1');
  edit().fixed[2].setField(0, '1시간 30분');
  edit().fixed[2].setField(1, '입구에서 등록');
  edit().fixed[1].setField(0, '가상 공영주차장');
  edit().fixed[1].setField(2, '셔틀 10분');
  edit().fixed[0].setField(0, '만차 시\n별관 이용');
  assert.equal(items.length, 7);
  assert.deepEqual(edit().free, free);
  assert.deepEqual(edit().fixed[1].values, ['가상 공영주차장', '', '셔틀 10분', '']);
  const updated = buildConfigFromForm({ dashboard: savedDashboard, form: { ...reopenedForm, venueGuide: items } });
  assert.deepEqual(buildManageFormFromDashboard(asStored(updated)).venueGuide, items);
  const { content } = prepareLiveDraft(updated, false);
  assert.deepEqual(buildMobileDraftState(content, new Map()).pageConfig.pageData?.venueGuide, items);
  assert.equal(parkingAddress(items[3]), '서울 강동구 천호대로 1026-1');
  for (const content of ['주차는 서울 강동구 천호대로 1026-1', '가상동 1\n예시길 2', '02-111-2222', '주소 문의', '예시로 1 예시로 2']) {
    assert.equal(parkingAddress({ title: '가상 공영주차장 주소', content }), '');
  }
  edit().fixed[3].setField(0, '서울 가상구 가상로 100 (가상빌딩) 지하 2층');
  assert.equal(parkingAddress(items[3]), '서울 가상구 가상로 100 (가상빌딩) 지하 2층');
  assert.equal(edit().fixed[3].values[0], parkingAddress(items[3]));
  edit().updateFree(edit().free.filter((_, i) => i !== 1));
  assert.deepEqual(edit().free, [free[0], free[2]]);
  edit().fixed[0].editAsText();
  assert.equal(edit().free.length, 3);
  assert.ok(edit().fixed[0].blocked);
  edit().proposals[0].apply();
  assert.equal(edit().fixed[0].values[0], '만차 시\n별관 이용');
  edit().fixed[0].setField(0, '');
  assert.equal(items.length, 5);
  const legacy = { title: '주차', content: '원래 안내\n\n두 번째 문단' };
  items = [legacy];
  const proposal = edit().proposals[0];
  assert.equal(proposal.after.title, '주차 안내');
  assert.deepEqual(items, [legacy], 'Reading a proposal cannot change customer text');
  proposal.apply();
  assert.equal(edit().fixed[0].values[0], legacy.content);
  items = [legacy, { ...legacy }];
  assert.equal(edit().proposals.length, 0);
  assert.equal(edit().free.length, 2);
  items = [{ title: '공영주차장', content: '주차장명: 첫째\n주차장명: 둘째' }];
  assert.equal(edit().free.length, 1, 'Ambiguous compound rows remain free text');
  assert.equal(edit().proposals.length, 0);
}
{
  // A change outside these guides must preserve interleaved, incomplete and duplicate rows.
  const existing = {
    venueGuide: [
      { title: '주차', content: '  지하 | 외부\r\n\r\n도보 5분  ' },
      { title: '지하철', content: '  2호선' },
      { title: '주차 안내', content: '별관 이용' },
      { title: '지하철', content: '다른 출구\n안내' },
      { title: '버스', content: '' },
      { title: '', content: '종전 본문  ' },
    ],
    wreathGuide: [
      { title: '화환', content: '기존 문구 | 본관' },
      { title: '화환 안내', content: '1층\n\n접수' },
    ],
  };
  const dashboard = asStored({ ...saved, pageData: { ...saved.pageData, ...existing } });
  const form = buildManageFormFromDashboard(dashboard);
  const config = buildConfigFromForm({ dashboard, form: { ...form, ceremonyContact: '02-0000-0000' } });
  const { content } = prepareLiveDraft(config, false);
  const preview = buildMobileDraftState(content, new Map()).pageConfig;
  const reopened = buildManageFormFromDashboard(asStored(config));
  for (const key of ['venueGuide', 'wreathGuide'] as const) {
    assert.deepEqual(form[key], existing[key]);
    assert.deepEqual(config.pageData?.[key], existing[key]);
    assert.deepEqual(preview.pageData?.[key], existing[key]);
    assert.deepEqual(reopened[key], existing[key]);
  }
}
const clearedForm = { ...reopenedForm, weddingDateInput: '', weddingTimeInput: '' };
assert.ok(getWeddingDateTimeInputError(clearedForm, true));
assert.deepEqual(buildConfigFromForm({ dashboard: savedDashboard, form: clearedForm }).weddingDateTime, saved.weddingDateTime);
const rescheduled = buildConfigFromForm({
  dashboard: savedDashboard,
  form: { ...reopenedForm, weddingDateInput: '20290506', weddingTimeInput: '0930' },
});
assert.deepEqual(rescheduled.weddingDateTime, { year: 2029, month: 4, day: 6, hour: 9, minute: 30 });
assert.equal(rescheduled.pageData?.ceremonyTime, '오전 9:30');

for (const [dateInput, timeInput] of [['20270229', '1430'], ['20280431', '1430'], ['20280506', '2400'], ['20280506', '1460'], ['20280506', '']]) {
  const invalidForm = { ...newForm, weddingDateInput: dateInput, weddingTimeInput: timeInput, ceremonyAddress: '서울' };
  assert.ok(getWeddingDateTimeInputError(invalidForm), 'Invalid or incomplete dates must block regular editor saves');
  assert.ok(getOnboardingValidationMessage(1, invalidForm), 'Invalid dates must also block onboarding');
}
assert.equal(getWeddingDateTimeInputError(newForm), null, 'An empty draft may still save other fields');
assert.ok(getOnboardingValidationMessage(1, newForm), 'Onboarding still requires an event date');

const oldMobileDashboard = asStored({
  ...dashboard.page.config, date: '2027.05.06 오후 2시 30분',
  pageData: { ceremonyTime: '오후 2:30', ceremony: { time: '오후 2:30', location: '3층' } },
});
const oldMobileForm = buildManageFormFromDashboard(oldMobileDashboard);
assert.equal(oldMobileForm.weddingDateInput, '20270506');
assert.equal(oldMobileForm.weddingTimeInput, '1430');
const repaired = buildConfigFromForm({ dashboard: oldMobileDashboard, form: oldMobileForm });
assert.deepEqual(repaired.weddingDateTime, { year: 2027, month: 4, day: 6, hour: 14, minute: 30 });
assert.equal(repaired.pageData?.ceremony?.location, '3층');

const unknownLegacyDashboard = asStored({
  ...dashboard.page.config, date: '봄날의 예식',
  pageData: { ceremonyTime: '입장 시간 별도 안내', ceremony: { time: '현장 안내' } },
});
const unknownLegacyForm = buildManageFormFromDashboard(unknownLegacyDashboard);
const preserved = buildConfigFromForm({ dashboard: unknownLegacyDashboard, form: { ...unknownLegacyForm, venue: '새 장소' } });
assert.equal(preserved.date, '봄날의 예식');
assert.equal(preserved.pageData?.ceremonyTime, '입장 시간 별도 안내');
assert.equal(preserved.pageData?.ceremony?.time, '현장 안내');

const existingCustomDashboard = asStored({
  ...saved, date: '두 사람이 만나는 날',
  pageData: { ...saved.pageData, themeOverrides: { simple: { ceremony: { time: '오후 2시 반', location: '3층' } } } },
});
const existingCustomForm = buildManageFormFromDashboard(existingCustomDashboard);
const untouched = buildConfigFromForm({ dashboard: existingCustomDashboard, form: { ...existingCustomForm, venue: '새 장소' } });
assert.equal(untouched.date, '두 사람이 만나는 날');
assert.equal(untouched.pageData?.themeOverrides?.simple?.ceremony?.time, '오후 2시 반');
const updated = buildConfigFromForm({ dashboard: existingCustomDashboard, form: { ...existingCustomForm, weddingTimeInput: '1500' } });
assert.equal(updated.pageData?.themeOverrides?.simple?.ceremony?.time, '오후 3:00');
assert.equal(updated.pageData?.themeOverrides?.simple?.ceremony?.location, '3층');

const staleCalendarDashboard = asStored({
  ...saved, date: '2029년 5월 6일 일요일',
  pageData: { ceremonyTime: '오전 9:30', ceremony: { time: '오전 9:30' } },
});
const staleCalendarForm = buildManageFormFromDashboard(staleCalendarDashboard);
assert.equal(staleCalendarForm.weddingDateInput, '', 'A conflict must let the owner explicitly choose the intended date');
assert.equal(staleCalendarForm.weddingTimeInput, '');
assert.match(staleCalendarForm.legacyWeddingDateTimeLabel, /표지 2029년 5월 6일 일요일.*달력 2028년 2월 29일/);
const unrelatedSave = buildConfigFromForm({ dashboard: staleCalendarDashboard, form: { ...staleCalendarForm, venue: '새 예식장' } });
assert.equal(unrelatedSave.date, '2029년 5월 6일 일요일');
assert.deepEqual(unrelatedSave.weddingDateTime, saved.weddingDateTime);
const ownerCorrection = buildConfigFromForm({
  dashboard: staleCalendarDashboard,
  form: { ...staleCalendarForm, weddingDateInput: '20280229', weddingTimeInput: '1430' },
});
assert.equal(ownerCorrection.date, '2028년 2월 29일 화요일');
assert.equal(ownerCorrection.pageData?.ceremony?.time, '오후 2:30');

assert.match(editor, /accessibilityRole="progressbar"/);
assert.match(editor, /accessibilityValue=\{\{ min: 1, max: steps.length, now: activeStepIndex \+ 1 \}\}/);
assert.match(editor, /accessibilityLiveRegion="polite"/);
assert.match(editor, /styles.statusFlag/);
assert.match(editor, /onRequestClose=\{requestClose\}/);
assert.match(editor, /if \(keyboardVisible\) Keyboard.dismiss\(\)/);
assert.match(editor, /confirmation \?\? \(keyboardVisible \? keyboardActions : footer\)/);
assert.match(editor, /pointerEvents=\{busy \? 'none' : 'auto'\}/);
assert.match(editor, /onSaveCurrent/);
assert.match(editor, /단계를 옮겨도 입력값은 유지됩니다/);
assert.match(editor, /기기 임시본은 이 청첩장에 반영되지 않습니다/);
assert.match(editor, /statusTone === 'danger'/);

assert.match(basic, /onUpdatePersonField/);
assert.match(basic, /onUpdateParentField/);
assert.match(basic, /label="신랑 이름 \(필수\)"/);
assert.match(basic, /label="신부 이름 \(필수\)"/);
assert.match(basic, /title="연락처·가족 정보 \(선택\)"/);
assert.ok(basic.indexOf('label="신부 이름') < basic.indexOf('label="청첩장 제목"'));
assert.match(basic, /공개할 연락처/);
assert.doesNotMatch(basic, /초대장 상단에 표시|청첩장 첫 화면에 전할/);
assert.match(schedule, /<WeddingDateTimeFields/);
assert.match(onboarding, /<WeddingDateTimeFields/);
assert.match(dateTimeFields, /<WeddingCalendarPicker/);
assert.match(dateTimeFields, /<WeddingTimePicker/);
assert.match(dateTimeFields, /숫자로 직접 입력/);
assert.match(dateTimeFields, /label="예식 날짜"[\s\S]*keyboardType="number-pad"/);
assert.match(dateTimeFields, /label="예식 시간"[\s\S]*keyboardType="number-pad"/);
assert.match(schedule, /피로연 안내/);
assert.ok(schedule.indexOf('value={form.venue}') < schedule.indexOf('value={form.ceremonyTimeNote}'));
assert.match(basic, /nextInput=\{\(\) => titleInput.current\?\.focus\(\)\}/);
assert.match(location, /autoFocus=\{reviewTarget === 'address'\}/);
assert.match(greeting, /<Disclosure title="기본형 줄바꿈 미리보기"/);
for (const field of ['venue', 'ceremonyLocation', 'receptionTime', 'receptionLocation']) {
  assert.ok(schedule.includes(`onUpdateField('${field}', value)`), `Schedule must preserve ${field}`);
}
assert.match(location, /onSearchAddress\(\)/);
assert.match(location, /hasValidCoordinates\(mapLatitude, mapLongitude\)/);
assert.match(location, /onOpenMapUrl\(\)/);
assert.match(location, /title="지도 연결 확인"/);
assert.match(location, /입력한 주소로 위치 검색/);
assert.match(location, /form\.ceremonyLocation/);
assert.match(greeting, /줄바꿈 미리보기/);
assert.match(greeting, /AccountRowsEditor label="신랑측 계좌"/);
assert.match(greeting, /AccountRowsEditor label="신부측 계좌"/);
assert.match(location, /GuideRowsEditor label="교통 안내"/);
assert.match(location, /GuideRowsEditor label="화환 안내"/);
assert.doesNotMatch(greeting, /venueGuide|wreathGuide/);
assert.match(rows, /multilineColumn=\{1\}/);
assert.match(rows, /multiline=\{column === multilineColumn\}/);
assert.match(rows, /updateEditorCell\(value, row, column, next\)/);
assert.match(rows, /removeEditorRow\(value, row\)/);
assert.match(rows, /appendEditorRow\(value\)/);
assert.match(greeting, /title="축의금·계좌 정보 \(선택\)"/);
assert.match(location, /title="교통·화환 안내 \(선택\)"/);
assert.match(rows, /이 항목 삭제/);

assert.match(images, /assetKind === 'cover' \? manageStyles.coverPreviewFrame : manageStyles.sharePreviewFrame/);
assert.match(images, /onMoveGalleryImage\(index, 'up'\)/);
assert.match(images, /onMoveGalleryImage\(index, 'down'\)/);
assert.match(images, /onRemoveSingleImage\(assetKind\)/);
assert.match(images, /!!previewUrl && \([\s\S]*?<Disclosure[\s\S]*?variant="danger"[\s\S]*?onRemoveSingleImage\(assetKind\)/);
assert.match(images, /대표 사진 등록/);
assert.ok(images.indexOf('갤러리 사진 (') < images.indexOf('title="공유용 이미지'));
assert.match(images, /onRemoveGalleryImage\(index\)/);
assert.match(styles, /coverPreviewFrame:\s*\{[^}]*aspectRatio:\s*4 \/ 5/);
assert.match(styles, /sharePreviewFrame:\s*\{[^}]*aspectRatio:\s*1200 \/ 630/);
assert.match(styles, /galleryPreviewFrame:\s*\{[^}]*aspectRatio:\s*4 \/ 5/);
assert.match(images, /fit="contain"/);
assert.match(images, /title="공유용 이미지 \(선택\)"/);
assert.match(images, /사진 교체/);
assert.match(styles, /galleryCardBody/);

assert.match(music, /<Switch accessibilityLabel="배경음악 사용" value=\{form.musicEnabled\}/);
assert.match(music, /onValueChange=\{onSetMusicEnabled\}/);
assert.match(music, /onSelectMusicCategory\(category.id\)/);
assert.match(music, /onSelectMusicTrack\(track.id\)/);
assert.match(music, /onUpdateField\('musicVolume', value\)/);
assert.match(music, /선택됨/);
assert.match(music, /form.musicEnabled \? \(/);
assert.ok(music.indexOf('<MusicAudition ') < music.indexOf('title={form.musicTrackId'));
assert.match(music, /defaultExpanded=\{!form.musicTrackId/);
const audition = read('apps/mobile/src/features/manage/components/MusicAudition.tsx');
assert.match(music, /!previewOpen[\s\S]*<MusicAudition key=\{form.musicTrackId\}/);
assert.match(audition, /maximumValue=\{100\}/);
assert.match(audition, /onChange\(String\(next \/ 100\)\)/);
assert.match(audition, /status.currentTime >= 15/);
assert.match(audition, /state !== 'active'/);
assert.match(editor, /편집본 미리보기/);
assert.match(editor, /저장본 미리보기/);
assert.match(settings, /<ShareCardPreview/);
assert.match(settings, /<WeddingReview/);
const weddingReview = read('apps/mobile/src/features/manage/components/WeddingReview.tsx');
assert.match(weddingReview, /\.\.\.missing, \.\.\.rows.filter/);
assert.match(weddingReview, /onReviewStep\?\.\(item.step, item.target\)/);
assert.match(weddingReview, /!automaticWeddingCopy\(form\).displayName/);
assert.match(weddingReview, /form.groom.name.*form.bride.name/);
assert.match(settings, /현재 .*최종 저장 후/);
assert.match(settings, /listAvailableInvitationIntroPresets\(eventType\)/);
assert.match(settings, /visiblePresets\.map\(\(preset\)/);
assert.doesNotMatch(settings, /WEDDING_INTRO_OPTIONS\.map/);
assert.match(settings, /WEDDING_INTRO_OPTIONS\.find/);
assert.match(settings, /onSetIntroPresetId\(preset\.id\)/);
assert.match(settings, /onPreviewIntroPreset\(preset\.id\)/);
assert.match(settings, /onSetIntroPresetId\('none'\)/);
assert.match(settings, /savedPublished \? '공개' : '비공개'/);
assert.match(settings, /저장 예정:/);
assert.match(settings, /onSetPublished\(true\)/);
assert.match(settings, /onSetPublished\(false\)/);
assert.match(settings, /title="인트로 GIF \(선택\)"/);
assert.match(settings, /공개 선택/);
assert.match(settings, /비공개 선택/);
assert.match(manage, /onClose=\{\(\) => void handleCloseEditorModal\(\)\}/);
assert.match(manage, /isFormDirty/);
assert.match(manage, /handleSaveEditor/);
assert.match(manage, /onSaveCurrent=\{\(\) => void handleSaveEditor/);
assert.ok(manage.indexOf('{notice ? <AppText accessibilityRole="alert"') <
  manage.indexOf('<ManageEditorStepContent'), 'Save failures should be visible above form fields');
assert.match(capture, /'editor-intro-closed'/);
assert.match(capture, /'editor-save-error'/);

assert.match(fixture, /resolveCaptureStepIndex/);
assert.match(fixture, /onSetIntroPresetId=/);
assert.match(fixture, /eventType=\{legacyEvent \? 'birthday' : 'wedding'\}/);
assert.match(fixture, /weddingIntroEditor=\{\{ initialDesign: 'simple'/);
assert.match(capture, /'editor-review', 'settings'/);
assert.ok(capture.includes("'인트로 GIF (선택)'"));
assert.match(fixture, /EDITOR_STEPS.findIndex/);
for (const step of ['schedule', 'location', 'greeting', 'images', 'music']) {
  assert.ok(capture.includes(`'editor-${step}'`), `Android screenshot must cover ${step}`);
}
assert.match(capture, /editor-fixture/);
assert.match(capture, /editor-intro/);
assert.match(capture, /'editor-location', 'location', \['청첩장 편집', '예식장 주소', '입력한 주소로 위치 검색'\]/);
console.log('Mobile stage 4 editor design and 7-step capture contracts passed');
