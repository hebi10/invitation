import assert from 'node:assert/strict';
import * as drafts from '../apps/mobile/src/features/manage/editorDraft';
import { encodeEditorDraft, restoreEditorDraft } from '../apps/mobile/src/features/manage/editorDraft';
import { rebaseWeddingEditorDraft } from '../apps/mobile/src/features/manage/editorSavePolicy';
import { createWeddingIntroSettings } from '../apps/mobile/src/lib/weddingIntro';
import { DEFAULT_WEDDING_GREETING } from '../src/contracts/weddingCopy';
import { CENTER_CROP } from '../src/contracts/weddingPhoto';
import type { MobileInvitationDashboard, MobileInvitationSeed } from '../apps/mobile/src/types/mobileInvitation';
import { prepareLiveDraft } from '../apps/mobile/src/features/manage/liveDraftPreview';
import { buildConfigFromForm } from '../apps/mobile/src/features/manage/buildConfigFromForm';
import { buildManageFormFromDashboard, EMPTY_FORM, getOnboardingValidationMessage } from '../apps/mobile/src/features/manage/shared';
import * as readiness from '../apps/mobile/src/features/manage/editorReadiness';
import { getEditorContactError, suggestWeddingCopy, weddingReadiness } from '../apps/mobile/src/features/manage/editorReadiness';

const blank = {
  ...EMPTY_FORM,
  weddingIntro: null,
  groom: { ...EMPTY_FORM.groom, name: '신랑 입력 전' },
  bride: { ...EMPTY_FORM.bride, name: '신부 입력 전' },
  displayName: '신랑 입력 전 · 신부 입력 전',
  description: '신랑 입력 전님과 신부 입력 전님의 모바일 청첩장입니다.',
  shareDescription: '신랑 입력 전님과 신부 입력 전님의 모바일 청첩장입니다.',
};
assert.equal(weddingReadiness(blank).missing.length, 4);
const names = suggestWeddingCopy({
  ...blank, groom: { ...blank.groom, name: '민재' }, bride: { ...blank.bride, name: '현지' }
}, blank);
assert.equal(names.displayName, '민재 · 현지');
assert.equal(names.shareTitle, names.displayName);
assert.equal(names.shareDescription, '민재님과 현지님의 모바일 청첩장입니다.');
assert.equal(typeof readiness.automaticWeddingCopy, 'function', '자동 생성된 문구에만 자동 표시가 필요합니다.');
assert.equal(readiness.automaticWeddingCopy(names).displayName, true);
const custom = { ...names, displayName: '우리의 봄', shareDescription: '꼭 와 주세요.' };
assert.equal(readiness.automaticWeddingCopy(custom).displayName, false);
assert.equal(readiness.automaticWeddingCopy(custom).shareTitle, true);
assert.equal(readiness.automaticWeddingCopy(custom).shareDescription, false);
const renamed = suggestWeddingCopy({ ...custom, groom: { ...custom.groom, name: '민준' } }, custom);
assert.equal(renamed.displayName, '우리의 봄');
assert.equal(renamed.shareDescription, custom.shareDescription);
assert.equal(renamed.shareTitle, '민준 · 현지');
assert.equal(suggestWeddingCopy({ ...blank, weddingIntro: undefined }, blank).shareTitle, '');
const webCopy = { ...names, displayName: '민재 ♥ 현지', shareTitle: '민재 ♥ 현지',
  greetingAuthor: '민재 · 현지', shareDescription: '민재님과 현지님의 소중한 날에 초대합니다.' };
