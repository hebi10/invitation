import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import {
  WEDDING_INVITATION_THEME_KEYS, LEGACY_WEDDING_THEME_KEYS, getInvitationThemeDefinition,
  getInvitationThemeSalesPolicy, getInvitationThemePreviewSampleUrl, isInvitationThemeKey,
} from '../src/lib/invitationThemes.ts';

const labels = ['기본형', '전통 한지', '스위스 포멀', '다크 매거진', '가든 보태니컬', '빈티지 엽서'];
assert.deepEqual(WEDDING_INVITATION_THEME_KEYS, ['simple', 'hanji', 'swiss', 'magazine', 'garden', 'postcard']);
for (const [index, theme] of WEDDING_INVITATION_THEME_KEYS.entries()) {
  assert.equal(isInvitationThemeKey(theme), true);
  const definition = getInvitationThemeDefinition(theme);
  assert.equal(definition.adminLabel, labels[index]);
  assert.equal(definition.variantLabel, labels[index]);
  assert.equal(definition.pathSuffix, '/' + theme);
  const policy = getInvitationThemeSalesPolicy(theme);
  assert.equal(policy.isSelectableAtCreation, theme === 'simple');
  assert.equal(policy.isDefault, theme === 'simple');
  assert.equal(policy.allowsAdditionalPurchase, false);
  for (const tier of ['standard', 'deluxe', 'premium'] as const) {
    const url = new URL(getInvitationThemePreviewSampleUrl(theme, tier), 'https://example.com');
    assert.equal(url.pathname, '/sample-invitation/');
    assert.equal(url.searchParams.get('theme'), theme);
  }
}
for (const theme of LEGACY_WEDDING_THEME_KEYS) {
  assert.equal(isInvitationThemeKey(theme), false, 'Old keys must not be selectable');
  assert.equal(existsSync('apps/mobile/assets/theme-previews/' + theme + '.jpg'), false);
}
console.log('Six active wedding designs, sample URLs and single purchase checked');
