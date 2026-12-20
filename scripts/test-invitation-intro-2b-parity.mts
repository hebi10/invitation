import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { getRequiredWeddingPageBySlug } from '../src/config/weddingPages.ts';
import { normalizeFormConfig, prepareConfigForSave } from '../src/app/page-wizard/pageWizardEditorUtils.ts';
import { mergeInvitationPageSeed } from '../src/lib/invitationPagePersistence.ts';
import {
  createWeddingIntroSettings, getWeddingIntroSettings, WEDDING_INTRO_DESIGNS, WEDDING_INTRO_CHOICES,
} from '../src/lib/weddingIntroSettings.ts';
import { buildManageFormFromDashboard } from '../apps/mobile/src/features/manage/shared.ts';
import { editorFormForStorage } from '../apps/mobile/src/features/manage/editorReadiness.ts';
import { buildConfigFromForm } from '../apps/mobile/src/features/manage/buildConfigFromForm.ts';
import { buildWeddingIntroSamplePreviewUrl } from '../apps/mobile/src/lib/weddingIntroPreview.ts';
import type { MobileInvitationDashboard } from '../apps/mobile/src/types/mobileInvitation.ts';

const baseSeed = structuredClone(getRequiredWeddingPageBySlug('kim-taehyun-choi-yuna'));
delete baseSeed.weddingIntro;
function dashboardFor(config: typeof baseSeed): MobileInvitationDashboard {
  return {
    page: {
      slug: config.slug, config, features: { showMusic: true, maxGalleryImages: 18 },
      published: false, defaultTheme: 'simple', version: 7,
    },
  } as unknown as MobileInvitationDashboard;
}

for (const introStyle of ['none', 'light', 'cinema', 'envelope'] as const) {
  const legacy = normalizeFormConfig({ ...baseSeed, introStyle });
  const dashboard = dashboardFor(legacy);
  const form = buildManageFormFromDashboard(dashboard);
  assert.deepEqual(form.weddingIntro, getWeddingIntroSettings(legacy));
  const outgoing = buildConfigFromForm({ dashboard, form: { ...form, introStyle: 'light', introPresetId: 'intro-04' } });
  assert.equal(outgoing.introStyle, introStyle, 'Android cannot switch to old wedding animations');
  assert.equal(outgoing.introPresetId, legacy.introPresetId, 'Android cannot select a GIF on weddings');
  assert.equal(outgoing.weddingIntro, undefined, 'Re-saving other fields does not migrate legacy data');
}

for (const theme of WEDDING_INTRO_DESIGNS) {
  const pc = createWeddingIntroSettings();
  pc.byDesign[theme] = 'type';
  const pcDraft = normalizeFormConfig({ ...baseSeed, weddingIntro: pc });
  const outgoingPC = prepareConfigForSave(pcDraft, baseSeed.slug);
  const pcSaved = mergeInvitationPageSeed(baseSeed, outgoingPC as Record<string, unknown>);
  assert.ok(pcSaved);
  const dashboard = dashboardFor(pcSaved);
  const form = buildManageFormFromDashboard(dashboard);
  assert.deepEqual(form.weddingIntro, pc, 'Android reads the exact PC settings');

  for (const choice of WEDDING_INTRO_CHOICES) {
    const edited = { ...pc, byDesign: { ...pc.byDesign, [theme]: choice } };
    const draft = { ...form, weddingIntro: edited, groom: { ...form.groom, name: '' } };
    const privateForm = editorFormForStorage(draft, false);
    assert.equal(privateForm.groom.name, '신랑 입력 전');
    assert.equal(draft.groom.name, '', 'Saving a private draft keeps the visible name input blank');
    assert.deepEqual(privateForm.weddingIntro, edited, 'Private draft placeholders preserve each intro choice');
    assert.equal(editorFormForStorage(draft, true).groom.name, '', 'Public saves cannot add a placeholder');
    const outgoing = buildConfigFromForm({ dashboard, form: editorFormForStorage({ ...form, weddingIntro: edited }, true) });
    assert.deepEqual(outgoing.weddingIntro, edited);
    const shared = mergeInvitationPageSeed(pcSaved, outgoing as Record<string, unknown>);
    assert.ok(shared);
    assert.deepEqual(normalizeFormConfig(shared).weddingIntro, edited, 'PC reload preserves Android changes');
    assert.deepEqual(buildManageFormFromDashboard(dashboardFor(shared)).weddingIntro, edited);

    const url = buildWeddingIntroSamplePreviewUrl('https://invite.msgnote.kr/editor?secret=value#private', theme, choice);
    const parsed = new URL(url);
    assert.equal(parsed.origin, 'https://invite.msgnote.kr');
    assert.equal(parsed.pathname, '/mobile-intro-preview/');
    assert.deepEqual([...parsed.searchParams], [['theme', theme], ['choice', choice]]);
    assert.equal(parsed.hash, '');
    assert.doesNotMatch(url, /secret|private|ownerUid|accessToken|groomName|brideName/);
  }
  const paused = { ...pc, enabled: false };
  const disabled = buildConfigFromForm({ dashboard, form: { ...form, weddingIntro: paused } });
  assert.deepEqual(disabled.weddingIntro, paused, 'Disabling keeps each design choice');
}
assert.throws(() => buildWeddingIntroSamplePreviewUrl('https://example.com', 'other' as never, 'auto'));
assert.throws(() => buildWeddingIntroSamplePreviewUrl('https://example.com', 'garden', 'intro-01' as never));

