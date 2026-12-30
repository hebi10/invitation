import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { EVENT_TYPE_KEYS } from '../src/lib/eventTypes.ts';
import { getInvitationPublicAccessState } from '../src/lib/invitationPublicAccess.ts';
import {
  createInitialWizardConfig,
  getWizardSteps,
} from '../src/app/page-wizard/pageWizardData.ts';
import {
  buildWizardSections,
  findWizardSectionByStepKey,
  flattenWizardSectionStepKeys,
  getAdjacentWizardSection,
  getWizardSectionValidation,
} from '../src/app/page-wizard/pageWizardSections.ts';
import { revealWizardStep } from '../src/app/page-wizard/pageWizardFocus.ts';
import {
  hasMeaningfulInputForWizardStep,
  getWizardSaveStatusLabel,
  getWizardSectionStatus,
  markWizardStepInteraction,
  resolveWizardSelectionInteraction,
  resolveWizardSaveStatus,
  resolveWizardPublishedState,
  getWizardPublicationSaveMessage,
  buildWizardReviewFacts,
} from '../src/app/page-wizard/pageWizardWorkspaceState.ts';
import { getSelectedTemplateLabel } from '../src/app/page-wizard/pageWizardTemplateSelection.ts';

for (const eventType of EVENT_TYPE_KEYS) {
  for (const includeSetupSteps of [true, false]) {
    for (const includeEventTypeStep of [true, false]) {
      const steps = getWizardSteps({
        eventType,
        includeSetupSteps,
        includeEventTypeStep,
      });
      const sections = buildWizardSections(steps, eventType);
      const flattened = flattenWizardSectionStepKeys(sections);

      assert.deepEqual(
        flattened,
        steps.map((step) => step.key),
        `${eventType} 단계 순서와 작업 영역 순서가 같아야 합니다.`
      );
      assert.equal(
        new Set(flattened).size,
        flattened.length,
        `${eventType} 단계가 작업 영역에 중복되면 안 됩니다.`
      );
      assert.ok(
        sections.length > 0 && sections.length <= (eventType === 'wedding' ? 9 : 7),
        `${eventType} 작업 영역 개수가 허용 범위 안이어야 합니다.`
      );
      assert.equal(sections.filter(section => section.id === 'intro').length, 1,
        `${eventType} 인트로 선택은 독립 작업 영역이어야 합니다.`);
      assert.equal(findWizardSectionByStepKey(sections, 'intro')?.steps.length, 1,
        `${eventType} 인트로 선택은 음악이나 사진 단계와 분리해야 합니다.`);
      assert.equal(
        sections.every((section) => section.steps.length > 0),
        true,
        `${eventType} 빈 작업 영역은 표시하면 안 됩니다.`
      );
    }
  }
}

const weddingSteps = getWizardSteps({
  eventType: 'wedding',
  includeSetupSteps: true,
  includeEventTypeStep: false,
});
const weddingSections = buildWizardSections(weddingSteps);
const customerSteps = getWizardSteps({ eventType: 'wedding', includeSetupSteps: false });
const customerSections = buildWizardSections(customerSteps, 'wedding');
assert.deepEqual(customerSections.map(section => section.id), ['basic', 'schedule', 'greeting', 'media', 'intro', 'music', 'accounts', 'review'], '고객이 사진, 인트로, 음악, 계좌를 각각 찾을 수 있어야 합니다.');
assert.equal(customerSections.some(section => section.id === 'setup'), false,
  '고객 편집에는 시작 설정이 없어야 합니다.');
assert.equal(customerSections[0].id, 'basic', '고객은 이름을 편집할 기본 정보부터 시작합니다.');
assert.equal(getAdjacentWizardSection(customerSections, 'media', 1)?.id, 'intro',
  '사진 저장 후에는 독립 인트로 선택 단계로 이동합니다.');
