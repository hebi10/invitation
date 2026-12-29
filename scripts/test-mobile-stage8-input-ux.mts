import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path: string) => readFileSync(path, 'utf8');
const workspace = read('apps/mobile/src/components/manage/InvitationEditorWorkspace.tsx');
const input = read('apps/mobile/src/components/TextField.tsx');
const modal = read('apps/mobile/src/components/AppModalFrame.tsx');
const payment = read('apps/mobile/src/features/create/components/PaymentConfirmModal.tsx');
const fixture = read('scripts/fixtures/mobile-keyboard-capture.tsx.fixture');
const capture = read('scripts/capture-mobile-android.py');
const workflow = read('.github/workflows/mobile-captures.yml');

assert.match(workspace, /useWindowDimensions/);
assert.match(workspace, /const compactLayout = width < 360 \|\| \(width < 390 && fontScale > 1\)/);
assert.match(workspace, /height < 680 && \(stepKey === 'images' \|\| stepKey === 'music'\)/);
assert.match(workspace, /compactPublicationLabel/);
assert.doesNotMatch(workspace, /numberOfLines=\{statusTone/);
assert.match(workspace, /styles\.headerNarrow/);
assert.match(workspace, /styles\.scrollContentNarrow/);
assert.match(workspace, /styles\.footerNarrow/);
assert.match(workspace, /keyboardVisible \? keyboardActions : footer/);
assert.match(workspace, /다음 칸/);
assert.match(workspace, /onLayout=\{revealFocusedField\}/);
assert.match(input, /submitBehavior=\{nextInput \? 'submit' : undefined\}/);
assert.match(workspace, /accessibilityRole="progressbar"/);
assert.match(workspace, /onSelectStep\(index\)/);
assert.match(workspace, /onSaveCurrent/);
assert.match(workspace, /scrollRef.current\?\.scrollTo\(\{ y: 0, animated: true \}\)/);

assert.match(input, /const resolvedHint = \[accessibilityHint \?\? helperText, errorText\]/);
assert.match(input, /accessibilityHint=\{resolvedHint \|\| undefined\}/);
assert.match(input, /accessibilityRole="alert"/);
assert.match(input, /minHeight: APP_CONTROL_MIN_HEIGHT/);
assert.match(input, /ref=\{inputRef\}/);

const rows = read('apps/mobile/src/features/manage/components/DelimitedRowsEditor.tsx');
const form = read('apps/mobile/src/features/manage/hooks/useInvitationForm.ts');
const steps = read('apps/mobile/src/features/manage/components/ManageEditorStepContent.tsx');
assert.match(rows, /'계좌번호' \? 'number-pad'/);
assert.match(rows, /if \(error\) onExpandedChange\(true\)/);
assert.match(rows, /error\?\.row === row && error\.column === column/);
assert.match(rows, /invalidInput\.current\?\.focus\(\)/);
assert.match(form, /setRowError\(\{ field, row, column \}\)/);
assert.match(steps, /<LocationEditorStep\s+rowError=\{rowError\}/);
assert.match(steps, /<GreetingEditorStep\s+rowError=\{rowError\}/);
for (const [step, fields] of [
  ['LocationEditorStep', ['venueGuide', 'wreathGuide']],
  ['GreetingEditorStep', ['groomAccounts', 'brideAccounts']],
] as const) {
  const source = read(`apps/mobile/src/features/manage/components/steps/${step}.tsx`);
  assert.match(source, /useRowsDisclosure\(/);
  for (const field of fields) assert.ok(source.includes(`error={rowError?.field === '${field}'`));
}

assert.match(modal, /useWindowDimensions/);
assert.match(modal, /const compactLayout = width < 360/);
assert.match(modal, /compactLayout \? styles\.cardNarrow : null/);
assert.match(modal, /keyboardShouldPersistTaps="handled"/);
assert.match(modal, /onRequestClose=\{dismiss\}/);
assert.match(payment, /결제 내역을 확인한 뒤 구매해 주세요/);
assert.match(payment, /onRecover/);
assert.match(payment, /hasPendingPurchase/);

assert.match(fixture, /Keyboard\.addListener\('keyboardDidShow'/);
assert.match(fixture, /Keyboard\.addListener\('keyboardDidHide'/);
assert.match(fixture, /<TextField/);
assert.match(fixture, /키보드 열기 대기/);
assert.match(fixture, /키보드 표시 중/);
assert.match(fixture, /compactFooter=/);
assert.match(fixture, /내용 저장/);
assert.match(fixture, /footer=\{<ActionButton.*>다음<\/ActionButton>/);

assert.match(capture, /shutil\.copyfile\(KEYBOARD_FIXTURE, KEYBOARD_ROUTE\)/);
assert.match(capture, /wait_screen\(\s*'editor-keyboard-ready', 'design-check-keyboard'/);
assert.match(capture, /keyboard_input = next\(/);
assert.match(capture, /tap\(keyboard_input\)/);
assert.match(capture, /\['청첩장 편집', '키보드 확인 입력', '다음'\]/);
assert.match(capture, /audit_visible_action\(name, screen_tree, '저장 후 다음'\)/);
assert.match(capture, /audit_visible_action\('editor-keyboard-ready', keyboard_tree, '다음'\)/);
assert.match(capture, /wait_screen\(\s*'editor-keyboard', 'design-check-keyboard'/);
assert.match(capture, /timeout=45, launch=False/);
assert.match(capture, /VERIFIED\['keyboard_capture'\]/);
assert.match(capture, /\['keyboard_verified'\] = True/);
assert.match(capture, /KEYBOARD_ROUTE\.unlink\(missing_ok=True\)/);
assert.match(capture, /capture_responsive_views\(\)/);
assert.match(capture, /capture_editor_steps\(name, screen_tree, width_dp\)/);
assert.match(capture, /'editor_body_percent'/);
assert.match(workspace, /testID="invitation-editor-body"/);
assert.match(workspace, /y \+ fieldHeight <= bottom/);
assert.match(capture, /320, \[/);
assert.ok(workflow.includes('script: python3 scripts/capture-mobile-android.py'));
assert.match(workflow, /expected_main_sha:/);

for (const path of [
  'apps/mobile/src/features/manage/components/steps/BasicEditorStep.tsx',
  'apps/mobile/src/features/manage/components/steps/SettingsEditorStep.tsx',
  'apps/mobile/src/features/manage/components/PeriodExtensionModal.tsx',
]) {
  assert.ok(read(path).length > 0, path);
}
console.log('mobile stage 8 keyboard, compact editor and payment modal UX checks passed');

const settings = read('apps/mobile/src/features/manage/components/steps/SettingsEditorStep.tsx');
assert.match(workspace, /isLastStep \? '내용만 저장' : '내용 저장'/);
assert.doesNotMatch(workspace, /편집 단계 \{activeStepIndex/);
assert.match(settings, /\$\{preset.label\} 인트로 선택/);
assert.match(settings, /저장 예정: \$\{draftLabel\}/);
const pcHome = read('src/app/page.tsx');
assert.ok(pcHome.indexOf('<ExperienceStartButton />') > pcHome.indexOf('</ol>'));
assert.ok(pcHome.indexOf('href="/admin"') > pcHome.indexOf('<footer'));