const androidSettings = readFileSync('apps/mobile/src/features/manage/components/steps/SettingsEditorStep.tsx', 'utf8');
const androidScreen = readFileSync('apps/mobile/src/features/screens/manage.tsx', 'utf8');
const androidFormHook = readFileSync('apps/mobile/src/features/manage/hooks/useInvitationForm.ts', 'utf8');
const androidOps = readFileSync('apps/mobile/src/contexts/InvitationOpsContext.tsx', 'utf8');
const pcSettings = readFileSync('src/app/page-wizard/steps/IntroSettings.tsx', 'utf8');
const pcPreview = readFileSync('src/app/page-wizard/WeddingWizardPreview.tsx', 'utf8');
const pcPreviewChild = readFileSync('src/app/wizard-preview/WizardPreviewClient.tsx', 'utf8');

const androidSteps = readFileSync('apps/mobile/src/features/manage/components/ManageEditorStepContent.tsx', 'utf8');
assert.match(androidSteps, /case 'music':[\s\S]*<WeddingIntroEditor[\s\S]*draft=\{form.weddingIntro\}/);
assert.doesNotMatch(androidSettings, /<WeddingIntroEditor/);
assert.match(androidSettings, /listAvailableInvitationIntroPresets\(eventType\)/);
assert.match(androidSettings, /visiblePresets\.map\(\(preset\)/);
assert.doesNotMatch(androidSettings, /WEDDING_INTRO_OPTIONS\.map/);
assert.match(androidSettings, /onSetIntroPresetId\(preset\.id\)/);
assert.match(androidSettings, /onPreviewIntroPreset\(preset\.id\)/);
assert.match(androidSettings, /selectedChoice === preset\.id/);
assert.match(androidSettings, /savedIntroPresetId === preset\.id/);
assert.match(androidScreen, /buildWeddingIntroSamplePreviewUrl\(apiBaseUrl, theme, choice\)/);
assert.match(androidScreen, /buildInvitationIntroSamplePreviewUrl\(apiBaseUrl, presetId,/);
assert.match(androidScreen, /WebBrowser\.openBrowserAsync\(url,/);
assert.match(androidScreen, /onSetIntroPresetId=\{invitationForm\.setIntroPresetId\}/);
assert.match(androidScreen, /invitationForm\.persistForm\(/);
assert.match(androidFormHook, /setWeddingIntro/);
assert.match(androidFormHook, /markFormDirty\(\)/);
assert.match(androidFormHook, /if \(form\.introPresetId === introPresetId\) return/);
assert.match(androidFormHook, /introPresetId \}\)/);
assert.match(androidFormHook, /const storedForm = editorFormForStorage\(form, savePolicy\.published\)/);
assert.match(androidFormHook, /buildConfigFromForm\(\{ dashboard, form: storedForm \}\)/);
assert.match(androidFormHook, /expectedVersion: formVersionRef\.current/);
assert.match(androidOps, /config: trustedConfig/);
assert.match(androidOps, /version: saved\.version/);

assert.doesNotMatch(pcSettings, /WEDDING_INTRO_OPTIONS|draft\.introStyle/);
assert.match(pcSettings, /draft\.weddingIntro/);
assert.match(pcPreview, /window\.location\.origin/);
assert.match(pcPreviewChild, /event\.origin !== window\.location\.origin/);
assert.match(pcPreviewChild, /setIntroRun\(run => run \+ 1\)/);
assert.match(pcPreviewChild, /<WeddingIntroOverlay/);
assert.match(pcPreviewChild, /key=\{introRun\}/);
assert.doesNotMatch(pcPreviewChild, /setShowIntro\(step === 'music'\)|normalizeWeddingIntroStyle/);

console.log('PC↔Android wedding intro settings passed for six designs and ' + WEDDING_INTRO_CHOICES.length + ' choices with isolated sample previews');