assert.equal(getAdjacentWizardSection(customerSections, 'intro', -1)?.id, 'media');
assert.equal(getAdjacentWizardSection(customerSections, 'intro', 1)?.id, 'review',
  '인트로 확인 후에는 음악과 계좌를 거치지 않고 최종 확인으로 이동합니다.');
assert.equal(getAdjacentWizardSection(customerSections, 'review', -1)?.id, 'intro',
  '최종 확인의 이전 버튼은 인트로 단계로 돌아갑니다.');
for (const optionalSection of ['music', 'accounts'] as const) {
  assert.equal(getAdjacentWizardSection(customerSections, optionalSection, 1)?.id, 'review',
    '선택 설정 저장 후에는 최종 확인으로 이동합니다.');
  assert.equal(getAdjacentWizardSection(customerSections, optionalSection, -1)?.id, 'intro',
    '선택 설정 이전 버튼은 기본 작성 흐름으로 돌아갑니다.');
}
assert.deepEqual(customerSections.flatMap(section => section.steps.map(step => step.key)),
  customerSteps.map(step => step.key), '시작 설정을 숨겨도 고객 편집 단계가 누락되면 안 됩니다.');
const setupSection = weddingSections.find((section) => section.id === 'setup');

assert.ok(setupSection, 'wedding create wizard should provide the setup section');
assert.equal(findWizardSectionByStepKey(weddingSections, 'slug')?.id, 'setup');
assert.equal(getAdjacentWizardSection(weddingSections, 'setup', -1), null);
assert.equal(getAdjacentWizardSection(weddingSections, 'setup', 1)?.id, 'basic');

const setupValidation = getWizardSectionValidation(setupSection, (stepKey) =>
  stepKey === 'slug'
    ? { valid: false, messages: ['페이지 주소를 확인해 주세요.'] }
    : { valid: true, messages: [] }
);

assert.deepEqual(setupValidation.invalidStepKeys, ['slug']);
assert.deepEqual(setupValidation.messages, ['페이지 주소를 확인해 주세요.']);
assert.equal(setupValidation.valid, false);

assert.equal(
  resolveWizardSaveStatus({
    isSaving: false,
    hasUnsavedChanges: true,
    lastSavedAt: new Date('2026-08-03T00:00:00.000Z'),
    notice: null,
  }),
  'dirty',
  'saved pages with new edits must show a dirty state'
);
assert.equal(
  resolveWizardSaveStatus({
    isSaving: true,
    hasUnsavedChanges: true,
    lastSavedAt: null,
    notice: null,
  }),
  'saving',
  'saving must take priority over dirty state'
);
assert.equal(
  resolveWizardSaveStatus({
    isSaving: false,
    hasUnsavedChanges: true,
    lastSavedAt: null,
    notice: { tone: 'error', message: '저장 실패', source: 'save' },
  }),
  'error',
  'save failures must take priority over dirty state'
);

assert.equal(getWizardSaveStatusLabel('idle'), '편집 준비됨');
assert.equal(getWizardSaveStatusLabel('dirty'), '변경사항 있음');
assert.equal(
  getWizardSectionStatus({
    isActive: false,
    valid: true,
    hasMeaningfulInput: false,
  }),
  '미입력'
);
assert.equal(
  getWizardSectionStatus({
    isActive: false,
    valid: false,
    hasMeaningfulInput: true,
    invalidStepCount: 2,
  }),
  '확인 필요 2개'
);

const emptySlugStepState = {
  slugInput: '',
  persistedSlug: null,
  groomKoreanName: '',
  brideKoreanName: '',
  groomEnglishName: '',
  brideEnglishName: '',
};

