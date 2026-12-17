import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { getFontScale, getPalette, resolveAppColorScheme } from '../apps/mobile/src/constants/theme';
import {
  APP_BUTTON_RADIUS,
  APP_CONTROL_MIN_HEIGHT,
  APP_SPACING,
  APP_TYPOGRAPHY,
  getScaledTypography,
} from '../apps/mobile/src/constants/uiTokens';

function channelToLinear(channel: number) {
  const value = channel / 255;
  return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
}

function relativeLuminance(color: string) {
  assert.match(color, /^#[0-9a-f]{6}$/i);
  const channels = [1, 3, 5].map((index) => channelToLinear(Number.parseInt(color.slice(index, index + 2), 16)));
  return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
}

function contrastRatio(left: string, right: string) {
  const a = relativeLuminance(left);
  const b = relativeLuminance(right);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

for (const scheme of ['light', 'dark'] as const) {
  const palette = getPalette(scheme);
  assert.ok(contrastRatio(palette.focus, palette.surface) >= 4.5,
    `${scheme} keyboard focus must be visible against card surfaces`);
  for (const [label, text, background] of [
    ['page title', palette.text, palette.background],
    ['card title', palette.text, palette.surface],
    ['secondary text', palette.textMuted, palette.surface],
    ['primary button', palette.surface, palette.buttonPrimary],
    ['secondary button', palette.text, palette.buttonSecondary],
    ['unselected option', palette.textMuted, palette.buttonSecondary],
    ['selected option', palette.text, palette.buttonSelected],
    ['destructive button', palette.surface, palette.danger],
    ['accent label', palette.accent, palette.surface],
    ['accent badge', palette.accent, palette.accentSoft],
    ['success state', palette.success, palette.successSoft],
    ['warning state', palette.notice, palette.noticeSoft],
    ['error state', palette.danger, palette.dangerSoft],
  ]) {
    assert.ok(
      contrastRatio(text, background) >= 4.5,
      `${scheme} ${label}: text contrast should be at least 4.5:1`
    );
  }
}

assert.equal(resolveAppColorScheme('dark', 'system'), 'dark');
assert.equal(resolveAppColorScheme('light', 'dark'), 'dark');
assert.equal(getFontScale('normal'), 1);
assert.equal(getFontScale('large'), 1.12);

assert.ok(APP_CONTROL_MIN_HEIGHT >= 48, 'common controls need a 48dp touch target');
assert.equal(APP_BUTTON_RADIUS, 10);
assert.equal(getPalette('light').buttonSelected, '#ffffff');
for (const scheme of ['light', 'dark'] as const) {
  const palette = getPalette(scheme);
  assert.notEqual(palette.buttonSelected, palette.buttonSecondary);
}
assert.deepEqual(Object.values(APP_SPACING), [8, 12, 16, 24, 32]);
assert.equal(getPalette('light').background, '#f8f8f7');
assert.equal(getPalette('light').surface, '#ffffff');
assert.equal(getPalette('light').accent, '#292b27');
assert.equal(getPalette('light').cardBorder, '#d8dad4');
assert.equal(getPalette('light').focus, '#596257');
assert.deepEqual(
  (['screenTitle', 'cardTitle', 'body', 'caption'] as const)
    .map((role) => getScaledTypography(role, 1).fontSize),
  [25, 17, 14, 12],
  'DS-01 typography should use the approved sizes'
);

const chipSource = readFileSync('apps/mobile/src/components/ChoiceChip.tsx', 'utf8');
assert.match(chipSource, /accessibilityState=\{\{ selected \}\}/);
assert.match(chipSource, /name="checkmark"/, 'selected chips need a non-color visual indicator');

const inputSource = readFileSync('apps/mobile/src/components/TextField.tsx', 'utf8');
assert.match(inputSource, /selectionColor=\{palette\.focus\}/);
assert.match(inputSource, /errorText \? palette\.danger/);
assert.match(inputSource, /accessibilityRole="alert"/);


for (const role of Object.keys(APP_TYPOGRAPHY) as Array<keyof typeof APP_TYPOGRAPHY>) {
  const normal = getScaledTypography(role, 1);
  const large = getScaledTypography(role, 1.12);
  assert.ok(typeof normal.fontSize === 'number' && normal.fontSize >= 12, role);
  assert.ok(typeof normal.lineHeight === 'number' && normal.lineHeight >= normal.fontSize, role);
  assert.equal(large.fontSize, normal.fontSize * 1.12, `${role} should follow large-text preference`);
  assert.equal(large.lineHeight, normal.lineHeight * 1.12, `${role} line-height should scale`);
}
console.log('mobile design tokens contract tests passed');