assert.equal(readiness.automaticWeddingCopy(webCopy).displayName, true);
const withNewName = suggestWeddingCopy({ ...webCopy, groom: { ...webCopy.groom, name: '시우' } }, webCopy);
assert.equal(withNewName.shareTitle, '시우 ♥ 현지');
assert.equal(withNewName.displayName, '시우 ♥ 현지');
assert.equal(withNewName.shareDescription, '시우님과 현지님의 소중한 날에 초대합니다.');
assert.equal(withNewName.greetingAuthor, '시우 · 현지');
const ready = { ...names, venue: '로즈홀', ceremonyAddress: '상세 주소', weddingDateInput: '20270712', weddingTimeInput: '1130' };
assert.deepEqual(weddingReadiness(ready).missing, []);
assert.equal(weddingReadiness({ ...ready, displayName: '우리가 결혼하는 날' }).rows[0].value, '우리가 결혼하는 날');
assert.deepEqual(weddingReadiness({ ...ready, venue: '', ceremonyAddress: '' }).missing.map(item => item.target), ['venue', 'address']);
assert.deepEqual(weddingReadiness(ready).rows.map(item => item.target), ['names', 'schedule', 'venue', 'address']);
assert.deepEqual(weddingReadiness({ ...ready, weddingTimeInput: '2561', ceremonyAddress: '' }).missing.map(row => row.step), ['schedule', 'location']);
assert.equal(weddingReadiness({ ...ready, displayName: '신랑 ♥ 신부' }).missing[0].step, 'basic');
assert.equal(getEditorContactError({ ...ready, ceremonyContact: '1588-0000' }), null);
assert.equal(getEditorContactError({ ...ready, ceremonyContact: '123' })?.step, 'location');
assert.equal(getEditorContactError({ ...ready, groom: { ...ready.groom, phone: '123' } })?.step, 'basic');
assert.equal(getEditorContactError({ ...ready, bride: { ...ready.bride,
  mother: { ...ready.bride.mother, phone: '12' } } })?.step, 'basic');
const draft = { ...ready, published: true, coverImageUrl: '/uploads/main', coverImageThumbnailUrl: 'file://local',
  galleryImages: ['/uploads/extra'], galleryImageThumbnailUrls: ['content://local'], greetingMessage: '반갑습니다.' };
const payload = encodeEditorDraft(ready, draft, 31, 4, 5000)!;
assert.ok(!/content:|file:|published|우리의 봄/.test(payload));
const restored = restoreEditorDraft(payload, ready, 31, 5100)!;
assert.equal(restored.form.coverImageThumbnailUrl, '/uploads/main');
assert.equal(restored.form.galleryImageThumbnailUrls[0], '/uploads/extra');
assert.equal(restored.form.published, ready.published);
assert.equal(restored.step, 4);
assert.equal(restored.form.greetingMessage, draft.greetingMessage);
assert.equal(restoreEditorDraft(payload, ready, 32, 5100), null);
assert.equal(restoreEditorDraft(payload, ready, 31, 9 * 86400000), null);
assert.equal(restoreEditorDraft('bad json', ready, 31), null);
assert.equal(encodeEditorDraft(ready, { ...ready, published: true }, 31, 0), null);
assert.equal(restoreEditorDraft(payload.replace('greetingMessage','published'), ready, 31, 5100), null);
assert.equal(typeof drafts.reviewEditorDraft, 'function', '기기 임시본을 다른 버전과 비교할 수 있어야 합니다.');
const moved = { ...ready, ceremonyAddress: '신주소', kakaoLatitude: '37', kakaoLongitude: '127',
  galleryImages: ['/new'], galleryImageThumbnailUrls: ['/new'], greetingMessage: '최신 인사말', published: true };
const mine = { ...ready, ceremonyAddress: '우리 주소', kakaoLatitude: '36', kakaoLongitude: '128',
  galleryImages: ['/mine'], galleryImageThumbnailUrls: ['/mine'], greetingMessage: '기기 인사말' };
