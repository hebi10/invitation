import assert from 'node:assert/strict';
import { register } from 'node:module';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createInitialWizardConfig } from '../src/app/page-wizard/pageWizardData.ts';

Object.assign(globalThis, { React });
register(new URL('./test-css-module-loader.mjs', import.meta.url), import.meta.url);

const { PersonEditorCard, GuideSectionPanel, AccountSectionPanel } = await import(
  '../src/app/page-wizard/pageWizardEditorPanels.tsx'
);
const { default: BasicStep } = await import('../src/app/page-wizard/steps/BasicStep.tsx');
const { default: ExtraStep } = await import('../src/app/page-wizard/steps/ExtraStep.tsx');
const { default: GreetingStep } = await import('../src/app/page-wizard/steps/GreetingStep.tsx');
const { default: ScheduleStep } = await import('../src/app/page-wizard/steps/ScheduleStep.tsx');
const { default: VenueStep } = await import('../src/app/page-wizard/steps/VenueStep.tsx');
const noop = () => {};
const openDisclosures = (html: string) => (html.match(/<details[^>]*\bopen(?:=|\s|>)/g) ?? []).length;

const person = {
  name: '김신랑', order: '장남', phone: '',
  father: { relation: '부', name: '김아버지', phone: '010-1111-2222' },
  mother: { relation: '모', name: '이어머니', phone: '' },
};
const family = renderToStaticMarkup(React.createElement(PersonEditorCard, {
  role: 'groom', label: '신랑측 가족 정보', person, disabled: false,
  nameReadOnly: true, onPersonFieldChange: noop, onParentFieldChange: noop,
}));
assert.match(family, /aria-expanded="false"/, 'Family starts collapsed even when populated');
assert.match(family, /김아버지 · 이어머니/);
assert.doesNotMatch(family, /<details|선택/);
for (const value of ['김아버지', '이어머니', '010-1111-2222']) {
  assert.ok(family.includes(`value="${value}"`), 'Collapsing must retain saved input values');
}

const guides = renderToStaticMarkup(React.createElement(GuideSectionPanel, {
  kind: 'venueGuide', title: '교통 안내', description: '', disabled: false,
  items: [{ title: '주차 안내', content: '주차장을 이용해 주세요.' }, { title: '', content: '' }],
  onAdd: noop, onRemove: noop, onChange: noop,
}));
assert.equal(openDisclosures(guides), 1, 'Only the new empty guide starts open');
const guideDisclosures = guides.match(/<details\b[^>]*>/g) ?? [];
assert.equal(guideDisclosures.length, 2);
assert.doesNotMatch(guideDisclosures[0], /\bopen=/, 'Existing guide starts collapsed');
assert.match(guideDisclosures[1], /\bopen=/, 'New empty guide starts expanded');
assert.match(guides, /<details[^>]*><summary[^>]*>[\s\S]*?주차 안내/);
assert.ok(guides.includes('주차장을 이용해 주세요.'), 'Existing guide content remains editable');

const complete = { bank: '국민은행', accountNumber: '001-234', accountHolder: '김신랑' };
const renderAccount = (account: typeof complete) => renderToStaticMarkup(React.createElement(AccountSectionPanel, {
  kind: 'groomAccounts', title: '신랑측 계좌', description: '', disabled: false,
  accounts: [account], onAdd: noop, onRemove: noop, onChange: noop,
}));
const account = renderAccount(complete);
assert.equal(openDisclosures(account), 0, 'Complete accounts start collapsed');
assert.match(account, /김신랑 · 국민은행/);
assert.ok(account.includes('value="001-234"'), 'Leading zeroes remain in the editable account number');
for (const field of ['bank', 'accountNumber', 'accountHolder'] as const) {
  assert.equal(openDisclosures(renderAccount({ ...complete, [field]: ' ' })), 1,
    `Missing ${field} must leave the incomplete account open`);
}

