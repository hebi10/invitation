import assert from 'node:assert/strict';

import { buildStepValidation, createInitialWizardConfig, isValidPhone, prepareWizardConfigForSave } from '../src/app/page-wizard/pageWizardData.ts';
import { createWizardFormActions } from '../src/app/page-wizard/pageWizardFormActions.ts';
import { guideEditor } from '../src/contracts/weddingGuide.ts';
import type { EventTypeKey } from '../src/lib/eventTypes.ts';

function editor(eventType: EventTypeKey = 'wedding') {
  const draft = createInitialWizardConfig(eventType);
  const actions = createWizardFormActions({ eventType, updateForm: update => update(draft) });
  return { draft, actions };
}

// Name changes must keep automatic labels current without replacing authored copy.
const wedding = editor();
wedding.draft.couple.groom.name = '서준';
wedding.draft.couple.bride.name = '하은';
wedding.draft.displayName = '서준 ♥ 하은';
wedding.draft.description = '직접 작성한 초대 문구';
wedding.draft.pageData!.greetingMessage = '두 사람이 함께 작성한 인사';
wedding.draft.pageData!.greetingAuthor = '서준 · 하은';
wedding.actions.handlePersonFieldChange('groom', 'name', '도윤');
assert.equal(wedding.draft.groomName, '도윤');
assert.equal(wedding.draft.displayName, '도윤 ♥ 하은');
assert.equal(wedding.draft.pageData!.greetingAuthor, '도윤 · 하은');
assert.equal(wedding.draft.description, '직접 작성한 초대 문구');
assert.equal(wedding.draft.pageData!.greetingMessage, '두 사람이 함께 작성한 인사');
wedding.draft.displayName = '우리의 결혼식';
wedding.actions.handlePersonFieldChange('bride', 'name', '수빈');
assert.equal(wedding.draft.displayName, '우리의 결혼식');

const imported = editor();
const { draft: fromApp, actions } = imported;
fromApp.couple.groom.name = '도윤';
fromApp.couple.bride.name = '수빈';
fromApp.displayName = '도윤 · 수빈';
fromApp.description = '도윤님과 수빈님의 모바일 청첩장입니다.';
for (const card of [fromApp.metadata, fromApp.metadata.openGraph, fromApp.metadata.twitter]) {
  card.title = fromApp.displayName;
  card.description = fromApp.description;
}
fromApp.metadata.twitter.description = '바꾸지 않을 설명';
actions.handlePersonFieldChange('groom', 'name', '서준');
const renamed = prepareWizardConfigForSave(fromApp, 'example');
assert.equal(renamed.displayName, '서준 · 수빈');
assert.equal(renamed.metadata.openGraph.title, '서준 · 수빈');
assert.equal(renamed.metadata.description, '서준님과 수빈님의 모바일 청첩장입니다.');
assert.equal(renamed.metadata.twitter.description, '바꾸지 않을 설명');
assert.equal(renamed.metadata.twitter.title, '서준 · 수빈');
fromApp.metadata.title = '우리만의 결혼식';
fromApp.metadata.openGraph.title = '우리만의 결혼식';
actions.handlePersonFieldChange('groom', 'name', '서진');
assert.equal(fromApp.metadata.title, '우리만의 결혼식');
assert.equal(fromApp.metadata.openGraph.title, '우리만의 결혼식');
for (const number of ['', '1588-0000', '010-1234-5678', '02-123-4567', '+82 10 1234 5678']) {
  assert.equal(isValidPhone(number), true, number);
}
for (const number of ['123', '02-1234-5678 내선 1', '1234+56789', '번호 01012345678']) {
  assert.equal(isValidPhone(number), false, number);
}
const basic = () => buildStepValidation('basic', 'simple', fromApp, {} as Parameters<typeof buildStepValidation>[3]);
actions.handlePersonFieldChange('bride', 'phone', '123');
assert.equal(basic().valid, false);
actions.handlePersonFieldChange('bride', 'phone', '');
actions.handleParentFieldChange('groom', 'mother', 'phone', '123');
assert.equal(basic().valid, false);
actions.handleParentFieldChange('groom', 'mother', 'phone', '010-0000-0000');
assert.equal(basic().valid, true);

// Shared wizard actions must preserve the distinct identity of each event type.
for (const eventType of ['first-birthday', 'birthday', 'opening', 'general-event'] as const) {
  const { draft, actions } = editor(eventType);
  actions.handleSlugPrimaryKoreanNameChange('새로운 이름');
  assert.equal(draft.displayName, '새로운 이름');
  assert.equal(draft.metadata.title, '새로운 이름');
  assert.equal(draft.metadata.openGraph.title, '새로운 이름');
  if (eventType === 'first-birthday' || eventType === 'birthday') {
    assert.equal(draft.brideName, '');
  }
  if (eventType === 'first-birthday') {
    assert.equal(draft.groomName, '');
    assert.equal(draft.pageData!.greetingAuthor, '아빠 · 엄마');
  }
  if (eventType === 'opening') {
    assert.equal(draft.pageData!.venueName, '새로운 이름');
  }
}