const scopedDraft = encodeEditorDraft(ready, mine, 31, 4, 5000, 'owner-a')!;
const compare = drafts.reviewEditorDraft(scopedDraft, moved, 32, 'owner-a', 5100)!;
assert.equal(compare.stale, true);
assert.equal(compare.form.published, true);
assert.equal(drafts.reviewEditorDraft(scopedDraft, moved, 32, 'owner-b', 5100), null);
assert.equal(drafts.reviewEditorDraft(scopedDraft, moved, 32, 'owner-a', 8 * 86400000), null);
assert.equal(drafts.reviewEditorDraft(scopedDraft, moved, 30, 'owner-a', 5100), null);
assert.equal(drafts.reviewEditorDraft('not-json', moved, 32, 'owner-a', 5100), null);
const options = drafts.editorChanges(moved, compare.form);
assert.deepEqual(options.map(item => item.id).sort(), ['ceremonyAddress', 'coverImageUrl', 'greetingMessage']);
const selected = drafts.chooseEditorChanges(moved, options, ['ceremonyAddress']);
assert.equal(selected.greetingMessage, '최신 인사말');
assert.equal(selected.kakaoLatitude, '36');
assert.equal(selected.kakaoLongitude, '128');
assert.equal(selected.ceremonyAddress, '우리 주소');
assert.deepEqual(selected.galleryImages, ['/new']);
const selectedPhotos = drafts.chooseEditorChanges(moved, options, ['coverImageUrl']);
assert.deepEqual(selectedPhotos.galleryImages, ['/mine']);
assert.equal(selectedPhotos.ceremonyAddress, '신주소');
assert.equal(selectedPhotos.published, true);
const familyA = { ...ready, groom: { ...ready.groom, phone: '01011111111' } };
const familyB = { ...ready, groom: { ...ready.groom, mother: { ...ready.groom.mother, name: '혼주' } } };
const familyOptions = drafts.editorChanges(familyA, familyB);
const family = drafts.chooseEditorChanges(familyA, familyOptions, ['groom.mother.name']);
assert.equal(family.groom.phone, '01011111111');
assert.equal(family.groom.mother.name, '혼주');
assert.equal(familyA.groom.mother.name, '');
assert.equal(typeof readiness.canSaveEditorNames, 'function');
assert.equal(readiness.canSaveEditorNames({ ...blank, groom: { ...blank.groom, name: '' } }, false), true);
assert.equal(readiness.canSaveEditorNames({ ...blank, groom: { ...blank.groom, name: '' } }, true), false);
assert.equal(readiness.canSaveEditorNames({ ...blank, weddingIntro: undefined, groom: { ...blank.groom, name: '' } }, false), false);
const account = { bank: '테스트|은행', accountNumber: '000-11', accountHolder: '예금주 | 혼주' };
const accountDraft = { ...ready, groomAccounts: [account] };
const accountPayload = encodeEditorDraft(ready, accountDraft, 31, 3, 5000)!;
assert.deepEqual(restoreEditorDraft(accountPayload, ready, 31, 5100)?.form, accountDraft);
const guideDraft = {
  ...ready,
  venueGuide: [{ title: '주차 | 안내', content: '지하 1층\n\n입구 | 출구' }, { title: '버스', content: '1번' }],
  wreathGuide: [{ title: '화환', content: '지정 장소에만\r\n부탁드립니다.' }],
};
const guidePayload = encodeEditorDraft(ready, guideDraft, 31, 2, 5000)!;
assert.deepEqual(restoreEditorDraft(guidePayload, ready, 31, 5100)?.form, guideDraft);
const oldDraft = (fields: object) => JSON.stringify({ schema: 1, version: 31, step: 2, savedAt: 5000, fields });
assert.deepEqual(restoreEditorDraft(oldDraft({ groomAccountsText: '은행|00-11|예금주' }), ready, 31, 5100)?.form.groomAccounts,
  [{ bank: '은행', accountNumber: '00-11', accountHolder: '예금주' }]);
const partial = drafts.reviewEditorDraft(oldDraft({ kakaoLatitude: '36', galleryImages: ['/old'],
  greetingMessage: '복구할 인사말' }), moved, 32, 'owner-a', 5100)!;
assert.equal(partial.form.ceremonyAddress, moved.ceremonyAddress);
assert.equal(partial.form.kakaoLatitude, moved.kakaoLatitude);
assert.deepEqual(partial.form.galleryImages, moved.galleryImages);
assert.equal(partial.form.greetingMessage, '복구할 인사말');
assert.equal(partial.skipped.length, 2);
const originalLine = '테스트|은행|000-11|예금주 | 혼주';
assert.deepEqual(restoreEditorDraft(oldDraft({ groomAccountsText: originalLine }), accountDraft, 31, 5100)?.form.groomAccounts, [account]);
const unclearAccount = restoreEditorDraft(oldDraft({ brideAccountsText: originalLine }), ready, 31, 5100)!;
assert.equal(unclearAccount.needsAccountReview, true);
assert.deepEqual(unclearAccount.form.brideAccounts, [{ bank: '', accountNumber: '', accountHolder: originalLine }]);
assert.equal(restoreEditorDraft(oldDraft({ groomAccounts: [{ bank: 5 }] }), ready, 31, 5100), null);
assert.equal(restoreEditorDraft(oldDraft({ groomAccountsText: '', groomAccounts: [] }), ready, 31, 5100), null);
const legacy = restoreEditorDraft(oldDraft({
  venueGuideText: '주차|지하 1층\n\n입구는 동쪽\n버스|1번 | 2번', wreathGuideText: '화환|1층\n안내 데스크',
  greetingMessage: '다른 수정도 유지',
}), ready, 31, 5100)!;
assert.deepEqual(legacy.form.venueGuide, [{ title: '주차', content: '지하 1층\n\n입구는 동쪽' }, { title: '버스', content: '1번 | 2번' }]);
assert.deepEqual(legacy.form.wreathGuide, [{ title: '화환', content: '1층\n안내 데스크' }]);
assert.equal(legacy.form.greetingMessage, '다른 수정도 유지');
assert.equal(legacy.needsGuideReview, false);
const originalGuides = [{ title: '안내', content: '첫 줄\n입구 | 출구\n마지막 줄' }];
const unchanged = restoreEditorDraft(oldDraft({ venueGuideText: '안내|' + originalGuides[0].content }),
  { ...ready, venueGuide: originalGuides }, 31, 5100)!;
