import assert from 'node:assert/strict';
import { getRequiredWeddingPageBySlug } from '../src/config/weddingPages.ts';
import { mergeInvitationPageSeed } from '../src/lib/invitationPagePersistence.ts';
import { normalizeFormConfig, prepareConfigForSave } from '../src/app/page-wizard/pageWizardEditorUtils.ts';
import { createInitialWizardConfig, getWizardSteps, prepareWizardConfigForSave } from '../src/app/page-wizard/pageWizardData.ts';
import { buildWizardReviewFacts } from '../src/app/page-wizard/pageWizardWorkspaceState.ts';
import { createWeddingIntroSettings, getWeddingIntroSettings } from '../src/lib/weddingIntroSettings.ts';

const original = structuredClone(getRequiredWeddingPageBySlug('kim-taehyun-choi-yuna'));
delete original.introStyle;
delete original.weddingIntro;
assert.deepEqual(createInitialWizardConfig('wedding').weddingIntro, createWeddingIntroSettings());
assert.equal(createInitialWizardConfig('birthday').weddingIntro, undefined);
assert.equal(normalizeFormConfig(original).introStyle, 'none', 'Existing invitations remain without an intro');
assert.equal(mergeInvitationPageSeed(original, {})?.introStyle, 'none');

for (const introStyle of ['none', 'light', 'cinema', 'envelope'] as const) {
  const selected = normalizeFormConfig({ ...original, introStyle });
  const prepared = prepareConfigForSave(selected, original.slug);
  assert.equal(prepared.weddingIntro, undefined, 'Editing unrelated content must not opt old invitations into v1');
  const stored = mergeInvitationPageSeed(original, prepared as unknown as Record<string, unknown>)!;
  assert.equal(stored.introStyle, introStyle, 'Editor save and server normalization preserve selected intro');
  assert.equal(normalizeFormConfig(stored).introStyle, introStyle, 'Reload preserves selected intro');
  assert.equal(mergeInvitationPageSeed(stored, { description: '변경된 설명' })?.introStyle, introStyle, 'Partial changes preserve the intro');
  assert.ok(buildWizardReviewFacts(stored, true).find(fact => fact.label === '첫 화면 연출'));
}
assert.equal(mergeInvitationPageSeed({ ...original, introStyle: 'cinema' }, { introStyle: 'none' })?.introStyle, 'none', 'Disabling an intro persists');
assert.equal(mergeInvitationPageSeed(original, { introStyle: 'unsupported' })?.introStyle, 'none', 'Unknown styles safely disable the intro');
const weddingSteps = getWizardSteps({ eventType: 'wedding', includeSetupSteps: false });
const birthdaySteps = getWizardSteps({ eventType: 'birthday', includeSetupSteps: false });
assert.equal(weddingSteps.find(step => step.key === 'intro')?.title, '첫 화면 연출');
assert.equal(birthdaySteps.find(step => step.key === 'intro')?.title, '인트로 선택');
assert.equal(weddingSteps.find(step => step.key === 'music')?.title, '배경음악',
  'Intro and music are now independent steps');
assert.equal(birthdaySteps.find(step => step.key === 'music')?.title, '배경음악', 'Other event editors retain their existing music settings');

const legacy = { ...original, introStyle: 'cinema' as const, introPresetId: 'intro-05' as const };
const editor = normalizeFormConfig(legacy);
const settings = getWeddingIntroSettings(editor);
assert.equal(settings.byDesign.hanji, 'type');
settings.byDesign.postcard = 'envelope-tap';
settings.byDesign.garden = 'none';
editor.weddingIntro = settings;
const saved = mergeInvitationPageSeed(legacy, prepareWizardConfigForSave(editor, original.slug) as Record<string, unknown>)!;
assert.deepEqual(normalizeFormConfig(saved).weddingIntro, settings);
assert.equal(saved.introStyle, legacy.introStyle);
assert.equal(saved.introPresetId, legacy.introPresetId);
const disabled = mergeInvitationPageSeed(saved, { weddingIntro: { ...settings, enabled: false } })!;
assert.equal(getWeddingIntroSettings(disabled).enabled, false);
assert.deepEqual(getWeddingIntroSettings(disabled).byDesign, settings.byDesign, 'Disabling should preserve per-design choices');
const restored = getWeddingIntroSettings(disabled);
restored.enabled = true;
restored.byDesign.garden = 'auto';
const reset = mergeInvitationPageSeed(disabled, { weddingIntro: restored })!;
assert.deepEqual(reset.weddingIntro?.byDesign, { ...settings.byDesign, garden: 'auto' }, 'Reset only the displayed design');
assert.deepEqual(getWeddingIntroSettings(disabled).byDesign, settings.byDesign, 'Draft edits must not mutate the saved settings');
console.log('Wedding intro settings persistence and existing invitation compatibility passed');
