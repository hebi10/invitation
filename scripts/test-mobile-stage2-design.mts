import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { findGuideSamplePageUrl, homeSampleThemeKeys } from '../apps/mobile/src/constants/content.ts';

const source = (filename: string) => readFileSync(path.join(process.cwd(), filename), 'utf8');

const home = source('apps/mobile/src/app/(tabs)/index.tsx');
const hero = source('apps/mobile/src/components/WeddingIntroHero.tsx');
const login = source('apps/mobile/src/app/login.tsx');
const account = source('apps/mobile/src/components/AccountInvitationsSection.tsx');
const recent = source('apps/mobile/src/features/login/components/RecentLinkedInvitationsSection.tsx');
const drafts = source('apps/mobile/src/components/DraftInvitationsSection.tsx');
const gallery = source('apps/mobile/src/components/ThemePreviewGallery.tsx');
const summary = source('apps/mobile/src/components/InvitationSummaryCard.tsx');
const create = source('apps/mobile/src/app/(tabs)/create.tsx');
const mypage = source('apps/mobile/src/app/(tabs)/guide.tsx');
const tabs = source('apps/mobile/src/app/(tabs)/_layout.tsx');
const mobileContent = source('apps/mobile/src/constants/content.ts');
const settings = source('apps/mobile/src/features/screens/settings.tsx');
const completed = source('apps/mobile/src/features/create/components/CreationCompletedView.tsx');

assert.match(home,
  /새 청첩장 만들기[\s\S]*?<ThemePreviewGallery\s+variant="compact"\s*\/>[\s\S]*?기존 청첩장 연결[\s\S]*?마이페이지에서 내 청첩장 관리[\s\S]*?<DraftInvitationsSection\s*\/>/,
  '홈은 새 청첩장 만들기, 디자인 미리보기, 기존 청첩장 연결, 내 청첩장 관리, 기존 초안 순서여야 합니다.');
assert.doesNotMatch(home, /<WeddingIntroHero\b/);
assert.match(mobileContent,
  /export const homeSampleThemeKeys\s*=\s*\[\s*'simple',\s*'classic-r',\s*'romantic',\s*'gyeol',\s*'emotional',?\s*\]\s*as const/,
  '홈에서 다섯 디자인을 승인된 순서로 제공해야 합니다.');
