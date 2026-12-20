import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path: string) => readFileSync(path, 'utf8');
const home = read('apps/mobile/src/app/(tabs)/index.tsx');
const hero = read('apps/mobile/src/components/WeddingIntroHero.tsx');
const mypage = read('apps/mobile/src/app/(tabs)/guide.tsx');
const owned = read('apps/mobile/src/components/AccountInvitationsSection.tsx');
const summary = read('apps/mobile/src/components/InvitationSummaryCard.tsx');
const gallery = read('apps/mobile/src/components/ThemePreviewGallery.tsx');
const preview = read('apps/mobile/src/features/manage/components/InvitationThemeActionList.tsx');
const editor = read('apps/mobile/src/components/manage/InvitationEditorWorkspace.tsx');
const manage = read('apps/mobile/src/features/screens/manage.tsx');
const fixture = read('scripts/fixtures/mobile-editor-capture.tsx.fixture');
const payment = read('apps/mobile/src/features/create/components/PaymentConfirmModal.tsx');
const tabs = read('apps/mobile/src/app/(tabs)/_layout.tsx');
const status = read('apps/mobile/src/components/AppStatusScreen.tsx');
const settings = read('apps/mobile/src/features/screens/settings.tsx');

assert.match(home, /title="맞춤모청"[\s\S]*?compactHeader[\s\S]*?새 청첩장 만들기[\s\S]*?<ThemePreviewGallery\s+variant="compact"\s*\/>/,
  'HM-01: 홈은 간결한 제목과 제작 버튼 뒤에 작은 디자인 미리보기를 배치해야 합니다.');
assert.match(hero, /previews: \{ flexDirection: 'row', aspectRatio: 1\.83 \}/);
assert.match(hero, /preview: \{ flex: 1, minWidth: 0 \}/);
assert.match(hero, /source=\{themePreviewImages\.simple\}/);
assert.doesNotMatch(hero, /themePreviewImages\.romantic/);
assert.match(mypage, /<AccountInvitationsSection compactUnauthenticated \/>/);
assert.match(owned, /compactUnauthenticated && !showLoginForm/);
assert.match(owned, /onPress=\{\(\) => setShowLoginForm\(true\)\}/);
assert.match(owned, /compact\s*>/);
assert.match(summary, /cardCompact: \{ padding: 10, gap: 8 \}/);
assert.match(summary, /coverCompact: \{ width: 64, height: 84 \}/);
assert.doesNotMatch(gallery, /<ScrollView\b|snapToInterval=/,
  '기본형 미리보기 한 장은 스크롤 없이 열려야 합니다.');
assert.match(preview, /getInvitationThemePreviewDescription\(theme\)/);
assert.match(preview, /thumbnail: \{ width: 62 \}/, '표지 높이는 각 디자인의 사진 비율을 따릅니다.');
assert.match(preview, /shortSheet \? name :/, '작은 화면에서는 날짜를 제목에서 분리합니다.');
assert.match(preview, /shortSheet && dateLabel/, '분리한 날짜도 화면에서 계속 표시합니다.');
assert.match(preview, /thumbnailCompact: \{ width: 52 \}/);
assert.match(editor, /compactNavigationFooter \?\? footer/);
assert.match(editor, /keyboardVisible \? compactFooter : compactLayout/);
assert.match(manage, /compactNavigationFooter=\{stepNavigation\}/);
assert.match(fixture, /compactNavigationFooter=\{<View/);
assert.match(manage, /invitationForm\.isLastEditorStep\s*\?\s*getEditorFinalActionLabel\([^)]+\)\s*:\s*'저장 후 다음'/);
assert.equal(manage.match(/\{stepNavigation\}/g)?.length, 2,
  '일반 화면과 좁은 화면에서 같은 단계 이동 문구를 사용해야 합니다.');
assert.equal(fixture.match(/: '저장 후 다음'\}/g)?.length, 2);
assert.match(payment, /label="구성"/);
assert.match(payment, /formatPrice\(totalPrice\)/);
assert.match(payment, /onRecover/);
assert.match(tabs, /name=\{focused \? 'home' : 'home-outline'\}/);
assert.match(status, /paddingTop: topPadding/);
assert.match(status, /justifyContent: 'flex-start'/);
assert.match(settings, /accessibilityRole="header" style=\{styles.settingLabel\}/);
assert.doesNotMatch(home + hero + summary + gallery + preview + status, /boxShadow|elevation:\s*[1-9]/);
console.log('Stage 13: home, account, editor, preview, payment, navigation, errors and settings passed');
