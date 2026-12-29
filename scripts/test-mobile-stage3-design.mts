import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { getOwnedInvitationStatus } from '../apps/mobile/src/features/manage/ownedInvitationPresentation';
import { getInvitationVisibility } from '../apps/mobile/src/features/manage/invitationVisibility';
import { formatDateLabel, formatDisplayPeriod } from '../apps/mobile/src/features/manage/linkedInvitationDisplay';

const read = (path: string) => readFileSync(path, 'utf8');

assert.deepEqual(getOwnedInvitationStatus({ published: false }), {
  label: '비공개',
  tone: 'neutral',
});
assert.deepEqual(getOwnedInvitationStatus({ published: true }), {
  label: '공개 설정',
  tone: 'neutral',
});
assert.deepEqual(getOwnedInvitationStatus({
  published: true,
  publicAccess: { isPublic: false, adminLabel: '노출 시작 전' },
}), { label: '노출 시작 전', tone: 'notice' });
assert.deepEqual(getOwnedInvitationStatus({
  published: true,
  publicAccess: { isPublic: false, adminLabel: '노출 종료' },
}), { label: '노출 종료', tone: 'notice' });
assert.deepEqual(getOwnedInvitationStatus({
  published: true,
  publicAccess: { isPublic: true, adminLabel: '공개 가능' },
}), { label: '공개 중', tone: 'success' });
assert.deepEqual(getOwnedInvitationStatus({
  published: true,
  publicAccess: { isPublic: true, adminLabel: '공개 중' },
}), { label: '공개 중', tone: 'success' });
assert.deepEqual(getOwnedInvitationStatus({
  published: false,
  publicAccess: { isPublic: false, adminLabel: '비공개' },
}), { label: '비공개', tone: 'neutral' });

const referenceTime = Date.parse('2026-11-05T15:00:00+09:00');
const activePeriod = {
  enabled: true,
  startDate: '2026-01-01T00:00:00+09:00',
  endDate: '2027-12-31T23:59:59+09:00',
};
assert.equal(getInvitationVisibility(true, activePeriod, referenceTime).label, '공개 중');
assert.equal(getInvitationVisibility(false, activePeriod, referenceTime).label, '비공개');
assert.equal(formatDateLabel('2026-01-01T00:00:00+09:00'), '2026년 1월 1일');
assert.match(formatDisplayPeriod(activePeriod), /2026년 1월 1일 ~ 2027년 12월 31일/);
assert.equal(getInvitationVisibility(true, {
  ...activePeriod,
  startDate: '2027-01-01T00:00:00+09:00',
}, referenceTime).label, '노출 시작 전');

const summary = read('apps/mobile/src/components/InvitationSummaryCard.tsx');
const account = read('apps/mobile/src/components/AccountInvitationsSection.tsx');
const linked = read('apps/mobile/src/features/manage/components/LinkedInvitationsSection.tsx');
const content = read('apps/mobile/src/constants/content.ts');
const drafts = read('apps/mobile/src/components/DraftInvitationsSection.tsx');
const manage = read('apps/mobile/src/features/screens/manage.tsx');
const capture = read('scripts/capture-mobile-android.py');

