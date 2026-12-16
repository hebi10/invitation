import assert from 'node:assert/strict';
import { buildCreateValidationRules } from '../src/features/create/shared';
import { buildConfigFromForm } from '../src/features/manage/buildConfigFromForm';
import { buildManageFormFromDashboard } from '../src/features/manage/shared';
import * as linkedCards from '../src/lib/linkedInvitationCardsModel';
import {
  buildLinkedInvitationCardFromPageSummary,
  getLinkedInvitationThemeKeys,
  mergeLinkedInvitationCard,
  sanitizeLinkedInvitationCards,
} from '../src/lib/linkedInvitationCardsModel';
import type { MobileInvitationDashboard, MobileInvitationSeed, MobilePageSummary } from '../src/types/mobileInvitation';

const rules = buildCreateValidationRules({
  groomKoreanName: '신랑',
  brideKoreanName: '신부',
  groomEnglishName: 'Groom',
  brideEnglishName: 'Bride',
  pageIdentifier: 'wedding-test',
  selectedTheme: null,
});

assert.equal(rules.every((rule) => rule.passed), true,
  '웨딩 청첩장은 디자인 선택 없이 생성할 수 있어야 합니다.');
assert.equal(buildCreateValidationRules({
  groomKoreanName: '', brideKoreanName: '신부', groomEnglishName: 'Groom',
  brideEnglishName: 'Bride', pageIdentifier: 'wedding-test', selectedTheme: null,
}).find((rule) => rule.label === '신랑 한글 이름')?.passed, false,
  '기본 정보 필수 검증은 유지해야 합니다.');

const themes = ['simple', 'hanji', 'swiss', 'magazine', 'garden', 'postcard'];
const summary: MobilePageSummary = {
  slug: 'our-day', displayName: '우리의 결혼식', defaultTheme: 'simple',
  productTier: 'premium', published: false, ticketCount: 0,
  features: { maxGalleryImages: 18, shareMode: 'card', showCountdown: true, showGuestbook: true, showMusic: true },
  displayPeriod: { enabled: false, startDate: null, endDate: null },
};
const seed: MobileInvitationSeed = {
  eventType: 'wedding', slug: summary.slug, displayName: summary.displayName,
  description: '', date: '', venue: '', groomName: '', brideName: '',
  couple: { groom: { name: '' }, bride: { name: '' } },
  variants: { simple: { available: true, displayName: '기본형', path: '/our-day/simple' } },
};

const draft = buildLinkedInvitationCardFromPageSummary(summary, { config: seed });
assert.equal(typeof linkedCards.getSelectedInvitationTheme, 'function',
  '미리보기와 공유가 청첩장별 현재 선택을 함께 사용해야 합니다.');
const selected = { slug: draft.slug, theme: 'hanji' as const };
assert.equal(linkedCards.getSelectedInvitationTheme(draft, selected), 'hanji');
assert.equal(linkedCards.getSelectedInvitationTheme({ ...draft, slug: 'another' }, selected), 'simple');
assert.equal(linkedCards.getSelectedInvitationTheme(draft, { ...selected, theme: 'romantic' }), 'simple');
assert.deepEqual(getLinkedInvitationThemeKeys(draft), themes,
  '기본형만 저장된 비공개 초안에서도 여섯 디자인을 확인할 수 있어야 합니다.');
const [oldCard, legacyCard] = sanitizeLinkedInvitationCards([
  { ...summary, defaultTheme: 'vow', linkedThemes: [{ key: 'vow' }, { key: 'gyeol' }] },
  { ...summary, defaultTheme: 'classic-r', availableThemeKeys: ['classic-r', 'emotional'] },
]);
for (const privateUrl of [
  'https://invite.msgnote.kr/mobile-preview/our-day/simple#private',
  'https://invite.msgnote.kr/our-day?preview=true',
  'https://invite.msgnote.kr/mobile-preview/our-day/simple',
  'javascript:invalid',
]) {
  const [restored] = sanitizeLinkedInvitationCards([{
    ...summary, publicUrl: privateUrl, linkedThemes: [{ key: 'simple', previewUrl: privateUrl }],
  }]);
  assert.equal(restored.publicUrl, null);
  assert.equal(restored.linkedThemes[0].previewUrl, null);
}
for (const stored of [oldCard, legacyCard]) {
  assert.deepEqual(stored.linkedThemes.map(({ key }) => key), themes);
  const updated = buildLinkedInvitationCardFromPageSummary({ ...summary, defaultTheme: 'garden' }, {
    config: seed,
    links: { publicUrl: 'https://invite.msgnote.kr/our-day', previewUrls: {
      default: 'https://invite.msgnote.kr/our-day/garden',
      garden: 'https://invite.msgnote.kr/our-day/garden',
    } },
  });
  const merged = mergeLinkedInvitationCard(stored, updated);
  assert.equal(linkedCards.getSelectedInvitationTheme(merged, null), 'simple');
  assert.equal(linkedCards.getSelectedInvitationTheme(merged, null, merged.defaultTheme), 'garden',
    '보내기 모달에서는 청첩장의 현재 대표 디자인부터 확인합니다.');
  assert.equal(linkedCards.getSelectedInvitationTheme(merged, selected, merged.defaultTheme), 'hanji');
  assert.equal(linkedCards.getSelectedInvitationTheme(merged, { ...selected, slug: 'another' }, merged.defaultTheme), 'garden');
  assert.equal(linkedCards.getSelectedInvitationTheme(merged, null, 'vow'), 'simple');
  assert.deepEqual(getLinkedInvitationThemeKeys(merged), themes);
  assert.equal(merged.defaultTheme, 'garden', '관리 화면의 첫 선택이 대표 주소를 바꾸면 안 됩니다.');
  assert.equal(merged.linkedThemes[0].previewUrl, null);
  assert.equal(merged.linkedThemes[4].previewUrl, 'https://invite.msgnote.kr/our-day/garden');
  assert.deepEqual(getLinkedInvitationThemeKeys(mergeLinkedInvitationCard(merged,
    buildLinkedInvitationCardFromPageSummary(summary))), themes);
}
const birthday = buildLinkedInvitationCardFromPageSummary({ ...summary, defaultTheme: 'birthday-minimal' }, {
  config: { ...seed, eventType: 'birthday', variants: {
    'birthday-minimal': { available: true, displayName: '생일', path: '/our-day/birthday-minimal' },
  } },
});
assert.deepEqual(getLinkedInvitationThemeKeys(birthday), ['birthday-minimal']);

