import assert from 'node:assert/strict';
import { encodeEditorDraft, restoreEditorDraft } from '../apps/mobile/src/features/manage/editorDraft';
import { rebaseWeddingEditorDraft } from '../apps/mobile/src/features/manage/editorSavePolicy';
import { createWeddingIntroSettings } from '../apps/mobile/src/lib/weddingIntro';
import { CENTER_CROP } from '../src/contracts/weddingPhoto';
import { EMPTY_FORM } from '../apps/mobile/src/features/manage/shared';
import { getEditorContactError, suggestWeddingCopy, weddingReadiness } from '../apps/mobile/src/features/manage/editorReadiness';

const blank = {
  ...EMPTY_FORM,
  weddingIntro: null,
  groom: { ...EMPTY_FORM.groom, name: '신랑 입력 전' },
  bride: { ...EMPTY_FORM.bride, name: '신부 입력 전' },
  displayName: '신랑 입력 전 · 신부 입력 전',
  shareDescription: '신랑 입력 전님과 신부 입력 전님의 모바일 청첩장입니다.',
};
assert.equal(weddingReadiness(blank).missing.length, 4);
const names = suggestWeddingCopy({
  ...blank, groom: { ...blank.groom, name: '민재' }, bride: { ...blank.bride, name: '현지' }
}, blank);
assert.equal(names.displayName, '민재 · 현지');
assert.equal(names.shareTitle, names.displayName);
assert.equal(names.shareDescription, '민재님과 현지님의 모바일 청첩장입니다.');
const custom = { ...names, displayName: '우리의 봄', shareDescription: '꼭 와 주세요.' };
const renamed = suggestWeddingCopy({ ...custom, groom: { ...custom.groom, name: '민준' } }, custom);
assert.equal(renamed.displayName, '우리의 봄');
assert.equal(renamed.shareDescription, custom.shareDescription);
assert.equal(renamed.shareTitle, '민준 · 현지');
assert.equal(suggestWeddingCopy({ ...blank, weddingIntro: undefined }, blank).shareTitle, '');
const webCopy = { ...names, displayName: '민재 ♥ 현지', shareTitle: '민재 ♥ 현지',
  greetingAuthor: '민재 · 현지', shareDescription: '민재님과 현지님의 소중한 날에 초대합니다.' };
const withNewName = suggestWeddingCopy({ ...webCopy, groom: { ...webCopy.groom, name: '시우' } }, webCopy);
assert.equal(withNewName.shareTitle, '시우 ♥ 현지');
assert.equal(withNewName.displayName, '시우 ♥ 현지');
assert.equal(withNewName.shareDescription, '시우님과 현지님의 소중한 날에 초대합니다.');
assert.equal(withNewName.greetingAuthor, '시우 · 현지');
const ready = { ...names, venue: '로즈홀', ceremonyAddress: '상세 주소', weddingDateInput: '20270712', weddingTimeInput: '1130' };
assert.deepEqual(weddingReadiness(ready).missing, []);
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
console.log('모바일 작성 안내, 자동 문구, 기기 복구 및 구도 충돌 검사 통과');
