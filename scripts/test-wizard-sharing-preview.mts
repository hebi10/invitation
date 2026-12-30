import assert from 'node:assert/strict';
import { register } from 'node:module';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { applyDerivedWizardDefaults, applyWizardDateInputToConfig, applyWizardTimeInputToConfig, buildStepValidation, createInitialWizardConfig, prepareWizardConfigForSave } from '../src/app/page-wizard/pageWizardData.ts';
import { DEFAULT_WEDDING_GREETING, resolveWeddingGreeting } from '../src/contracts/weddingCopy.ts';
import * as editor from '../src/app/page-wizard/pageWizardEditorUtils.ts';
import { preserveWeddingThemeOverrides } from '../src/lib/invitationThemePageData.ts';

Object.assign(globalThis, { React });
register(new URL('./test-css-module-loader.mjs', import.meta.url), import.meta.url);

const { default: FinalStep, FinalReviewTabs } = await import('../src/app/page-wizard/steps/FinalStep.tsx');
const { default: ShareCardPreview } = await import('../src/app/page-wizard/steps/ShareCardPreview.tsx');
const { default: ImagesStep } = await import('../src/app/page-wizard/steps/ImagesStep.tsx');
const { default: WeddingWizardPreview } = await import('../src/app/page-wizard/WeddingWizardPreview.tsx');
const { default: ScheduleStep } = await import('../src/app/page-wizard/steps/ScheduleStep.tsx');
const { default: PageWizardStepPreview } = await import('../src/app/page-wizard/PageWizardStepPreview.tsx');
const { buildPreview } = await import('../src/app/wizard-preview/WizardPreviewClient.tsx');
const { default: ExperiencePreview } = await import('../src/app/experience/preview/[slug]/[[...theme]]/page.tsx');
const experience = (theme?: string[]) => ExperiencePreview({ params: Promise.resolve({ slug: 'today', theme }) });
assert.equal((await experience()).props.theme, 'simple');
for (const theme of [['vow'], ['birthday-minimal'], ['swiss', 'postcard']]) {
  await assert.rejects(experience(theme), /NEXT_HTTP_ERROR_FALLBACK;404/, '체험용 청첩장은 활성 웨딩 디자인 주소만 허용합니다.');
}
const noop = () => {};
const config = createInitialWizardConfig('wedding');
config.weddingDesignAccess = 'base-only';
const sharedDraft = createInitialWizardConfig('wedding');
sharedDraft.slug = 'wedding-test';
sharedDraft.weddingDateTime = { year: 2027, month: 3, day: 17, hour: 14, minute: 0 };
sharedDraft.venue = '원본 장소';
sharedDraft.pageData = {
  ...sharedDraft.pageData,
  venueName: '원본 장소',
  greetingAuthor: '기존 작성자',
  galleryImages: ['/event/original.jpg'],
  giftInfo: { message: '원본 안내', groomAccounts: [] },
  themeOverrides: {
    simple: {
      greetingAuthor: '공통 작성자', galleryImages: ['/event/photo.jpg'], venueName: '공통 예식장',
      ceremonyTime: '오후 3:30', giftInfo: { message: '표시할 안내' },
    },
    hanji: { greetingAuthor: '이전 디자인별 작성자' },
    emotional: { greetingAuthor: '이전 주소의 작성자', galleryImages: ['/event/legacy.jpg'] },
  },
};
const emptyCopy = structuredClone(sharedDraft);
emptyCopy.couple.groom.name = '가람';
emptyCopy.couple.bride.name = '라온';
emptyCopy.pageData = { greetingMessage: '  <br />\n', greetingAuthor: '  ' };
const autoCopy = prepareWizardConfigForSave(emptyCopy, 'wedding-test');
assert.equal(autoCopy.pageData?.greetingMessage, DEFAULT_WEDDING_GREETING);
assert.equal(autoCopy.pageData?.greetingAuthor, '');
assert.equal(autoCopy.description, '');
assert.ok(autoCopy.metadata.description.includes('가람') && autoCopy.metadata.description.includes('라온'));
const autoPreview = buildPreview(emptyCopy, 'simple', false).pageConfig;
assert.equal(autoPreview.pageData?.greetingMessage, DEFAULT_WEDDING_GREETING);
assert.equal(autoPreview.pageData?.greetingAuthor, '');
assert.equal(emptyCopy.pageData.greetingMessage, '  <br />\n', '미리보기와 저장 준비는 입력 중인 원본을 바꾸지 않습니다.');
assert.equal(resolveWeddingGreeting('  직접 쓴\n문구  '), '  직접 쓴\n문구  ');
emptyCopy.pageData.greetingMessage = '직접 쓴\n문구';
assert.equal(prepareWizardConfigForSave(emptyCopy, 'wedding-test').pageData?.greetingMessage, '직접 쓴\n문구');
const legacy = structuredClone(emptyCopy);
legacy.pageData = { greetingMessage: '', themeOverrides: { simple: { greetingMessage: '저장한 공통 인사말' } } };
const savedLegacy = prepareWizardConfigForSave(legacy, legacy.slug, legacy);
assert.equal(preserveWeddingThemeOverrides(savedLegacy, legacy.pageData).pageData?.themeOverrides?.simple?.greetingMessage, '저장한 공통 인사말');
const cleared = editor.updateWizardEditorConfig(legacy, draft => { draft.pageData!.greetingMessage = ''; });
const savedCleared = prepareWizardConfigForSave(cleared, legacy.slug, legacy);
assert.equal(preserveWeddingThemeOverrides(savedCleared, legacy.pageData).pageData?.themeOverrides?.simple?.greetingMessage, DEFAULT_WEDDING_GREETING);
assert.equal(legacy.pageData.themeOverrides?.simple?.greetingMessage, '저장한 공통 인사말');
const savedSnapshot = structuredClone(sharedDraft);
const initialView = editor.getWizardEditorConfig(sharedDraft);
assert.equal(initialView.pageData?.greetingAuthor, '공통 작성자');
assert.equal(initialView.venue, '공통 예식장');
assert.equal(initialView.weddingDateTime.hour, 15);
assert.deepEqual(initialView.pageData?.galleryImages, ['/event/photo.jpg']);
assert.equal(initialView.pageData?.themeOverrides, undefined, '다른 주소의 개별 내용은 편집용 미리보기에 보내지 않습니다.');
const changedTime = editor.updateWizardEditorConfig(sharedDraft, draft => { applyWizardTimeInputToConfig(draft, '13:30'); });
assert.equal(changedTime.weddingDateTime.minute, 30);
const changedAuthor = editor.updateWizardEditorConfig(sharedDraft, draft => {
  draft.pageData!.greetingAuthor = '기존 작성자';
  draft.pageData!.giftInfo!.groomAccounts = [{ bank: '테스트', accountNumber: '000', accountHolder: '예시' }];
});
const persisted = prepareWizardConfigForSave(changedAuthor, 'wedding-test', savedSnapshot);
assert.equal(persisted.pageData?.themeOverrides?.simple?.greetingAuthor, '기존 작성자', '입력란에서 공통 원본과 같은 값으로 수정해도 반영해야 합니다.');
assert.equal(persisted.weddingDateTime.hour, 14);
assert.equal(persisted.venue, '원본 장소');
assert.equal(persisted.pageData?.giftInfo?.message, '원본 안내');
assert.equal(persisted.pageData?.themeOverrides?.simple?.giftInfo?.message, '표시할 안내');
assert.equal(persisted.pageData?.giftInfo?.groomAccounts?.length, 1);
assert.deepEqual(persisted.pageData?.galleryImages, ['/event/original.jpg']);
assert.deepEqual(persisted.pageData?.themeOverrides?.emotional, savedSnapshot.pageData?.themeOverrides?.emotional);
assert.deepEqual(persisted.pageData?.themeOverrides?.hanji, savedSnapshot.pageData?.themeOverrides?.hanji);
assert.equal(editor.getWizardEditorConfig(persisted).weddingDateTime.hour, 15);
const afterServer = preserveWeddingThemeOverrides(persisted, savedSnapshot.pageData);
assert.equal(editor.getWizardEditorConfig(afterServer).weddingDateTime.hour, 15,
  '다른 항목 저장 시 예식 시간이 자동으로 변환되어도 기존 개별 시간이 유지되어야 합니다.');