const stored = {
  ceremonyTime: '오후 1:00', ceremony: { time: '오후 1:00', location: '1층' },
  ceremonyAddress: '공통 주소', greetingMessage: '공통 인사',
  galleryImages: ['common.jpg'], giftInfo: { message: '공통 계좌 안내' },
  themeOverrides: {
    simple: {
      ceremonyTime: '오후 2:00', ceremony: { time: '오후 2:00', location: '2층' },
      ceremonyAddress: '기본형 주소', greetingMessage: '기본형 인사',
      galleryImages: ['simple.jpg'], giftInfo: { message: '기본형 계좌 안내' },
    },
    romantic: { ceremony: { time: '오후 3:00' }, ceremonyAddress: '과거 주소' },
  },
};
function asDashboard(config: MobileInvitationSeed) {
  return { page: { ...summary, config } } as unknown as MobileInvitationDashboard;
}
const dashboard = asDashboard({
  ...seed, pageData: stored, date: '2027년 4월 17일 토요일',
  weddingDateTime: { year: 2027, month: 3, day: 17, hour: 13, minute: 0 },
});
const initial = buildManageFormFromDashboard(dashboard);
assert.equal(initial.ceremonyAddress, '기본형 주소');
assert.equal(initial.ceremonyLocation, '2층');
assert.equal(initial.weddingTimeInput, '1400');
assert.equal(initial.giftMessage, '기본형 계좌 안내');
assert.deepEqual(initial.galleryImages, ['simple.jpg']);
const untouched = buildConfigFromForm({ dashboard, form: { ...initial, displayName: '제목 수정' } });
assert.deepEqual(untouched.pageData, stored, '다른 항목을 저장할 때 공통 본문과 기존 디자인의 별도 값을 각각 보존합니다.');
assert.equal(untouched.weddingDateTime?.hour, 13);

const edited = buildConfigFromForm({ dashboard, form: {
  ...initial, ceremonyAddress: '', weddingTimeInput: '1300', greetingMessage: '수정한 인사',
  galleryImages: ['new.jpg'], galleryImageThumbnailUrls: ['thumb.jpg'], giftMessage: '계좌 안내 변경',
} });
for (const changed of [edited.pageData, edited.pageData?.themeOverrides?.simple]) {
  assert.equal(changed?.ceremonyTime, '오후 1:00');
  assert.equal(changed?.ceremony?.time, '오후 1:00');
  assert.equal(changed?.ceremonyAddress, '');
  assert.equal(changed?.greetingMessage, '수정한 인사');
  assert.equal(changed?.giftInfo?.message, '계좌 안내 변경');
  assert.deepEqual(changed?.galleryImages, ['new.jpg']);
}
assert.equal(edited.pageData?.ceremony?.location, '1층');
assert.equal(edited.pageData?.themeOverrides?.simple?.ceremony?.location, '2층');
assert.deepEqual(edited.pageData?.themeOverrides?.romantic, stored.themeOverrides.romantic);
assert.equal(buildManageFormFromDashboard(asDashboard(edited)).ceremonyAddress, '');
assert.equal(buildManageFormFromDashboard(asDashboard(edited)).weddingTimeInput, '1300');
assert.deepEqual(buildManageFormFromDashboard(asDashboard(edited)).galleryImageThumbnailUrls, ['thumb.jpg']);
const rescheduled = buildConfigFromForm({ dashboard, form: { ...initial, weddingTimeInput: '1600' } });
assert.equal(rescheduled.pageData?.themeOverrides?.simple?.ceremony?.time, '오후 4:00');
assert.equal(rescheduled.pageData?.themeOverrides?.romantic?.ceremony?.time, '오후 3:00');
console.log('mobile wedding design access tests passed');