assert.deepEqual(unchanged.form.venueGuide, originalGuides);
const unclear = '화환|접수\n지정 장소|\n시간 준수|\n감사합니다.|';
const review = restoreEditorDraft(oldDraft({ wreathGuideText: unclear }), ready, 31, 5100)!;
assert.equal(review.needsGuideReview, true);
assert.deepEqual(review.form.wreathGuide, [{ title: '', content: unclear }], '구분이 모호한 과거 임시본은 원문을 남깁니다.');
assert.equal(restoreEditorDraft(oldDraft({ venueGuide: [{ title: '주차', content: 1 }] }), ready, 31, 5100), null);
assert.equal(restoreEditorDraft(oldDraft({ wreathGuideText: '배송|1층', wreathGuide: [] }), ready, 31, 5100), null);
const first = { ...ready, coverImageUrl: 'photo1', weddingIntro: createWeddingIntroSettings() };
const local = { ...first, photoLayout: { cover: { byDesign: { magazine: CENTER_CROP } } } };
const server = { ...first, photoLayout: { cover: { byDesign: { simple: CENTER_CROP } } } };
const rebased = rebaseWeddingEditorDraft(first, local, server);
assert.equal(rebased.hasOverlappingChanges, false);
assert.deepEqual(rebased.form.photoLayout?.cover?.byDesign, { simple: CENTER_CROP, magazine: CENTER_CROP });
const replaced = rebaseWeddingEditorDraft(first, local, { ...first, coverImageUrl: 'photo2' });
assert.equal(replaced.hasOverlappingChanges, true);
assert.equal(replaced.form.coverImageUrl, 'photo1');
// Exercise the complete app form -> saved JSON -> reopened form boundary.
const initialDashboard = {
  page: {
    config: { slug: 'test', eventType: 'wedding', couple: { groom: { name: '도윤' }, bride: { name: '서연' } },
      metadata: { images: {} } },
    features: { maxGalleryImages: 18 }, published: false, defaultTheme: 'simple',
  },
} as unknown as MobileInvitationDashboard;
function reopen(config: MobileInvitationSeed) {
  return { ...initialDashboard, page: { ...initialDashboard.page, config: JSON.parse(JSON.stringify(config)) } };
}

const couple = suggestWeddingCopy({
  ...ready, groom: { ...ready.groom, name: '도윤' }, bride: { ...ready.bride, name: '서연' },
}, ready);
// 예시 문구는 결혼식의 필수 문구에만 적용하고 사용자가 작성한 내용은 그대로 둡니다.
const emptyCopy = {
  ...couple, displayName: ' ', subtitle: '', description: '', shareTitle: '', shareDescription: '  ',
  greetingMessage: ' <br />\n<BR> ', greetingAuthor: '', giftMessage: '',
};
assert.equal(getOnboardingValidationMessage(0, emptyCopy), null);
assert.equal(getOnboardingValidationMessage(2, { ...emptyCopy, greetingMessage: '' }), null);
assert.equal(suggestWeddingCopy({ ...emptyCopy, groom: { ...emptyCopy.groom, name: '민재' } }, emptyCopy).description, '');
const defaults = buildConfigFromForm({ dashboard: initialDashboard, form: emptyCopy });
assert.equal(defaults.displayName, '도윤 · 서연');
assert.equal(defaults.metadata?.title, defaults.displayName);
assert.equal(defaults.metadata?.description, '도윤님과 서연님의 모바일 청첩장입니다.');
assert.equal(defaults.pageData?.greetingMessage, DEFAULT_WEDDING_GREETING);
assert.equal(prepareLiveDraft({ ...defaults, pageData: { greetingMessage: ' <br> ' } }, false).content.pageData.greetingMessage,
  DEFAULT_WEDDING_GREETING);