assert.deepEqual(sharedDraft, savedSnapshot);
const birthdayDraft = { ...sharedDraft, eventType: 'birthday' as const };
assert.equal(editor.getWizardEditorConfig(birthdayDraft), birthdayDraft);
for (const theme of ['simple', 'hanji', 'swiss', 'magazine', 'garden', 'postcard'] as const) {
  assert.equal((await experience([theme])).props.theme, theme);
  const preview = buildPreview(sharedDraft, theme, false);
  assert.equal(preview.pageConfig.pageData?.greetingAuthor, '공통 작성자', `${theme}도 같은 작성자를 표시해야 합니다.`);
  assert.deepEqual(preview.galleryImageUrls, ['/event/photo.jpg']);
  assert.equal(preview.pageConfig.venue, '공통 예식장');
  assert.equal(preview.pageConfig.weddingDateTime.hour, 15);
  assert.equal(preview.weddingDate.getHours(), 15);
  assert.equal(preview.weddingDate.getMinutes(), 30);
  assert.equal(buildPreview(changedTime, theme, false).weddingDate.getHours(), 13, '새로 입력한 예식 시간이 이전 개별 시간에 가려지면 안 됩니다.');
  const noPhotos = buildPreview(config, theme, false);
  assert.equal(noPhotos.mainImageUrl, '');
  assert.deepEqual(noPhotos.galleryImageUrls, [], '저장본 미리보기에는 샘플 갤러리 사진을 섞지 않아야 합니다.');
  assert.deepEqual(noPhotos.galleryPreviewImageUrls, []);
  assert.ok(buildPreview(config, theme, true).galleryImageUrls.length > 0, '디자인 샘플에는 예시 사진이 필요합니다.');
}
const draftBeforePreview = JSON.stringify(config);
const wizardPreview = (theme?: 'hanji' | 'vow') => renderToStaticMarkup(React.createElement(WeddingWizardPreview, {
  formState: config, theme, onThemeChange: noop,
}));
const firstPreview = wizardPreview();
assert.deepEqual([...firstPreview.matchAll(/<option value="([^"]+)"/g)].map(match => match[1]),
  ['simple', 'hanji', 'swiss', 'magazine', 'garden', 'postcard'],
  '기존 청첩장도 저장과 무관하게 여섯 디자인을 미리볼 수 있어야 합니다.');
