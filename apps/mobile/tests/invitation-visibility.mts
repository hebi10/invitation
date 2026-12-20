import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

import { getInvitationVisibility } from '../src/features/manage/invitationVisibility';

const now = Date.parse('2026-11-03T12:00:00Z');
const period = {
  enabled: true,
  startDate: '2026-11-01T12:00:00Z',
  endDate: '2026-11-30T12:00:00Z',
};

assert.equal(getInvitationVisibility(false, period, now).label, '비공개');
assert.equal(getInvitationVisibility(true, { ...period, enabled: false }, now).label, '공개 중');
assert.equal(getInvitationVisibility(true, period, now).label, '공개 중');
assert.equal(getInvitationVisibility(true, period, Date.parse(period.startDate)).isPublic, true,
  '노출 시작 시각부터 하객이 열 수 있어야 합니다.');
assert.equal(getInvitationVisibility(true, period, Date.parse(period.endDate)).isPublic, true,
  '노출 종료 시각까지 하객이 열 수 있어야 합니다.');
assert.equal(getInvitationVisibility(true, period, Date.parse(period.startDate) - 1).label, '노출 시작 전');
assert.equal(getInvitationVisibility(true, period, Date.parse(period.endDate) + 1).label, '노출 종료');
for (const incompletePeriod of [
  { ...period, startDate: null },
  { ...period, endDate: null },
  { ...period, startDate: 'invalid' },
]) {
  assert.equal(getInvitationVisibility(true, incompletePeriod, now).label, '노출 기간 확인 필요');
  assert.equal(getInvitationVisibility(true, incompletePeriod, now).isPublic, false);
}

console.log('mobile invitation visibility tests passed');

// Keep the fixture and the app in one module graph. Node 20 + tsx can load
// separate constructors for the same .ts class through ESM and CommonJS.
const loadMobile = createRequire(import.meta.url);
const sharing = loadMobile('../src/lib/invitationSharing.ts') as typeof import('../src/lib/invitationSharing');
const { MobileApiError } = loadMobile('../src/lib/apiErrors.ts') as typeof import('../src/lib/apiErrors');
assert.equal(typeof sharing.getMobilePublicLinkTarget, 'function', '주소 복사 시에도 공개 기간을 확인해야 합니다.');
const origin = 'https://invite.msgnote.kr';
const card = { slug: 'wedding', publicUrl: origin + '/wedding', published: true, displayPeriod: period };
for (const [item, at, allowed] of [
  [card, now, true],
  [card, Date.parse(period.startDate), true],
  [card, Date.parse(period.endDate), true],
  [card, Date.parse(period.startDate) - 1, false],
  [card, Date.parse(period.endDate) + 1, false],
  [{ ...card, published: false }, now, false],
  [{ ...card, displayPeriod: { ...period, endDate: null } }, now, false],
  [{ ...card, displayPeriod: { ...period, startDate: 'invalid' } }, now, false],
  [{ ...card, displayPeriod: { ...period, enabled: false } }, now, true],
] as const) {
  const copy = sharing.getMobilePublicLinkTarget(origin, item, at);
  const kakao = sharing.buildMobileKakaoShareTarget(origin, item, 'simple', at);
  assert.equal(copy.url, allowed ? card.publicUrl : null);
  assert.equal(Boolean(copy.url), Boolean(kakao.url));
  if (!allowed) assert.equal(copy.notice, kakao.notice);
}
for (const publicUrl of [null, '', 'wedding', origin + '/other', 'https://other.test/wedding',
  origin + '/wedding?preview=true', origin + '/wedding#private', 'javascript:invalid']) {
  assert.equal(sharing.getMobilePublicLinkTarget(origin, { ...card, publicUrl }, now).url, null);
}
console.log('공유 및 주소 복사 경계와 공개 URL 검증 통과');

assert.equal(typeof sharing.getVerifiedMobileShareTarget, 'function',
  '복사와 카카오톡 공유 모두 실행 시점의 서버 공개 상태를 검사해야 합니다.');