const mixed = editor().draft;
const details = mixed.pageData!;
details.venueGuide = ['지하철', '버스', '별도 안내'].map(title => ({ title, content: '첫 줄\n\n둘째 줄 | 셋째 줄' }));
details.wreathGuide = ['수령 장소', '배송 시간', '기존 제목'].map(title => ({ title, content: '원문' }));
for (const kind of ['venueGuide', 'wreathGuide'] as const) {
  const compose = () => guideEditor(kind, details[kind]!, [], () => {}, rows => { details[kind] = rows; });
  const slots = compose().fixed;
  slots.forEach((slot, i) => {
    const example = slot.id === 'address' ? '서울 가상구 가상대로 1 (주차동)' : '입력한 ' + slot.title;
    compose().fixed[i].setField(0, example);
  });
  assert.equal(compose().free.length, 3);
  assert.equal(details[kind]!.length, 3 + slots.length);
  const roundTrip = prepareWizardConfigForSave(mixed, 'example').pageData!;
  assert.deepEqual(roundTrip[kind], details[kind], 'Keep all dedicated and free guides on web save');
}

const guides = editor();
guides.draft.pageData!.venueGuide = [
  { title: '기존 안내', content: '보존할 내용' },
  { title: ' ', content: '' },
];
guides.actions.handleGuideTemplateApply('venueGuide', '주차', '2시간 무료');
assert.deepEqual(guides.draft.pageData!.venueGuide, [
  { title: '기존 안내', content: '보존할 내용' },
  { title: '주차', content: '2시간 무료' },
]);
guides.actions.handleGuideAdd('venueGuide');
guides.actions.handleGuideChange('venueGuide', 2, 'title', '교통');
guides.actions.handleGuideChange('venueGuide', 2, 'content', '도보 5분');
guides.actions.handleGuideAdd('venueGuide');
guides.actions.handleGuideTemplateApply('venueGuide', '네 번째', '추가 불가');
assert.equal(guides.draft.pageData!.venueGuide.length, 3);
assert.equal(guides.draft.pageData!.venueGuide[2].title, '교통');
guides.actions.handleGuideRemove('venueGuide', 1);
assert.deepEqual(guides.draft.pageData!.venueGuide.map(item => item.title), ['기존 안내', '교통']);

const accounts = editor();
const accountsValid = () => buildStepValidation('extra', 'simple', accounts.draft, {} as Parameters<typeof buildStepValidation>[3]).valid;
assert.ok(accountsValid(), '양측 계좌를 모두 비워 둘 수 있습니다.');
accounts.actions.handleAccountChange('brideAccounts', 0, 'accountNumber', '001-002-030');
assert.equal(accounts.draft.pageData?.giftInfo?.brideAccounts?.[0]?.accountNumber, '001-002-030',
  '추가 버튼을 누르지 않고 첫 계좌번호부터 입력할 수 있습니다.');
assert.equal(accountsValid(), false, '은행과 예금주가 빠진 계좌는 저장할 수 없습니다.');
accounts.actions.handleAccountChange('brideAccounts', 0, 'bank', '가상은행');
accounts.actions.handleAccountChange('brideAccounts', 0, 'accountHolder', '신부');
assert.ok(accountsValid());
const gift = prepareWizardConfigForSave(accounts.draft, 'example').pageData?.giftInfo;
assert.deepEqual(gift?.groomAccounts, []);
assert.deepEqual(gift?.brideAccounts, [{ bank: '가상은행', accountNumber: '001-002-030', accountHolder: '신부' }]);
accounts.actions.handleAccountRemove('brideAccounts', 0);
assert.deepEqual(accounts.draft.pageData?.giftInfo?.brideAccounts, []);
accounts.draft.pageData!.giftInfo = undefined;
accounts.actions.handleAccountChange('groomAccounts', 0, 'bank', '가상은행');
assert.equal(accounts.draft.pageData?.giftInfo?.groomAccounts?.[0].bank, '가상은행',
  '저장된 계좌 설정이 없는 기존 청첩장에서도 첫 입력을 유지해야 합니다.');
accounts.draft.pageData!.giftInfo = { groomAccounts: [], brideAccounts: [] };
for (let count = 0; count < 4; count += 1) accounts.actions.handleAccountAdd('groomAccounts');
assert.equal(accounts.draft.pageData!.giftInfo.groomAccounts!.length, 3);
accounts.actions.handleAccountChange('groomAccounts', 0, 'accountNumber', '001-002-030');
assert.equal(accounts.draft.pageData!.giftInfo.groomAccounts![0].accountNumber, '001-002-030');
assert.deepEqual(accounts.draft.pageData!.giftInfo.brideAccounts, []);
accounts.actions.handleAccountRemove('groomAccounts', 1);
assert.equal(accounts.draft.pageData!.giftInfo.groomAccounts!.length, 2);

console.log('wizard form action identity, authored copy, guide limits and account preservation checks passed');