assert.match(firstPreview, /title="기본형 청첩장 미리보기"/);
assert.match(wizardPreview('vow'), /title="기본형 청첩장 미리보기"/, '폐기된 편집기 선택을 그대로 전송하지 않습니다.');
assert.match(wizardPreview('hanji'), /title="전통 한지 청첩장 미리보기"/);
assert.equal(JSON.stringify(config), draftBeforePreview);
config.metadata.title = '직접 작성한 제목';
config.metadata.description = '직접 작성한 설명';
config.metadata.openGraph.title = '저장된 링크 제목';
config.metadata.openGraph.description = '저장된 링크 설명';
config.metadata.images.wedding = '/images/cover.jpg';
config.metadata.images.social = '/images/custom-social.jpg';
config.metadata.images.kakaoCard = '/images/custom-kakao.jpg';
let updates = 0;
const imageProps: React.ComponentProps<typeof ImagesStep> = {
  formState: config, previewFormState: config, updateForm: () => { updates += 1; },
  canUploadImages: true, maxGalleryImages: 18, uploadingField: null,
  coverUploadInputRef: React.createRef(), sharePreviewUploadInputRef: React.createRef(),
  kakaoCardUploadInputRef: React.createRef(), galleryUploadInputRef: React.createRef(),
  onTriggerPicker: noop, onCoverUpload: noop, onSharePreviewUpload: noop,
  onKakaoCardUpload: noop, onGalleryUpload: noop, onCoverImageRemove: noop,
  onSharePreviewImageRemove: noop, onKakaoCardImageRemove: noop,
  onGalleryImageRemove: noop, onGalleryImageMove: noop,
};
const renderFinal = (admin = false) => renderToStaticMarkup(React.createElement(FinalReviewTabs, {
  review: React.createElement('div', null, '입력 요약'),
  onTabChange: noop,
}, React.createElement(FinalStep, {
    formState: config, previewFormState: config, updateForm: () => { updates += 1; },
    published: true, setPublished: noop, canManagePublication: admin,
  }, React.createElement(ImagesStep, { ...imageProps, mode: 'sharing' }))));