assert.equal(defaults.pageData?.greetingAuthor, '');
assert.equal(defaults.pageData?.subtitle, '');
assert.equal(defaults.description, '');
assert.equal(defaults.pageData?.giftInfo?.message, '');
assert.deepEqual(defaults.pageData?.giftInfo?.groomAccounts, []);
assert.deepEqual(defaults.pageData?.giftInfo?.brideAccounts, []);
assert.equal(defaults.couple.groom.father?.name, '');
assert.equal(defaults.couple.bride.mother?.phone, '');
assert.equal(buildManageFormFromDashboard(reopen(defaults)).greetingMessage, DEFAULT_WEDDING_GREETING);
const authored = { ...emptyCopy, displayName: '우리의 하루', description: '소중한 분들께', greetingMessage: '첫 줄<br>둘째 줄' };
const renamedAuthored = suggestWeddingCopy({ ...authored, groom: { ...authored.groom, name: '민재' } }, authored);
assert.equal(readiness.weddingDisplayCopy(renamedAuthored).shareTitle, authored.displayName);
assert.equal(readiness.weddingDisplayCopy(renamedAuthored).shareDescription, authored.description);
const customSaved = buildConfigFromForm({ dashboard: initialDashboard, form: authored });
assert.equal(customSaved.metadata?.title, authored.displayName);
assert.equal(customSaved.metadata?.description, authored.description);
assert.equal(customSaved.pageData?.greetingMessage, authored.greetingMessage);
const separate = reopen({ ...customSaved,
  metadata: { title: '', description: '', openGraph: { title: '별도 제목', description: '별도 문구' } },
  pageData: { ...customSaved.pageData, themeOverrides: { simple: { greetingMessage: '기본형 전용' } } },
});
const maintained = buildConfigFromForm({ dashboard: separate, form: buildManageFormFromDashboard(separate) });
assert.equal(maintained.pageData?.greetingMessage, authored.greetingMessage);
assert.deepEqual(maintained.pageData?.themeOverrides, separate.page.config.pageData?.themeOverrides);
assert.deepEqual(maintained.metadata?.openGraph, separate.page.config.metadata?.openGraph);

// 앱에서 기본 문구를 직접 입력한 경우에만 해당 공유 필드를 두 카드에 반영합니다.
const cardsPage = reopen({ ...customSaved, metadata: {
  title: '처음 제목', description: '처음 설명',
  openGraph: { title: '링크 전용 제목', description: '링크 전용 설명' },
  twitter: { title: '별도 제목', description: '별도 설명' },
} });
const cardsForm = buildManageFormFromDashboard(cardsPage);
const titleReset = buildConfigFromForm({ dashboard: cardsPage, form: { ...cardsForm, shareTitle: '도윤 · 서연' } });
const descriptionReset = buildConfigFromForm({ dashboard: cardsPage, form: {
  ...cardsForm, shareDescription: '도윤님과 서연님의 모바일 청첩장입니다.',
} });
for (const channel of ['openGraph', 'twitter'] as const) {
  const originalCard = cardsPage.page.config.metadata?.[channel];
  assert.equal(titleReset.metadata?.[channel]?.title, '도윤 · 서연');
  assert.equal(titleReset.metadata?.[channel]?.description, originalCard?.description);
  assert.equal(descriptionReset.metadata?.[channel]?.description, '도윤님과 서연님의 모바일 청첩장입니다.');
  assert.equal(descriptionReset.metadata?.[channel]?.title, originalCard?.title);
}

