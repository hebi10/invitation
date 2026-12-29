import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';

import { EDITOR_STEPS } from '../apps/mobile/src/features/manage/shared.ts';
import { getFontScale, getPalette, resolveAppColorScheme } from '../apps/mobile/src/constants/theme.ts';
import { getInvitationVisibility } from '../apps/mobile/src/features/manage/invitationVisibility.ts';
import {
  isTrustedReleaseEvent,
  resolvePlayTarget,
  shouldDeployRelease,
} from './mobile-release-policy.mjs';

function read(path: string) {
  assert.ok(existsSync(path), `Missing release file: ${path}`);
  return readFileSync(path, 'utf8');
}

for (const name of [
  'test-mobile-ui-tokens',
  'test-mobile-stage2-design',
  'test-mobile-stage3-design',
  'test-mobile-stage4-editor-design',
  'test-mobile-stage5-modal-design',
  'test-mobile-stage6-system-design',
]) {
  assert.match(read('scripts/run-test-suite.mjs'), new RegExp(name));
}

const capture = read('scripts/capture-mobile-android.py');
const hero = read('apps/mobile/src/components/WeddingIntroHero.tsx');
const basic = read('apps/mobile/src/features/manage/components/steps/BasicEditorStep.tsx');
const success = read('apps/mobile/src/features/create/components/CreationCompletedView.tsx');
const create = read('apps/mobile/src/app/(tabs)/create.tsx');

