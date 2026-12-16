import assert from 'node:assert/strict';
import { register } from 'node:module';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { applyDerivedWizardDefaults, applyWizardDateInputToConfig, applyWizardTimeInputToConfig, buildStepValidation, createInitialWizardConfig, prepareWizardConfigForSave } from '../src/app/page-wizard/pageWizardData.ts';
import * as editor from '../src/app/page-wizard/pageWizardEditorUtils.ts';
import { preserveWeddingThemeOverrides } from '../src/lib/invitationThemePageData.ts';

Object.assign(globalThis, { React });
register(new URL('./test-css-module-loader.mjs', import.meta.url), import.meta.url);

const { default: FinalStep } = await import('../src/app/page-wizard/steps/FinalStep.tsx');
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
const renderFinal = (admin = false) => renderToStaticMarkup(React.createElement(FinalStep, {
  formState: config, previewFormState: config, updateForm: () => { updates += 1; },
  published: true, setPublished: noop, canManagePublication: admin,
}, React.createElement(ImagesStep, { ...imageProps, mode: 'sharing' })));

const customer = renderFinal();
const beforeDetails = customer.slice(0, customer.indexOf('<details'));
assert.equal((beforeDetails.match(/<img\b/g) ?? []).length, 1,
  'Final review shows one link card before optional sharing controls');
assert.match(beforeDetails, /src="\/images\/custom-social.jpg"/,
  'An existing custom social image takes priority over the cover image');
assert.match(beforeDetails, /저장된 링크 제목/);
assert.match(beforeDetails, /저장된 링크 설명/);
assert.doesNotMatch(customer, /<details[^>]*\bopen(?:=|\s|>)/,
  'Sharing controls start collapsed');
const details = customer.match(/<details\b[\s\S]*?<\/details>/)?.[0] ?? '';
assert.match(details, /공유 이미지·문구 변경/);
assert.match(details, /value="직접 작성한 제목"/);
assert.match(details, /직접 작성한 설명<\/textarea>/);
assert.match(details, /src="\/images\/custom-social.jpg"/);
assert.match(details, /src="\/images\/custom-kakao.jpg"/);
assert.doesNotMatch(customer, /최종 저장 시 공개 설정/,
  'Customer review must not introduce publication controls');
const admin = renderFinal(true);
assert.ok(admin.indexOf('최종 저장 시 공개 설정') > admin.indexOf('</details>'),
  'Administrator publication remains visible outside optional sharing controls');

const protectedDraft = structuredClone(config);
protectedDraft.slug = 'test-wedding';
protectedDraft.metadata.images.social = '/api/public/media/test-wedding/social.webp/';
const protectedCard = renderToStaticMarkup(React.createElement(FinalStep, {
  formState: protectedDraft, previewFormState: protectedDraft, published: false,
  setPublished: noop, updateForm: noop,
  resolveImageDisplayUrl: value => value === protectedDraft.metadata.images.social ? 'blob:private-preview' : '',
}));
assert.match(protectedCard, /src="blob:private-preview"/, '비공개 공유 카드는 인증된 표시용 이미지를 사용합니다.');
assert.doesNotMatch(protectedCard, /src="\/api\/public\/media\//);
assert.equal(protectedDraft.metadata.images.social, '/api/public/media/test-wedding/social.webp/');

config.metadata.images.social = '';
const defaultCard = renderFinal().split('<details')[0];
assert.match(defaultCard, /src="\/images\/cover.jpg"/,
  'The cover image is used when no social image was saved');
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
assert.equal(updates, 0, 'Previewing or collapsing shared content never mutates saved draft fields');
assert.equal(config.metadata.title, '직접 작성한 제목');
assert.equal(config.metadata.description, '직접 작성한 설명');
assert.equal(config.metadata.images.kakaoCard, '/images/custom-kakao.jpg');

console.log('Wizard sharing preview fallback and disclosure checks passed');
