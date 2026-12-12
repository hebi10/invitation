import assert from 'node:assert/strict';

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

const sharing = await import('../src/lib/invitationSharing');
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
