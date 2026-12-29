import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';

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
assert.match(editor, /keyboardVisible \? keyboardActions : footer/);
assert.doesNotMatch(editor, /styles\.sectionHeading|compactNavigationFooter/);
assert.match(manage, /footer=\{<EditorStepNavigation/);
assert.match(fixture, /footer=\{<EditorStepNavigation/);
assert.match(manage, /onReturn=\{returnToReview\}/);
assert.match(manage, /reviewing=\{Boolean\(reviewTarget\)\}/);
assert.match(editor, /reviewing \? footer : compactFooter/);
assert.match(manage, /close \? '청첩장 내용을 저장했습니다\.' : ''/);
assert.doesNotMatch(manage.slice(manage.indexOf('const returnToReview'), manage.indexOf('const openDraft')), /handleSaveEditor|persistForm/);
assert.match(manage, /onNext=\{\(\) => void handleSaveEditor\(\{ close: false, advance: true, applyPublicationChange: false \}\)\}/);

// Exercise the very same footer that both screen sizes and the Android capture use.
const source = read('apps/mobile/src/features/manage/components/EditorStepNavigation.tsx');
const moduleExports = {} as typeof import('../apps/mobile/src/features/manage/components/EditorStepNavigation');
const jsx = (type: unknown, props: unknown) => ({ type, props });
runInNewContext(ts.transpileModule(source, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
}).outputText, { exports: moduleExports, require(id: string) {
  if (id === 'react/jsx-runtime') return { jsx, jsxs: jsx };
  if (id === 'react-native') return { View: 'row', StyleSheet: { create: (styles: unknown) => styles } };
  if (id.endsWith('/ActionButton')) return { ActionButton: 'button' };
  if (id.endsWith('/uiTokens')) return { APP_SPACING: { xs: 8 } };
  throw new Error(id);
} });
type Control = { props: {
  children: string; onPress(): void; disabled?: boolean;
  fullWidth?: boolean; style?: { flex?: number; flexBasis?: number }; labelStyle?: { width?: string };
} };
for (const [first, last, reviewing, expected, action] of [
  [true, false, false, '저장 후 다음', 'save'],
  [false, false, false, '저장 후 다음', 'save'],
  [false, false, true, '검토로 돌아가기', 'review'],
  [true, false, true, '검토로 돌아가기', 'review'],
  [false, true, false, '저장 후 공개', 'finish'],
] as const) {
  const calls: string[] = [];
  const element = moduleExports.EditorStepNavigation({
    first, last, reviewing, finalLabel: '저장 후 공개', busy: false, disabled: false,
    onBack: () => calls.push('back'), onNext: () => calls.push('save'),
    onReturn: () => calls.push('review'), onFinish: () => calls.push('finish'),
  }) as unknown as { props: { style?: { flexDirection?: string; flexWrap?: string }; children: Control[] } };
  const buttons = Array.from(element.props.children).filter(Boolean);
  assert.deepEqual(buttons.map(button => button.props.children), first || reviewing ? [expected] : ['이전', expected]);
  const primary = buttons.at(-1)!.props;
  if (first || reviewing) {
    assert.equal(primary.fullWidth, true, '단독 버튼은 하단 전체 너비를 사용합니다.');
    assert.equal(primary.style?.flexBasis, undefined, '단독 버튼에 두 버튼용 고정 기준 너비를 적용하지 않습니다.');
  } else {
    assert.ok(!primary.fullWidth, '이전과 다음 버튼은 같은 줄을 공유합니다.');
    assert.equal(element.props.style?.flexDirection, 'row');
    assert.notEqual(element.props.style?.flexWrap, 'wrap', '이전과 주 동작 버튼이 두 줄로 밀리지 않아야 합니다.');
    assert.equal(buttons[0].props.style?.flex, 1);
    assert.equal(primary.style?.flex, 1);
  }
  assert.equal(primary.labelStyle?.width, '100%', '한국어 문구는 버튼 안쪽 전체 폭에서 줄바꿈합니다.');
  primary.onPress();
  assert.deepEqual(calls, [action]);
  if (buttons.length > 1) {
    buttons[0].props.onPress();
    assert.deepEqual(calls, [action, 'back']);
  }
}
assert.match(payment, /label="구성"/);
assert.match(payment, /formatPrice\(totalPrice\)/);
assert.match(payment, /onRecover/);
assert.match(tabs, /name=\{focused \? 'home' : 'home-outline'\}/);
assert.match(status, /paddingTop: topPadding/);
assert.match(status, /justifyContent: 'flex-start'/);
assert.match(settings, /accessibilityRole="header" style=\{styles.settingLabel\}/);
assert.doesNotMatch(home + hero + summary + gallery + preview + status, /boxShadow|elevation:\s*[1-9]/);
console.log('Stage 13: home, account, editor, preview, payment, navigation, errors and settings passed');