const config = createInitialWizardConfig('wedding');
const initial = createInitialWizardConfig('wedding');
const renderExtra = (
  form: typeof config,
  mode: 'guides' | 'accounts',
  guideTab?: 'parking' | 'wreath',
) => renderToStaticMarkup(React.createElement(ExtraStep, {
  formState: form, previewFormState: form, mode, guideTab, updateForm: noop,
  onAccountChange: noop, onAccountAdd: noop, onAccountRemove: noop,
  onGuideAdd: noop, onGuideChange: noop, onGuideRemove: noop, onGuideTemplateApply: noop,
}));
const renderFamily = () => renderToStaticMarkup(React.createElement(GreetingStep, {
  formState: config, previewFormState: config, mode: 'family', updateForm: noop,
  onPersonFieldChange: noop, onParentFieldChange: noop,
}));
config.couple.groom = person;
config.pageData = { ...config.pageData, showGroomFamily: false, showBrideFamily: true };
const families = renderFamily();
assert.equal((families.match(/role="switch"/g) ?? []).length, 2);
assert.match(families, /aria-label="신랑측 가족 정보 표시"[^>]*aria-checked="false"/);
assert.match(families, /aria-label="신부측 가족 정보 표시"[^>]*aria-checked="true"/);
assert.match(families, /전화·문자 버튼/);
assert.doesNotMatch(families, /선택/);
assert.match(families, /value="010-1111-2222"/, '숨겨도 편집기의 연락처는 보존합니다.');

const renderSchedule = (mode: 'primary' | 'details') => renderToStaticMarkup(React.createElement(ScheduleStep, {
  formState: config, previewFormState: config, mode, updateForm: noop,
  currentWeddingSummary: '', onDateInputChange: noop, onTimeInputChange: noop,
}));
assert.match(renderSchedule('primary'), /type="date"/);
assert.doesNotMatch(renderSchedule('primary'), /피로연/);
assert.match(renderSchedule('details'), /층·홀 이름[\s\S]*피로연 시간/);
assert.doesNotMatch(renderSchedule('details'), /<details|type="date"/);
const venue = renderToStaticMarkup(React.createElement(VenueStep, {
  formState: config, previewFormState: config, updateForm: noop,
  isSearchingAddress: false, onSearchAddress: noop,
}));
assert.match(venue, /지도 위치 확인/);
assert.doesNotMatch(venue, /<details|오시는 길 안내 문구/);
const parking = renderExtra(config, 'guides', 'parking');
for (const field of ['주차 방법', '주차장명', '가까운 주차구역', '이동 시간', '도보 이동', '무료 주차 시간',
  '등록 방법', '복사할 주차장 주소', '교통 직접 입력', '오시는 길 안내 문구']) {
  assert.ok(parking.includes(field), field);
}
assert.doesNotMatch(parking, /화환 접수 안내|화환 안내 표시|<details/);
assert.doesNotMatch(renderExtra(createInitialWizardConfig('first-birthday'), 'guides'), /복사할 주차장 주소|화환 접수 안내/);
assert.match(renderExtra(initial, 'guides', 'wreath'), /aria-checked="false"/);
config.pageData.wreathGuide = [
  { title: '화환 안내', content: '리본 없이 부탁드립니다.' },
  { title: '배송지', content: '1층 로비' },
];
const wreath = renderExtra(config, 'guides', 'wreath');
assert.match(wreath, /aria-checked="true"/);
assert.match(wreath, /data-preview-step="wreath"/);
assert.match(wreath, /aria-pressed="true"[^>]*>직접 입력<\/button>/);
assert.doesNotMatch(wreath, /<details/);
assert.doesNotMatch(wreath, /주차 방법|교통 직접 입력/);
for (const text of ['정중히 사양', '화환 접수 가능', '직접 입력', '화환 접수 안내', '화환 직접 입력', '리본 없이 부탁드립니다.', '1층 로비']) {
  assert.ok(wreath.includes(text), text);
}
config.pageData.showWreathGuide = false;
assert.match(renderExtra(config, 'guides', 'wreath'), /aria-checked="false"/);
config.pageData.showWreathGuide = true;
assert.equal(renderExtra(config, 'guides', 'wreath'), wreath);
config.pageData.wreathGuide = [
  { title: '화환', content: '첫 번째 안내 원문' },
  { title: '화환', content: '두 번째 안내 원문' },
];
const legacyWreath = renderExtra(config, 'guides', 'wreath');
assert.match(legacyWreath, /첫 번째 안내 원문[\s\S]*두 번째 안내 원문/);
assert.equal((legacyWreath.match(/정중히 사양/g) ?? []).length, 2);