const legacyBlank = reopen({ ...customSaved, pageData: { greetingMessage: '', themeOverrides: { simple: { greetingMessage: '기존 기본형 문구' } } } });
const legacyResaved = buildConfigFromForm({ dashboard: legacyBlank, form: buildManageFormFromDashboard(legacyBlank) });
assert.equal(legacyResaved.pageData?.greetingMessage, '', '이전 공통 문구가 비어도 기본형 전용 문구를 덮어쓰지 않습니다.');
assert.equal(legacyResaved.pageData?.themeOverrides?.simple?.greetingMessage, '기존 기본형 문구');
const otherEvent = buildConfigFromForm({ dashboard: reopen({ ...defaults, eventType: 'birthday' }),
  form: { ...emptyCopy, weddingIntro: undefined, greetingMessage: '' } });
assert.equal(otherEvent.displayName, '');
assert.equal(otherEvent.pageData?.greetingMessage, '');
assert.equal(otherEvent.metadata?.description, '');

for (const role of ['groom', 'bride'] as const) {
  const erased = suggestWeddingCopy({ ...couple, [role]: { ...couple[role], name: '' } }, couple);
  const draftConfig = buildConfigFromForm({ dashboard: initialDashboard, form: readiness.editorFormForStorage(erased, false) });
  const draftPage = reopen(draftConfig);
  const reloaded = buildManageFormFromDashboard(draftPage);
  assert.equal(reloaded[role].name, role === 'groom' ? '신랑 입력 전' : '신부 입력 전');
  assert.equal(weddingReadiness(reloaded).missing[0]?.step, 'basic');
  const rename = (form: typeof reloaded) =>
    suggestWeddingCopy({ ...form, [role]: { ...form[role], name: role === 'groom' ? '민재' : '수진' } }, form);
  const corrected = rename(reloaded);
  const finalConfig = buildConfigFromForm({ dashboard: draftPage, form: readiness.editorFormForStorage(corrected, true) });
  const finalForm = buildManageFormFromDashboard(reopen(finalConfig));
  const expectedTitle = role === 'groom' ? '민재 · 서연' : '도윤 · 수진';
  const expectedDescription = role === 'groom' ? '민재님과 서연님의 모바일 청첩장입니다.' : '도윤님과 수진님의 모바일 청첩장입니다.';
  assert.equal(finalForm.displayName, expectedTitle, '비공개 저장 후 빈 이름을 채우면 자동 제목이 다시 바뀌어야 합니다.');
  assert.equal(finalForm.shareTitle, expectedTitle);
  assert.equal(finalForm.description, expectedDescription);
  assert.equal(finalForm.shareDescription, expectedDescription);
  assert.equal(finalConfig.metadata?.openGraph?.title, expectedTitle);
  assert.deepEqual(weddingReadiness(finalForm).missing, []);
  assert.equal(readiness.canSaveEditorNames(reloaded, true), false);
  const edited = rename({ ...reloaded, displayName: '한여름의 시작', shareTitle: '우리의 초대', shareDescription: '함께해 주세요.' });
  assert.equal(edited.displayName, '한여름의 시작');
  assert.equal(edited.shareTitle, '우리의 초대');
  assert.equal(edited.shareDescription, '함께해 주세요.');
}

const customizedCard = buildConfigFromForm({ dashboard: initialDashboard, form: couple });
const customPage = reopen({ ...customizedCard, metadata: { ...customizedCard.metadata,
  openGraph: { title: '가족에게 전하는 초대', description: '우리 가족을 위한 별도 안내입니다.' } } });
const erasedGroom = suggestWeddingCopy({ ...couple, groom: { ...couple.groom, name: '' } }, couple);
const privateSave = buildConfigFromForm({ dashboard: customPage, form: readiness.editorFormForStorage(erasedGroom, false) });
assert.equal(privateSave.metadata?.openGraph?.title, '가족에게 전하는 초대');
const afterErasing = buildManageFormFromDashboard(reopen(privateSave));
const completed = suggestWeddingCopy({ ...afterErasing, groom: { ...afterErasing.groom, name: '민재' } }, afterErasing);
const finalSave = buildConfigFromForm({ dashboard: reopen(privateSave), form: completed });
assert.deepEqual(finalSave.metadata?.openGraph, customPage.page.config.metadata?.openGraph);

const gallery = { ...ready, galleryImages: ['A', 'B'], galleryImageThumbnailUrls: ['a', 'b'] };
const galleryDraft = encodeEditorDraft(gallery, { ...gallery, galleryImages: ['B', 'A'],
  galleryImageThumbnailUrls: ['b', 'a'] }, 31, 4, 5000, 'owner-a')!;