const customer = renderFinal();
assert.equal((customer.match(/role="tab"/g) ?? []).length, 2);
assert.match(customer, /role="tab"[^>]*aria-selected="true"[^>]*>입력 내용 검수/);
assert.match(customer, /role="tab"[^>]*aria-selected="false"[^>]*>공유 카드 설정/);
assert.match(customer, /role="tabpanel"[^>]*><div>입력 요약/);
assert.match(customer, /role="tabpanel"[^>]*hidden=""[^>]*>[\s\S]*?링크 주소 직접 붙여넣기/);
assert.match(customer, /value="저장된 링크 제목"/);
assert.match(customer, /저장된 링크 설명<\/textarea>/);
assert.match(customer, /청첩장 내 카카오톡 공유 버튼/);
assert.match(customer, /링크 사진과 동일/);
assert.match(customer, /카톡 전용 사진 따로 올리기/);
assert.match(customer, /src="\/images\/custom-social.jpg"/);
assert.match(customer, /src="\/images\/custom-kakao.jpg"/);
assert.doesNotMatch(customer, /최종 저장 시 공개 설정/);
assert.match(renderFinal(true), /최종 저장 시 공개 설정/);
const legacyReview = renderToStaticMarkup(React.createElement(FinalStep, {
  formState: config, previewFormState: config, updateForm: noop, published: true, canManagePublication: true, setPublished: noop,
}));
assert.match(legacyReview, /<details[^>]*><summary[^>]*>공유 이미지·문구 변경/);
assert.doesNotMatch(legacyReview, /<details[^>]*\bopen=/);
assert.match(legacyReview, /value="직접 작성한 제목"/);
assert.match(legacyReview, /직접 작성한 설명<\/textarea>/);
assert.match(legacyReview, /<\/details>[\s\S]*?최종 저장 시 공개 설정/);

const renderCards = (overrides: Partial<React.ComponentProps<typeof ShareCardPreview>> = {}) =>
  renderToStaticMarkup(React.createElement(ShareCardPreview, { previewFormState: config, ...overrides }));
const cards = renderCards();
assert.equal((cards.match(/<img\b/g) ?? []).length, 2);
assert.match(cards, /URL 붙여넣기 예시[\s\S]*?src="\/images\/custom-social.jpg"[\s\S]*?저장된 링크 제목[\s\S]*?저장된 링크 설명/);
assert.match(cards, /카톡 공유 버튼 예시[\s\S]*?src="\/images\/custom-kakao.jpg"[\s\S]*?직접 작성한 제목[\s\S]*?직접 작성한 설명[\s\S]*?초대장 보기/);
assert.doesNotMatch(cards, /<a\b|<button\b/, '예시는 외부 공유나 공개 링크 이동을 실행하지 않습니다.');

const protectedDraft = structuredClone(config);
protectedDraft.slug = 'test-wedding';
protectedDraft.metadata.images.social = '/api/public/media/test-wedding/social.webp/';
protectedDraft.metadata.images.kakaoCard = '/api/public/media/test-wedding/kakao.webp/';
const resolveImageDisplayUrl = (value: string) => value === protectedDraft.metadata.images.social ? 'blob:private-link'
  : value === protectedDraft.metadata.images.kakaoCard ? 'blob:private-kakao' : '';