const hidden = renderExtra(initial, 'accounts');
assert.match(hidden, /계좌번호\(마음 전하실 곳\) 표시/);
assert.match(hidden, /aria-checked="false"/);
assert.doesNotMatch(hidden, /inputMode="numeric"/i);
config.pageData.showAccounts = true;
const accountStep = renderExtra(config, 'accounts');
assert.match(accountStep, /aria-checked="true"/);
assert.equal((accountStep.match(/<input[^>]*inputMode="numeric"/gi) ?? []).length, 2);
assert.match(accountStep, /placeholder="예: 김신랑"/);
assert.match(accountStep, /placeholder="예: 한신부"/);
assert.doesNotMatch(accountStep, /항목 삭제하기|등록된 계좌가 없습니다|선택/);
assert.deepEqual(config.pageData.giftInfo?.groomAccounts, []);
assert.deepEqual(config.pageData.giftInfo?.brideAccounts, []);
config.pageData.giftInfo = { groomAccounts: [complete], brideAccounts: [] };
config.pageData.showAccounts = false;
assert.doesNotMatch(renderExtra(config, 'accounts'), /001-234/);
config.pageData.showAccounts = true;
assert.match(renderExtra(config, 'accounts'), /value="001-234"/);
config.pageData.giftInfo = { groomAccounts: [complete, complete, complete], brideAccounts: [complete, complete, complete] };
const fullAccounts = renderExtra(config, 'accounts');
assert.equal((fullAccounts.match(/<input[^>]*inputMode="numeric"/gi) ?? []).length, 6);
assert.equal((fullAccounts.match(/<button[^>]*disabled=""[^>]*>계좌 추가 \(3\/3\)/g) ?? []).length, 2);
const renderNames = (groom: string, bride: string) => {
  config.couple.groom.name = groom;
  config.couple.bride.name = bride;
  return renderToStaticMarkup(React.createElement(BasicStep, {
    formState: config, previewFormState: config, updateForm: noop, onPersonFieldChange: noop,
  }));
};
for (const [groom, bride] of [['김신랑', '이신부'], ['박새이름', '최새이름'], ['', '']]) {
  const names = renderNames(groom, bride);
  assert.equal((names.match(/필수/g) ?? []).length, 2);
  assert.doesNotMatch(names, /선택/);
  assert.match(names, /placeholder="예: 김신랑"/);
  assert.match(names, /placeholder="예: 한신부"/);
  assert.ok(names.includes(`value="${groom}"`));
  assert.ok(names.includes(`value="${bride}"`));
}

assert.doesNotMatch(renderNames('신랑 입력 전', '신부 입력 전'), /입력 전/);
const greeting = renderToStaticMarkup(React.createElement(GreetingStep, {
  mode: 'greeting', formState: config, previewFormState: config, updateForm: noop,
  onPersonFieldChange: noop, onParentFieldChange: noop,
}));
assert.match(greeting, /예시 문구가 자동으로 입력됩니다/);
assert.match(greeting, /서명은 비워 두면 청첩장에 표시되지 않습니다/);
assert.doesNotMatch(greeting, /필수/);

console.log('wizard editor disclosure rendering checks passed');