const cropped = { gallery: [{ common: { ...CENTER_CROP, x: 22 } }] };
const remotePage = reopen(buildConfigFromForm({ dashboard: initialDashboard, form: { ...gallery, photoLayout: cropped } }));
const remoteForm = buildManageFormFromDashboard(remotePage);
assert.deepEqual(remoteForm.photoLayout, cropped);
const olderGallery = drafts.reviewEditorDraft(galleryDraft, remoteForm, 32, 'owner-a', 5100)!;
const galleryChoices = drafts.editorChanges(remoteForm, olderGallery.form);
const picked = drafts.chooseEditorChanges(remoteForm, galleryChoices, ['coverImageUrl']);
const serialized = buildConfigFromForm({ dashboard: remotePage, form: picked });
assert.deepEqual(serialized.pageData?.galleryImages, ['B', 'A']);
assert.deepEqual(serialized.pageData?.photoLayout, {}, 'A에만 있던 구도가 복구한 첫 사진 B에 적용되면 안 됩니다.');
assert.deepEqual(buildManageFormFromDashboard(reopen(serialized)).photoLayout, {});
const keepRemote = drafts.chooseEditorChanges(remoteForm, galleryChoices, []);
assert.deepEqual(buildConfigFromForm({ dashboard: remotePage, form: keepRemote }).pageData?.photoLayout, cropped);

// A draft changed only garden and the on/off switch. The PC changed simple independently.
const introBase = { ...ready, weddingIntro: createWeddingIntroSettings() };
const deviceIntro = createWeddingIntroSettings(false);
deviceIntro.byDesign.garden = 'video-hanji';
const webIntro = createWeddingIntroSettings();
webIntro.byDesign.simple = 'video-waltz';
const introDraft = encodeEditorDraft(introBase, { ...introBase, weddingIntro: deviceIntro }, 31, 5, 5000, 'owner-a')!;
const introPage = reopen(buildConfigFromForm({ dashboard: initialDashboard, form: { ...ready, weddingIntro: webIntro } }));
const webForm = buildManageFormFromDashboard(introPage);
const introReview = drafts.reviewEditorDraft(introDraft, webForm, 32, 'owner-a', 5100)!;
const introChoices = drafts.editorChanges(webForm, introReview.form);
const gardenChoice = introChoices.find(item => item.id === 'weddingIntro.byDesign.garden');
assert.ok(gardenChoice, '인트로는 디자인별로 비교하고 선택할 수 있어야 합니다.');
assert.match(gardenChoice.label, /가든/);
assert.equal(gardenChoice.mine, '한지 원앙');
assert.equal(introChoices.find(item => item.id === 'weddingIntro.byDesign.simple')?.current, '달빛 왈츠');
assert.equal(introChoices.find(item => item.id === 'weddingIntro.enabled')?.mine, '꺼짐');
const selectedIntro = drafts.chooseEditorChanges(webForm, introChoices, [gardenChoice.id]);
const savedIntro = buildConfigFromForm({ dashboard: introPage, form: selectedIntro });
const reopenedIntro = buildManageFormFromDashboard(reopen(savedIntro));
assert.equal(reopenedIntro.weddingIntro?.byDesign.garden, 'video-hanji');
assert.equal(reopenedIntro.weddingIntro?.byDesign.simple, 'video-waltz');
assert.equal(reopenedIntro.weddingIntro?.enabled, true);
assert.deepEqual(webForm.weddingIntro, webIntro, '비교 중에는 최신본 원문을 바꾸지 않습니다.');
const disabled = drafts.chooseEditorChanges(webForm, introChoices, ['weddingIntro.enabled']);
assert.deepEqual(disabled.weddingIntro, { ...webIntro, enabled: false });
const combined = drafts.chooseEditorChanges(webForm, introChoices, [gardenChoice.id, 'weddingIntro.enabled']);
assert.equal(combined.weddingIntro?.byDesign.simple, 'video-waltz');
assert.equal(combined.weddingIntro?.byDesign.garden, 'video-hanji');
assert.equal(combined.weddingIntro?.enabled, false);
console.log('모바일 작성 안내, 자동 문구, 기기 복구 및 구도 충돌 검사 통과');