assert.match(summary, /selected && protectedCover && validImageUrl/);
assert.match(summary, /source=\{\{ uri: validImageUrl \}\}/);
assert.match(summary, /validImageUrl \? '미리보기 없음' : '사진 없음'/);
assert.match(summary, /borderColor: selected \? palette\.accent : palette\.cardBorder/);
assert.match(summary, /styles\.headingRow/);
assert.match(summary, /periodLabel \? \(/);
assert.match(summary, /statusTone === 'notice' \? palette\.noticeSoft/);
assert.match(summary, /coverImageUrl|imageUrl/);
assert.match(account, /<InvitationSummaryCard/);
assert.match(account, /getOwnedInvitationStatus\(item\)/);
assert.match(account, /listMobileCustomerInvitations\(apiBaseUrl, token\)/);
assert.doesNotMatch(account, /MAX_LINKED_INVITATION_CARD_COUNT|slice\(0, 8\)/);
assert.match(account, /onOpen\(item\.slug\)/);
assert.match(account, /onOpen=\{\(slug, action\) => void openInvitation\(slug, action\)\}/);
assert.match(account, /action === 'design' \? \{ designSlug: slug \}/);
assert.match(account, /onOpen\(item\.slug, 'design'\)\}[^>]*>\s*보내기\s*<\/ActionButton>/);
assert.match(account, /onOpenGuestbook[\s\S]*?방명록/);
assert.match(account, /새로 만들기/);
assert.match(account, /목록 다시 불러오기/);
assert.match(account, /계정에 등록된 청첩장이 없습니다/);
assert.match(linked, /<InvitationSummaryCard/);
assert.match(linked, /getInvitationVisibility\(published, card\.displayPeriod\)/);
assert.match(linked, /onOpenEditor/);
assert.match(linked, /onOpenDesign\(activeLinkedInvitationCard\)\}[^>]*>\s*청첩장 보내기\s*<\/ActionButton>/);
assert.match(linked, /onOpenDesign\(item\)\}[^>]*>\s*청첩장 보내기\s*<\/ActionButton>/);
assert.match(linked, /onActivateLinkedInvitation\(item\)/);
assert.match(linked, /onRecoverPendingPurchase/);
assert.match(linked, /pendingExtensionSlug === activeLinkedInvitationCard\.slug/);
assert.doesNotMatch(linked, /5,000원 · 6개월 연장/);
assert.doesNotMatch(linked, /onOpenGuestbook|dashboardCommentCount/);
assert.doesNotMatch(manage, /<GuestbookModal|useGuestbook\(|manageComment|includeComments: true/);
assert.match(account, /onOpenGuestbook\(item\)/);
assert.match(account, /<OwnerGuestbook/);
const ownerModal = read('apps/mobile/src/features/manage/components/OwnerGuestbook.tsx');
assert.match(ownerModal, /loading && comments\.length === 0/, '최초 소유자 인증 갱신 도중 만료 타이머가 빈 창을 닫지 않습니다.');
assert.match(account, /guestbookTarget\?\.uid === customerSession\.uid/);
assert.match(manage, /'owned' \| 'linked'/);
const editorNav = read('apps/mobile/src/features/manage/components/EditorStepNavigation.tsx');
assert.match(editorNav, /'저장 후 다음'/);
assert.match(editorNav, /reviewing \? onReturn : last \? onFinish : onNext/);
assert.match(manage, /advance: true, applyPublicationChange: false/, '다음은 공개 상태를 유지하며 저장합니다.');
assert.match(manage, /const pendingPrivate = invitationForm\.formBaseline\.published && !invitationForm\.form\.published;/);
assert.match(manage, /pendingPrivate=\{pendingPrivate && invitationForm\.savedPublished\}/);
assert.match(manage, /handleSaveEditor\(\{ applyPublicationChange: pendingPrivate \}\)/);
assert.match(manage, /onSavedVersion/);
assert.match(manage, /setSavedNextSteps\(\{[\s\S]{0,240}getSelectedInvitationTheme\(activeLinkedInvitationCard, selection, editorTheme\)/);
assert.match(manage, /editorIdentity\.current\.uid === customerSession\?\.uid/);
assert.match(manage, /savedNextSteps\.version === dashboard\.page\.version/);
assert.match(manage, /handleOpenThemeLink\(activeLinkedInvitationCard, savedNextSteps\.theme/);
assert.match(linked, /title="기기 연동 청첩장"/);
assert.match(linked, /이용 기간 ·/);
assert.doesNotMatch(account + linked + content, /디자인·공유/);
assert.match(manage, /getSelectedInvitationTheme\(previewLinkTargetCard, selection, previewLinkTargetCard\.defaultTheme\)/);
assert.match(content, /‘청첩장 보내기’[\s\S]*?디자인을 선택하고 ‘미리보기’[\s\S]*?공개한 뒤 ‘링크 복사’ 또는 ‘카카오톡 공유’/);
assert.match(linked, /기본 디자인 주소 복사/);
assert.match(linked, /현재 관리 정보를 확인하고 있습니다/);
assert.match(drafts, /borderWidth: 1/);
assert.doesNotMatch(drafts, /borderTopWidth/);
assert.match(manage, /이 기기에 연결된 청첩장이 없습니다/);
assert.match(manage, /<AccountInvitationsSection key=\{customerSession\?\.uid [^>]*refreshKey=\{accountListRefreshKey\}/);
assert.match(manage, /title="마이페이지"/);
assert.match(capture, /'account-list-0'/);
assert.match(capture, /'account-list-1'/);
assert.match(capture, /'account-list-12'/);
const ownedFixture = read('scripts/fixtures/mobile-owned-list-capture.tsx.fixture');
assert.match(ownedFixture, /visibleCount === 0/);
assert.match(ownedFixture, /mockEvents\.slice\(0, visibleCount\)/);
assert.match(capture, /linked-list/);
assert.match(capture, /design-check-linked/);
assert.match(capture, /'기기 연동 청첩장'/);

console.log('Mobile stage 3 invitation list and status presentation tests passed');