assert.equal(
  hasMeaningfulInputForWizardStep('eventType', {
    formState: null,
    slugStepState: emptySlugStepState,
  }),
  false,
  '기본 이벤트 타입만으로는 작업 영역을 완료로 표시하면 안 됩니다.'
);
assert.equal(
  hasMeaningfulInputForWizardStep('eventType', {
    formState: null,
    slugStepState: emptySlugStepState,
    hasEventTypeSelection: true,
  }),
  true,
  '사용자가 이벤트 타입을 직접 고르면 작업 영역을 완료로 표시해야 합니다.'
);
const interactedStepKeys = markWizardStepInteraction(new Set(), 'eventType');
assert.equal(
  hasMeaningfulInputForWizardStep('eventType', {
    formState: null,
    slugStepState: emptySlugStepState,
    hasEventTypeSelection: interactedStepKeys.has('eventType'),
  }),
  true,
  '기본 이벤트 타입 카드를 다시 선택해도 상호작용을 기록해야 합니다.'
);
const themeInteractedStepKeys = markWizardStepInteraction(new Set(), 'theme');
assert.equal(
  hasMeaningfulInputForWizardStep('theme', {
    formState: null,
    slugStepState: emptySlugStepState,
    hasThemeSelection: themeInteractedStepKeys.has('theme'),
  }),
  true,
  '저장 전 테마를 선택하면 테마 작업 영역을 완료로 표시해야 합니다.'
);

const sameThemeSelection = resolveWizardSelectionInteraction('classic', 'classic');
assert.deepEqual(
  sameThemeSelection,
  { hasExplicitSelection: true, hasUnsavedChanges: false },
  '현재 테마를 다시 선택하면 선택 확인만 기록하고 미저장 상태로 만들면 안 됩니다.'
);

const changedThemeSelection = resolveWizardSelectionInteraction('classic', 'gyeol');
assert.deepEqual(
  changedThemeSelection,
  { hasExplicitSelection: true, hasUnsavedChanges: true },
  '다른 테마를 선택하면 선택 확인과 미저장 상태를 모두 기록해야 합니다.'
);

const seededBirthdayConfig = createInitialWizardConfig('birthday');
assert.ok(
  seededBirthdayConfig.pageData?.greetingMessage?.trim(),
  '생일 신규 위저드 fixture에는 초기 seed 인사말이 있어야 합니다.'
);
assert.equal(
  hasMeaningfulInputForWizardStep('greeting', {
    formState: seededBirthdayConfig,
    slugStepState: emptySlugStepState,
  }),
  false,
  '초기 seed 인사말만 있는 신규 위저드는 인사말 작업을 완료로 표시하면 안 됩니다.'
);
assert.equal(
  hasMeaningfulInputForWizardStep('greeting', {
    formState: seededBirthdayConfig,
    slugStepState: emptySlugStepState,
    hasStepInteraction: true,
  }),
  true,
  '초기 인사말을 사용자가 명시적으로 확인하면 완료로 표시할 수 있어야 합니다.'
);
assert.equal(
  hasMeaningfulInputForWizardStep('final', {
    formState: null,
    slugStepState: emptySlugStepState,
  }),
  false,
  '검토 단계는 별도 입력이 없으므로 초기 상태에서 미입력이어야 합니다.'
);

const themeStepSource = readFileSync(
  new URL('../src/app/page-wizard/steps/ThemeStep.tsx', import.meta.url),
  'utf8'
);

assert.match(themeStepSource, /aria-pressed=\{isActive\}/);
assert.match(themeStepSource, /getThemeLabel\(theme\)/);
assert.match(themeStepSource, /getThemeDescription\(theme\)/);
assert.match(themeStepSource, /data-theme-preview=\{theme\}/);

const focusActions: Array<[string, unknown]> = [];
const didRevealStep = revealWizardStep('slug', () => ({
  scrollIntoView: (options) => focusActions.push(['scroll', options]),
  focus: (options) => focusActions.push(['focus', options]),
}));

assert.equal(didRevealStep, true);
assert.deepEqual(focusActions, [
  ['scroll', { behavior: 'smooth', block: 'start' }],
  ['focus', { preventScroll: true }],
]);

const greetingTemplates = [
  { label: '격식형', value: '격식형 문구' },
  { label: '따뜻한형', value: '따뜻한 문구' },
];