const session = { pageSlug: 'wedding', token: 'test-only', expiresAt: now + 60_000 };
const linked = { ...card, session, publicUrl: origin + '/mobile-preview/wedding/simple#private' };
const latest = {
  authenticated: true, pageSlug: 'wedding',
  page: {
    ...card, publicAccess: { isPublic: true, adminLabel: '공개 중' }, defaultTheme: 'simple' as const,
    displayName: '청첩장', productTier: 'premium' as const, ticketCount: 0,
    features: { shareMode: 'card' as const, maxGalleryImages: 18, showMusic: true, showGuestbook: true, showCountdown: true },
  },
  links: { publicUrl: card.publicUrl, previewUrls: { default: linked.publicUrl } },
};
const request = async (target: Parameters<typeof sharing.getVerifiedMobileShareTarget>[2], response = latest) =>
  sharing.getVerifiedMobileShareTarget(origin, linked, target, async () => response, now);
assert.equal((await request({ kind: 'base' })).url, origin + '/wedding');
assert.equal((await request({ kind: 'base' }, { ...latest, links: { ...latest.links, publicUrl: linked.publicUrl } })).url, null);
for (const theme of ['simple', 'hanji', 'swiss', 'magazine', 'garden', 'postcard']) {
  assert.equal((await request({ kind: 'copy', theme })).url, origin + '/wedding/' + theme);
  assert.equal((await request({ kind: 'kakao', theme })).url, origin + '/mobile-share/wedding/' + theme);
}
for (const theme of ['romantic', 'birthday-minimal', '../simple', '']) {
  assert.equal((await request({ kind: 'copy', theme })).url, null);
  assert.equal((await request({ kind: 'kakao', theme })).url, null);
}
for (const kind of ['copy', 'kakao'] as const) {
  const otherEvent = { ...latest, page: { ...latest.page, defaultTheme: 'birthday-minimal' as const } };
  const target = await sharing.getVerifiedMobileShareTarget(
    origin, linked, { kind, theme: 'simple' }, async () => otherEvent, now
  );
  assert.equal(target.url, null, '저장된 웨딩 키를 다른 종류의 행사에 사용하면 안 됩니다.');
}
for (const target of [{ kind: 'base' }, { kind: 'copy', theme: 'simple' }, { kind: 'kakao', theme: 'simple' }] as const) {
  for (const response of [
    { ...latest, authenticated: false },
    { ...latest, pageSlug: 'other' },
    { ...latest, page: { ...latest.page, slug: 'other' } },
    { ...latest, page: { ...latest.page, published: false } },
    { ...latest, page: { ...latest.page, publicAccess: { isPublic: false, adminLabel: '보류' } } },
    { ...latest, page: { ...latest.page, publicAccess: undefined } },
    { ...latest, page: { ...latest.page, displayPeriod: { ...period, endDate: '2000-01-01' } } },
    { ...latest, page: { ...latest.page, displayPeriod: { ...period, startDate: '2999-01-01' } } },
  ]) {
    const result = await sharing.getVerifiedMobileShareTarget(origin, linked, target, async () => response, now);
    assert.equal(result.url, null, '캐시가 공개 상태여도 서버에서 이용을 확인하지 못하면 전송할 수 없습니다.');
    assert.ok(result.notice);
  }
  const offline = await sharing.getVerifiedMobileShareTarget(origin, linked, target, async () => {
    throw new Error('offline');
  }, now);
  assert.equal(offline.url, null);
  assert.ok(offline.notice);
  for (const [code, expected] of [['MAINTENANCE', /점검/], [undefined, /잠시/]] as const) {
    const result = await sharing.getVerifiedMobileShareTarget(origin, linked, target, async () => {
      throw new MobileApiError('sensitive error details', 503, code);
    }, now);
    assert.equal(result.url, null);
    assert.match(result.notice, expected);
    assert.doesNotMatch(result.notice, /sensitive/);
  }
  const other = { ...linked, session: { ...session, pageSlug: 'other' } };
  assert.equal((await sharing.getVerifiedMobileShareTarget(origin, other, target, async () => latest, now)).url, null);
}
console.log('최신 공개 상태 검증과 디자인별 주소 분리 확인 통과');