for (const markup of [
  renderCards({ previewFormState: protectedDraft, resolveImageDisplayUrl }),
  renderToStaticMarkup(React.createElement(ImagesStep, {
    ...imageProps, mode: 'sharing', formState: protectedDraft, previewFormState: protectedDraft, resolveImageDisplayUrl,
  })),
]) {
  assert.match(markup, /src="blob:private-link"/);
  assert.match(markup, /src="blob:private-kakao"/);
  assert.doesNotMatch(markup, /src="\/api\/public\/media\//);
}
assert.equal(protectedDraft.metadata.images.social, '/api/public/media/test-wedding/social.webp/');
assert.equal(protectedDraft.metadata.images.kakaoCard, '/api/public/media/test-wedding/kakao.webp/');
const waiting = renderCards({ previewFormState: protectedDraft, resolveImageDisplayUrl: () => '', protectedMediaLoading: true });
assert.match(waiting, /role="status"/);
assert.doesNotMatch(waiting, /src="\/api\/public\/media\//);
assert.match(renderCards({ protectedMediaError: '사진 접근 오류' }), /role="alert"[^>]*>사진 접근 오류/);

const linked = structuredClone(config);
linked.metadata.images.kakaoCard = '';
assert.equal((renderCards({ previewFormState: linked }).match(/src="\/images\/custom-social.jpg"/g) ?? []).length, 2);
linked.metadata.images.social = '/images/next-link.jpg';
const saved = prepareWizardConfigForSave(linked, 'test-wedding');
assert.equal(saved.metadata.images.kakaoCard, '', '동일 사진 모드는 URL을 복제하지 않습니다.');
assert.equal((renderCards({ previewFormState: saved }).match(/src="\/images\/next-link.jpg"/g) ?? []).length, 2);
linked.metadata.images.social = '';
assert.equal((renderCards({ previewFormState: linked }).match(/src="\/images\/cover.jpg"/g) ?? []).length, 2);
linked.metadata.images.wedding = '';
linked.pageData!.galleryImages = ['/images/first-gallery.jpg'];
assert.equal((renderCards({ previewFormState: linked }).match(/src="\/images\/first-gallery.jpg"/g) ?? []).length, 1,
  '대표·링크 사진이 없으면 카톡 버튼만 첫 갤러리 사진을 사용합니다.');
linked.productTier = 'premium';
linked.features = { shareMode: 'link' };
assert.doesNotMatch(renderCards({ previewFormState: linked }), /first-gallery\.jpg/);
linked.features.shareMode = 'none';
assert.doesNotMatch(renderCards({ previewFormState: linked }), /초대장 보기/);

const uploading = renderToStaticMarkup(React.createElement(ImagesStep, {
  ...imageProps, mode: 'sharing', uploadingField: 'kakaoCard', protectedMediaError: '사진을 확인해 주세요.',
}));
assert.match(uploading, /role="status"[^>]*>[^<]*업로드 중/);
assert.match(uploading, /role="alert"[^>]*>사진을 확인해 주세요/);
assert.doesNotMatch(uploading, /<button\b(?![^>]*\bdisabled\b)[^>]*>/, '업로드 도중 다른 사진으로 바꾸지 않습니다.');

config.metadata.images.social = '';
assert.match(renderCards(), /src="\/images\/cover.jpg"/);
const photos = renderToStaticMarkup(React.createElement(ImagesStep, { ...imageProps, mode: 'photos' }));
assert.doesNotMatch(photos, /사진 없이도 이름·예식 일정·장소가 표시됩니다/,
  'A populated cover must not show the empty-cover guidance');
config.metadata.images.wedding = '';
const emptyPhotos = renderToStaticMarkup(React.createElement(ImagesStep, { ...imageProps, mode: 'photos' }));
assert.match(emptyPhotos, /사진 없이도 이름·예식 일정·장소가 표시됩니다/);
const slugState = {
  slugInput: 'test-wedding', persistedSlug: 'test-wedding',
  groomKoreanName: '', brideKoreanName: '', groomEnglishName: '', brideEnglishName: '',
};
const schedule = createInitialWizardConfig('wedding');
const renderSchedule = () => renderToStaticMarkup(React.createElement(ScheduleStep, {
  formState: schedule, previewFormState: applyDerivedWizardDefaults(schedule),
  updateForm: noop, currentWeddingSummary: '', onDateInputChange: noop, onTimeInputChange: noop,
}));
applyWizardTimeInputToConfig(schedule, '09:05');
assert.match(renderSchedule(), /type="time"[^>]*value="09:05"/);
assert.equal(buildStepValidation('schedule', 'simple', schedule, slugState).messages.some(message => message.includes('날짜와 시간')), true);
applyWizardDateInputToConfig(schedule, '2027-07-10');
schedule.pageData!.ceremonyTimeNote = '입장은 오전 8시 30분부터';
assert.match(renderSchedule(), /value="입장은 오전 8시 30분부터"/);
assert.match(renderToStaticMarkup(React.createElement(PageWizardStepPreview, {
  stepKey: 'schedule', theme: 'simple', slug: 'test-wedding', published: false,
  formState: applyDerivedWizardDefaults(schedule),
})), /입장은 오전 8시 30분부터/);
assert.equal(buildPreview(schedule, 'simple', false).pageConfig.pageData?.ceremonyTimeNote, '입장은 오전 8시 30분부터');
applyWizardTimeInputToConfig(schedule, '');
assert.match(renderSchedule(), /type="date"[^>]*value="2027-07-10"/);
assert.match(renderSchedule(), /type="time"[^>]*value=""/);
assert.match(renderToStaticMarkup(React.createElement(WeddingWizardPreview, {
  formState: applyDerivedWizardDefaults(schedule), activeStepKey: 'schedule', showSampleCover: false,
})), /예시 일정/);
assert.equal(buildStepValidation('images', 'simple', config, slugState).valid, true,
  'Wedding editors can proceed to review without a cover photo');
const invalidWeddingPhoto = createInitialWizardConfig('wedding');
invalidWeddingPhoto.metadata.images.wedding = 'not-an-image-url';
assert.equal(buildStepValidation('images', 'simple', invalidWeddingPhoto, slugState).valid, false,
  'A provided but invalid wedding cover still blocks progression');
const birthday = createInitialWizardConfig('birthday');
assert.equal(buildStepValidation('images', 'birthday-minimal', birthday, slugState).valid, false,
  'Birthday invitations still require a cover photo');
assert.equal(updates, 0, '검수, 설정 화면 및 예시를 표시해도 공유 설정값이 바뀌지 않습니다.');
assert.equal(config.metadata.openGraph.title, '저장된 링크 제목');
assert.equal(config.metadata.openGraph.description, '저장된 링크 설명');
assert.equal(config.metadata.title, '직접 작성한 제목');
assert.equal(config.metadata.description, '직접 작성한 설명');
assert.equal(config.metadata.images.kakaoCard, '/images/custom-kakao.jpg');

// Verify the real workspace independently from the section components.
{
  const { default: Workspace } = await import('../src/app/page-wizard/PageWizardWorkspace.tsx');
  const { default: ScheduleTabs } = await import('../src/app/page-wizard/steps/WeddingScheduleTabs.tsx');
  const { getWizardSteps } = await import('../src/app/page-wizard/pageWizardData.ts');
  const { buildWizardSections } = await import('../src/app/page-wizard/pageWizardSections.ts');
  const { getInvitationPublicAccessState } = await import('../src/lib/invitationPublicAccess.ts');
  const sections = buildWizardSections(getWizardSteps({ eventType: 'wedding', includeSetupSteps: false }), 'wedding');
  const seed = createInitialWizardConfig('wedding');
  seed.displayName = '테스트 청첩장';
  seed.pageData!.showAccounts = false;
  seed.pageData!.showGroomFamily = false;
  seed.pageData!.showWreathGuide = false;
  seed.pageData!.giftInfo = { groomAccounts: [{ accountNumber: 'private-bank', accountHolder: '신랑', bank: '예시' }] };
  seed.couple.groom.phone = 'private-number';
  seed.pageData!.wreathGuide = [{ title: '화환', content: 'private-wreath' }];
  for (const theme of ['simple', 'hanji', 'swiss', 'magazine', 'garden', 'postcard'] as const) {
    const preview = buildPreview(seed, theme, false);
    assert.doesNotMatch(JSON.stringify(preview), /private-(?:number|bank|wreath)/);
    assert.equal(preview.hasGiftAccounts, false);
  }
  assert.equal(seed.couple.groom.phone, 'private-number');
  const workspace = (sectionId: 'basic' | 'review', live: boolean) => {
    const activeSection = sections.find(section => section.id === sectionId)!;
    return renderToStaticMarkup(React.createElement(Workspace, {
      title: '편집', subtitle: '/test', sections, activeSection, activeStepKey: activeSection.steps[0].key,
      formState: seed, slugStepState: slugState, hasPersistedData: true, interactedStepKeys: new Set<never>(),
      published: live, persistedPublished: live, saveStatus: 'saved', lastSavedAt: new Date('2027-04-15T09:15:00Z'),
      publicAccess: getInvitationPublicAccessState({ published: live, displayPeriodEnabled: false, displayPeriodStart: null, displayPeriodEnd: null }),
      isSaving: false, notice: null, previewStepKey: null,
      getStepValidation: () => ({ valid: true, messages: [] }),
      getSectionValidation: () => ({ valid: true, messages: [], invalidStepKeys: [] }),
      fullPreview: React.createElement(WeddingWizardPreview, { formState: seed }),
      sharePreview: sectionId === 'review' ? React.createElement(ShareCardPreview, { previewFormState: seed }) : null,
      savedPreviewPath: theme => '/saved/' + theme,
      renderStepContent: () => null, renderStepPreview: () => null,
      onSelectSection: noop, onOpenPreview: noop, onClosePreview: noop, onPrevious: noop, onNext: noop,
      onSave: noop, onFinalConfirm: noop, onRequestPublicationReview: live ? undefined : noop,
    }));
  };
  const live = workspace('basic', true);
  assert.match(live, /공개 노출 중[\s\S]*저장됨[\s\S]*<time/);
  assert.match(live, /href="\/saved\/simple"[^>]*target="_blank"[^>]*rel="noopener noreferrer"/);
  assert.match(live, /기본 정보 및 가족 \(1\/6\)/);
  assert.equal((live.match(/변경사항 저장/g) ?? []).length, 1);
  assert.equal((live.match(/<option /g) ?? []).length, 6);
  assert.match(live, /저장하고 다음/);
  assert.match(workspace('review', true), /최종 저장 완료/);
  const draftMarkup = workspace('review', false);
  assert.match(draftMarkup, /임시 저장/);
  assert.match(draftMarkup, /저장하고 검토 요청/);
  assert.doesNotMatch(draftMarkup, /최종 저장 완료|공개 노출 중/);
  for (const active of ['primary', 'details', 'parking', 'wreath'] as const) {
    const html = renderToStaticMarkup(React.createElement(ScheduleTabs, { active, onChange: noop }, '내용'));
    assert.equal((html.match(/role="tab"/g) ?? []).length, 4);
    assert.equal((html.match(/aria-selected="true"/g) ?? []).length, 1);
    assert.match(html, /기본 일정·지도[\s\S]*본식·피로연[\s\S]*주차·교통[\s\S]*화환 안내/);
    if (active === 'wreath') assert.match(html, /role="tabpanel"[^>]*data-preview-step="wreath"/);
  }
}

console.log('Wizard workspace, review tabs, sharing controls and card previews passed');