assert.equal(
  getSelectedTemplateLabel(greetingTemplates, '따뜻한 문구'),
  '따뜻한형',
  '현재 문구와 정확히 일치하는 템플릿을 선택 상태로 표시해야 합니다.'
);
assert.equal(
  getSelectedTemplateLabel(greetingTemplates, '따뜻한 문구를 직접 수정'),
  null,
  '사용자가 템플릿 문구를 직접 수정하면 선택 상태를 해제해야 합니다.'
);

const navigationSource = readFileSync(
  new URL('../src/app/page-wizard/hooks/useWizardNavigation.ts', import.meta.url), 'utf8'
);
const reviewConfig = createInitialWizardConfig('wedding');
reviewConfig.displayName = '이전 표지 제목';
reviewConfig.couple.groom.name = '수정한 신랑';
reviewConfig.couple.bride.name = '수정한 신부';
reviewConfig.venue = '수정한 장소';
reviewConfig.pageData = { ...reviewConfig.pageData, venueName: '이전 장소', ceremonyAddress: '수정한 주소' };
reviewConfig.weddingDateTime = { year: 2027, month: 3, day: 12, hour: 16, minute: 30 };
reviewConfig.metadata.images.wedding = 'https://example.com/photo.jpg';
const facts = buildWizardReviewFacts(reviewConfig, false);
assert.equal(facts.find((item) => item.label === '신랑 · 신부')?.value, '수정한 신랑 · 수정한 신부');
assert.equal(facts.find((item) => item.label === '표지 제목')?.value, '이전 표지 제목');
assert.equal(facts.find((item) => item.label === '장소')?.value, '수정한 장소');
assert.equal(facts.find((item) => item.label === '주소')?.value, '수정한 주소');
assert.match(facts.find((item) => item.label === '일정')?.value ?? '', /2027/);
assert.match(facts.find((item) => item.label === '대표 이미지')?.value ?? '', /확인 필요/);
for (const eventType of ['birthday', 'first-birthday', 'opening', 'general-event'] as const) {
  reviewConfig.eventType = eventType;
  const identity = buildWizardReviewFacts(reviewConfig, true)[0];
  assert.equal(identity.value, eventType === 'birthday' ? '수정한 신랑' : '이전 표지 제목');
}
assert.doesNotMatch(navigationSource, /publish:\s*false/,
  '다음 작업 이동은 기존 공개 상태를 비공개로 바꾸면 안 됩니다.');
assert.match(navigationSource, /publish:\s*published/,
  '최종 확인은 사용자가 명시한 공개 선택을 저장해야 합니다.');
assert.equal(resolveWizardPublishedState(true), true, '공개된 페이지의 일반 저장은 공개를 유지합니다.');
assert.equal(resolveWizardPublishedState(false), false, '새 초안의 일반 저장은 비공개를 유지합니다.');
assert.equal(resolveWizardPublishedState(true, false), false, '최종 비공개 선택은 적용합니다.');
assert.equal(resolveWizardPublishedState(false, true), true, '최종 공개 선택은 적용합니다.');