assert.match(create, /웨딩 디자인 미리보기/);
for (const screen of [create, settings, completed]) {
  assert.match(screen, /웨딩 디자인 \{designThemes\.length\}종/,
    '상품 디자인 수는 실제 선택 가능한 디자인에서 가져와야 합니다.');
}
assert.match(create, /showDesignPreview\s*\?\s*\([\s\S]*?<WeddingIntroHero\s*\/>[\s\S]*?<ThemePreviewGallery\s*\/>/,
  '만들기 화면의 상세 디자인 샘플은 사용자가 미리보기를 열었을 때 보여야 합니다.');
assert.doesNotMatch(summary, /themePreviewImages/);
assert.match(summary, /사진 없음/);

assert.match(hero, /import \{ themePreviewImages \} from '\.\.\/constants\/themePreviewImages'/);
assert.match(hero, /source=\{themePreviewImages\.simple\}/);
assert.match(hero, /source=\{themePreviewImages\.romantic\}/);
assert.match(hero, /source=\{themePreviewImages\.simple\}[\s\S]*?contentPosition="center"/);
assert.match(hero, /source=\{themePreviewImages\.romantic\}[\s\S]*?contentPosition="bottom"/);
assert.match(hero, /신민제·김현지 공개 샘플/);
assert.doesNotMatch(hero, /wedding-(portrait|bouquet)\.webp/);
const previewImages = source('apps/mobile/src/constants/themePreviewImages.ts');
assert.match(previewImages, /theme-previews\/simple\.jpg/);
assert.match(previewImages, /theme-previews\/romantic\.jpg/);
const androidCapture = source('scripts/capture-mobile-android.py');
assert.match(androidCapture, /'my-invitations', '', \['홈', '새 청첩장 만들기'\]/);
assert.doesNotMatch(androidCapture, /MODERN WEDDING EDITORIAL/);
assert.match(home, /\{INVITATION_PREMIUM_PRICE_LABEL\}/);
assert.match(home, /생성일부터\s*\{INVITATION_INITIAL_DISPLAY_PERIOD_MONTHS\}개월/);
assert.match(home, /title="Invitation"/);
assert.ok(hero.indexOf('<View style={styles.previews}>') < hero.indexOf('<View style={styles.copy}>'));
assert.match(hero, /borderRadius:\s*0/);
assert.match(gallery, /themePreviewImages\[theme\.key\]/);
assert.match(gallery, /findGuideSamplePageUrl/);
assert.match(gallery, /homeSampleThemeKeys[\s\S]*?<Pressable\b/);
const sampleCard = gallery.match(/<Pressable\b[\s\S]*?<\/Pressable>/)?.[0] ?? '';
assert.match(sampleCard, /accessibilityRole="button"/);
assert.match(sampleCard, /accessibilityLabel=\{[^\n]*theme\.label/);
assert.match(sampleCard, /onPress=\{[^\n]*openPreview\(/,
  '홈 디자인 카드 자체를 누르면 해당 공개 샘플이 열려야 합니다.');
assert.match(gallery, /WebBrowser\.openBrowserAsync\(url,/);
assert.match(gallery, /샘플 보기를 누르면 신민제·김현지의 공개 샘플 청첩장이 열립니다/);
const sampleCapture = source('scripts/capture-clean-wedding-previews.mjs');
assert.match(sampleCapture, /sampleSlug = 'shin-minje-kim-hyunji'/);
assert.match(sampleCapture, /text\.includes\('신민제'\) && text\.includes\('김현지'\)/);
assert.doesNotMatch(sampleCapture, /an-doyoung-yoon-jisoo/);

assert.match(login, /RecentLinkedInvitationsSection/);
assert.match(login, /최근 연동한 청첩장을 확인하고 있습니다/);
assert.match(login, /handleContinueLinkedInvitation/);
assert.match(recent, /canActivateLinkedInvitationCard/);
assert.match(recent, /onCopyLink\(card\)/);
assert.match(account, /loginCustomer\(email\.trim\(\), password\)/);
assert.match(account, /accessibilityRole="alert"/);

assert.match(create, /고객 계정 로그인 → Google Play 결제 → 청첩장 정보 입력/);
assert.match(create, /runPendingBillingPurchase\(request/);
assert.match(create, /recoverCreationBillingPurchase/);
assert.match(create, /buildPrivateInvitationDraft/);
assert.match(create, /purchaseBillingProduct\(productId/);
assert.match(create, /router\.replace\('\/guide'\)/);
assert.match(create, /title="청첩장 만들기"/);
assert.match(create, /creationCompleted/);
assert.match(create, /CreationCompletedView/);
assert.match(create, /로그인 후 결제 진행/);
assert.match(create, /이전 결제 이어서 처리/);
assert.match(create, /INVITATION_PREMIUM_PRICE_KRW/);
assert.match(create, /getCreationBillingRecoveryState/);
assert.match(create, /listMobileCustomerInvitations\(apiBaseUrl, idToken\)/);
assert.match(drafts, /기존 초안의 입력값은 자동 이전되지 않습니다/);
assert.match(drafts, /새 방식으로 제작/);
assert.doesNotMatch(create, /ticketPurchase|티켓 구매/);
assert.match(mypage, /<AccountInvitationsSection/);
assert.match(mypage, /<ManageScreenContent/);
assert.match(account, /OwnedInvitationThemeShares/);
assert.match(account, /Share\.share/);
assert.match(tabs, /title: '마이페이지'/);
for (const theme of homeSampleThemeKeys) {
  const url = new URL(findGuideSamplePageUrl(theme, 'premium')!);
  assert.equal(url.pathname, `/shin-minje-kim-hyunji/${theme}/`);
  assert.equal(url.hash, '#theme-preview', '앱에서 예시를 열면 인트로를 건너뛰고 표지를 바로 볼 수 있어야 합니다.');
}
console.log('mobile stage 2 design contract tests passed');

const themeActions = source('apps/mobile/src/features/manage/components/InvitationThemeActionList.tsx');
assert.match(previewImages, /vow: vowPreview/);
assert.match(previewImages, /theme-previews\/vow\.jpg/);
assert.doesNotMatch(themeActions, /\?\? themePreviewImages\.romantic/);
assert.match(gallery, /전체 .*종 보기/);
assert.match(gallery, /사진 없이도/);
assert.match(gallery, /designThemes/);
for (const key of [...homeSampleThemeKeys, 'vow'] as const) {
  const url = new URL(findGuideSamplePageUrl(key, 'premium')!);
  assert.equal(url.pathname, `/shin-minje-kim-hyunji/${key}/`);
  assert.equal(url.hash, '#theme-preview');
}
assert.equal(readFileSync('apps/mobile/assets/theme-previews/vow.jpg').readUInt16BE(0), 0xffd8);
console.log('여섯 번째 웨딩 디자인의 표지 및 여섯 디자인의 샘플 경로 확인 통과');