assert.match(hero, /우리의 이야기를 담은 청첩장/, 'HM-01 hero headline must match the design brief');
assert.doesNotMatch(hero, /담은\{.\\n.\}/, 'Hero line wrapping should adapt to the screen width');
assert.match(basic, /familyCount\(form\.groom\)/);
assert.match(basic, /familyCount\(form\.bride\)/);
assert.match(basic, /defaultExpanded=\{invalidContact\}/);
assert.match(capture, /'연락처·가족 정보 \(선택\)'/);
assert.match(create, /<CreationCompletedView/);
assert.match(success, /결제가 완료되었습니다/);
assert.match(success, /onPress=\{onStartEditing\}/);
assert.match(success, /마이페이지에서 편집 시작/);
assert.match(capture, /shutil\.copyfile\(CREATE_SUCCESS_FIXTURE, CREATE_SUCCESS_ROUTE\)/);
assert.match(capture, /CREATE_SUCCESS_ROUTE\.unlink\(missing_ok=True\)/);
assert.match(capture, /shutil\.copyfile\(HOME_QA_FIXTURE, HOME_QA_ROUTE\)/);
assert.match(capture, /HOME_QA_ROUTE\.unlink\(missing_ok=True\)/);
assert.match(capture, /'home', 'design-check-home'/);
assert.match(read('scripts/fixtures/mobile-home-capture.tsx.fixture'), /\(tabs\)\/index/);
const captures = [
  'my-invitations',
  'login',
  'create',
  'create-success-fixture',
  'guide',
  'settings',
  'account-list-12',
  'linked-list',
  'editor-fixture',
  'editor-save-error',
  'editor-family-ready',
  'editor-family-filled',
  'editor-schedule',
  'editor-location',
  'editor-greeting',
  'editor-images',
  'editor-music',
  'editor-wedding-videos',
  'editor-wedding-selected',
  'editor-wedding-preview',
  'editor-intro',
  'editor-intro-closed',
  'modal-payment',
  'modal-payment-pending',
  'modal-payment-error',
  'modal-renew',
  'modal-renew-pending',
  'modal-renew-other',
  'modal-renew-loading',
  'modal-renew-no-account',
  'modal-preview',
  'modal-share',
  'modal-onboarding',
  'modal-onboarding-last',
  'modal-onboarding-error-ready',
  'modal-onboarding-error',
  'modal-guestbook',
  'modal-guestbook-filled',
  'modal-guestbook-long',
  'modal-risk',
  'modal-risk-error',
  'modal-keyboard-ready',
  'modal-keyboard',
  'modal-preparing',
  'settings-dark',
  'settings-large',
  'system-error',
  'system-not-found',
  'system-toast-error',
  'system-toast-success',
  'system-toast-notice',
  'system-toast-neutral',
  'system-loading',
];
for (const name of captures) {
  assert.ok(capture.includes(`'${name}'`), `Missing Android capture: ${name}`);
}
for (const width of [320, 360, 390, 430, 600, 840]) {
  assert.ok(capture.includes(`(${width}, [`), `Responsive test missing ${width}dp`);
}
assert.match(capture, /def capture_responsive_views\(\):/);
assert.match(capture, /adb\('shell', 'wm', 'density', 'reset', check=False\)/);
assert.match(capture, /capture_responsive_views\(\)/);
assert.match(capture, /VERIFY|VERIFIED\['status'\] = 'passed'/);
assert.match(capture, /def capture_keyboard\(tree\):/);
assert.match(capture, /def audit_visible_action\(/);
assert.match(capture, /action_visibility_audits/);
assert.match(capture, /audit_visible_action\('modal-keyboard'/);
assert.match(capture, /audit_visible_action\('editor-keyboard'/);
assert.match(capture, /f'layout-\{width_dp\}-\{label\}'/);
const fixture = read('scripts/fixtures/mobile-editor-capture.tsx.fixture');
const disclosure = read('apps/mobile/src/components/Disclosure.tsx');
const person = read('apps/mobile/src/features/manage/components/steps/PersonEditorCard.tsx');
assert.match(fixture, /requestedStep === 'family-filled'/);
assert.match(disclosure, /expandWhenPopulated/);
assert.match(person, /hasExistingParentInformation/);
assert.match(person, /if \(invalidParent\) setParentsOpen\(true\)/);
assert.match(person, /expanded=\{parentsOpen\}/);

const releaseWorkflow = read('.github/workflows/mobile-release.yml');
const captureWorkflow = read('.github/workflows/mobile-captures.yml');
const config = read('apps/mobile/app.config.ts');
const tabs = read('apps/mobile/src/app/(tabs)/_layout.tsx');

assert.match(releaseWorkflow, /branches: \[main, build\/mobile-aab\]/);
assert.match(releaseWorkflow, /needs\.bundle\.outputs\.deploy == 'true'/);
assert.match(releaseWorkflow, /scripts\/verify-mobile-release\.py/);
assert.match(captureWorkflow, /workflow_dispatch:/);
assert.match(captureWorkflow, /expected_main_sha:/);
assert.doesNotMatch(captureWorkflow, /  pull_request:/);
assert.match(captureWorkflow, /scripts\/capture-mobile-android\.py/);
assert.match(config, /package: 'kr\.msgnote\.mobileinvitation'/);
const androidConfig = config.slice(config.indexOf('  android: {'), config.indexOf('  ios: {'));
assert.match(androidConfig, /\bicon: '\.\/assets\/android-launcher-a2\.png'/);
assert.match(androidConfig, /adaptiveIcon:\s*\{\s*foregroundImage: '\.\/assets\/android-launcher-a2-foreground\.png'/);
assert.match(androidConfig, /backgroundColor: '#eadfcf'/);
for (const generator of ['scripts/build-store-rebrand.py', 'scripts/build-wedding-editorial-icon.mjs']) {
  assert.doesNotMatch(read(generator), /android-launcher-a2/, 'Legacy artwork must not overwrite Android icons');
}
assert.match(config, /predictiveBackGestureEnabled: false/);
assert.match(config, /'android\.permission\.CAMERA'/);
assert.match(config, /'android\.permission\.RECORD_AUDIO'/);
assert.doesNotMatch(tabs, /borderTopWidth|borderBottomWidth|elevation:\\s*[1-9]/);
assert.match(tabs, /boxShadow: 'none'/);

assert.equal(isTrustedReleaseEvent({ eventName: 'pull_request', ref: 'refs/heads/main' }), false);
assert.equal(isTrustedReleaseEvent({ eventName: 'push', ref: 'refs/heads/main' }), true);
assert.equal(shouldDeployRelease({
  eventName: 'push', ref: 'refs/heads/main', autoDeployEnabled: 'true', manualDeploy: false,
}), false);
assert.equal(shouldDeployRelease({
  eventName: 'push', ref: 'refs/heads/feature', autoDeployEnabled: 'true', manualDeploy: false,
}), false);
assert.deepEqual(resolvePlayTarget({
  eventName: 'push', ref: 'refs/heads/main', target: 'closed',
}), { target: 'internal', track: 'internal' });

assert.deepEqual(EDITOR_STEPS.map((step) => step.key), [
  'basic', 'schedule', 'location', 'greeting', 'images', 'music', 'settings',
]);
assert.equal(getFontScale('large'), 1.12);
assert.equal(resolveAppColorScheme('dark', 'system'), 'dark');
assert.equal(getPalette('light').accent, '#292b27');
assert.equal(getPalette('dark').background, '#151815');

const activePeriod = {
  enabled: true,
  startDate: '2026-01-01T00:00:00+09:00',
  endDate: '2027-12-31T23:59:59+09:00',
};
assert.equal(getInvitationVisibility(true, activePeriod, Date.parse('2026-11-05')).label, '공개 중');
assert.equal(getInvitationVisibility(false, activePeriod, Date.parse('2026-11-05')).label, '비공개');

const manage = read('apps/mobile/src/features/screens/manage.tsx');
assert.match(manage, /onClose=\{\(\) => void handleCloseEditorModal\(\)\}/);
assert.match(manage, /onSetIntroPresetId=\{invitationForm\.setIntroPresetId\}/,
  'Mobile editor must save the selected GIF without changing legacy introStyle');
assert.match(manage, /<InvitationDesignModal/);
assert.match(manage, /handleShare\(previewLinkTargetCard, \{ kind, theme: selectedTheme \}\)/);
assert.doesNotMatch(manage, /onPurchase=\{\(\) => void handlePurchaseExtension\(\)\}/);
assert.match(manage, /onRecoverPendingPurchase=\{openExtensionModal\}/);
assert.match(manage, /onRecover=\{\(\) => void handleRecoverExtension\(\)\}/);

console.log('mobile stage 7 integration, responsive and release safety checks passed');