const publishWindow = {
  published: true,
  displayPeriodEnabled: true,
  displayPeriodStart: new Date('2027-05-06T05:00:00Z'),
  displayPeriodEnd: new Date('2027-05-07T05:00:00Z'),
};
const scheduledAccess = getInvitationPublicAccessState(publishWindow, new Date('2027-05-06T00:00:00Z'));
const visibleAccess = getInvitationPublicAccessState(publishWindow, new Date('2027-05-06T06:00:00Z'));
const expiredAccess = getInvitationPublicAccessState(publishWindow, new Date('2027-05-08T00:00:00Z'));
assert.match(
  scheduledAccess.adminDescription ?? '',
  /2027년\s+5월\s+6일\s+(?:오후|PM)\s+2:00부터 공개됩니다/,
  '공개 시작 시각은 실행 환경의 오전·오후 표기와 관계없이 한국 시간입니다.'
);
assert.match(getWizardPublicationSaveMessage(false), /비공개 초안/);
assert.match(getWizardPublicationSaveMessage(true, visibleAccess), /저장 즉시.*하객/);
assert.ok(getWizardPublicationSaveMessage(true, scheduledAccess).includes(scheduledAccess.adminDescription!));
assert.ok(getWizardPublicationSaveMessage(true, expiredAccess).includes(expiredAccess.adminDescription!));
assert.match(getWizardPublicationSaveMessage(true, visibleAccess, false), /하객이 링크를 열 수 없습니다/);
assert.match(getWizardPublicationSaveMessage(false, undefined, true), /공개 기간/);
assert.ok(getWizardPublicationSaveMessage(false, undefined, true, scheduledAccess).includes(scheduledAccess.adminDescription!));
assert.match(getWizardPublicationSaveMessage(false, undefined, true, visibleAccess), /저장 즉시 공개/);
assert.doesNotMatch(getWizardPublicationSaveMessage(true), /즉시/);
const persistenceSource = readFileSync(
  new URL('../src/app/page-wizard/hooks/useWizardPersistence.ts', import.meta.url), 'utf8'
);
assert.match(persistenceSource, /resolveWizardPublishedState\(published, options\?\.publish\)/);
assert.match(persistenceSource, /변경사항을 저장했습니다/);
assert.doesNotMatch(persistenceSource, /페이지를 공개했습니다/,
  '일반 내용 저장에 공개 변경 성공 메시지를 표시하면 안 됩니다.');

console.log('page wizard workspace mapping checks passed');

const setupOnlySteps = getWizardSteps({ eventType: 'wedding', includeSetupSteps: true, setupOnly: true, includeEventTypeStep: false });
assert.deepEqual(setupOnlySteps.map(step => step.key), ['slug'], '웨딩 생성 화면에는 디자인 선택 없이 주소 설정만 표시합니다.');
assert.equal(weddingSteps.some(step => step.key === 'theme'), false, '웨딩 초대장은 디자인 선택을 요구하지 않습니다.');
assert.equal(getWizardSteps({ eventType: 'birthday', includeSetupSteps: true }).some(step => step.key === 'theme'), true, '생일 초대장의 디자인 선택은 유지합니다.');
assert.equal(buildWizardSections(setupOnlySteps, 'wedding').length, 1);
assert.equal(getWizardSteps({ eventType: 'wedding', includeSetupSteps: false }).some(step => ['theme', 'slug', 'eventType'].includes(step.key)), false, '주소별 내용 편집에는 시작 설정이 없습니다.');

const workspaceSource = readFileSync(new URL('../src/app/page-wizard/PageWizardWorkspace.tsx', import.meta.url), 'utf8');
assert.match(workspaceSource, /handleSectionSelect\('accounts'\)[\s\S]*?계좌번호 입력·수정[\s\S]*?<summary>추가 내용 확인·수정/,
  '최종 확인에서 추가 내용을 펼치지 않아도 계좌 입력으로 바로 이동할 수 있어야 합니다.');
assert.doesNotMatch(workspaceSource, /inert=\{/, '팝업 배경 차단은 useDialogLayer 한 곳에서 관리해야 종료 후 입력이 복구됩니다.');

assert.match(workspaceSource, /<header[^>]*data-step-key=\{tabbedStepKey\}[^>]*tabIndex=\{tabbedStepKey \? -1 : undefined\}/,
  '일정과 최종 확인에서는 탭 앞의 단계 제목에 초점을 맞춰야 합니다.');
assert.match(workspaceSource, /activeStepKey === 'schedule' \|\| activeStepKey === 'final'/);
const previewClient = readFileSync(new URL('../src/app/wizard-preview/WizardPreviewClient.tsx', import.meta.url), 'utf8');
assert.doesNotMatch(previewClient, /\.scrollIntoView\(/, '미리보기에서 편집 화면까지 스크롤하면 안 됩니다.');
assert.match(previewClient, /scrollPreviewSection\(target\)/);
