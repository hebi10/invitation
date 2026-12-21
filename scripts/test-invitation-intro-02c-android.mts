import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import {
  listAvailableInvitationIntroPresets,
  parseInvitationIntroChoice,
} from '../src/lib/invitationIntroCatalog.ts';
import { buildConfigFromForm } from '../apps/mobile/src/features/manage/buildConfigFromForm.ts';
import { buildManageFormFromDashboard } from '../apps/mobile/src/features/manage/shared.ts';
import { buildInvitationIntroSamplePreviewUrl, buildWeddingIntroSamplePreviewUrl } from '../apps/mobile/src/lib/weddingIntroPreview.ts';
import { WEDDING_INTRO_CHOICES, WEDDING_INTRO_DESIGNS, createWeddingIntroSettings } from '../src/lib/weddingIntroSettings.ts';
import type { MobileInvitationDashboard, MobileInvitationSeed } from '../apps/mobile/src/types/mobileInvitation.ts';

const original: MobileInvitationSeed = {
  slug: 'intro-02c-fixture',
  displayName: '샘플',
  description: '',
  date: '2027-04-17',
  venue: '예식장',
  groomName: '신랑',
  brideName: '신부',
  couple: { groom: { name: '신랑' }, bride: { name: '신부' } },
  introStyle: 'cinema',
  metadata: { title: '샘플', description: '샘플' },
  pageData: {},
};

function dashboardWith(config: MobileInvitationSeed): MobileInvitationDashboard {
  return {
    page: {
      slug: config.slug,
      config,
      version: 1,
      published: false,
      defaultTheme: 'simple',
      features: {
        maxGalleryImages: 10,
        showMusic: false,
        showCountdown: false,
        showGuestbook: false,
        shareMode: 'link',
      },
    },
  } as MobileInvitationDashboard;
}

assert.equal(parseInvitationIntroChoice('intro-99'), null, 'Do not offer unverified GIF assets');

const legacyDashboard = dashboardWith(original);
const untouchedLegacyForm = buildManageFormFromDashboard(legacyDashboard);
assert.equal(untouchedLegacyForm.introPresetId, undefined);
assert.equal(untouchedLegacyForm.introStyle, 'cinema');
const untouchedLegacySave = buildConfigFromForm({
  dashboard: legacyDashboard,
  form: untouchedLegacyForm,
});
assert.equal(untouchedLegacySave.introPresetId, undefined, 'Do not select GIF automatically');
assert.equal(untouchedLegacySave.introStyle, 'cinema');

assert.equal('weddingIntro' in untouchedLegacySave, false);
for (const eventType of ['first-birthday', 'birthday', 'general-event', 'opening'] as const) {
  const eventDashboard = dashboardWith({ ...original, eventType });
  const eventForm = buildManageFormFromDashboard(eventDashboard);
  const choices = listAvailableInvitationIntroPresets(eventType).map(preset => preset.id);
  assert.equal(choices.length, 6);
  for (const choice of [...choices, 'none'] as const) {
    const outgoing = buildConfigFromForm({
      dashboard: eventDashboard,
      form: { ...eventForm, introPresetId: choice, weddingIntro: createWeddingIntroSettings() },
    });
    assert.equal(outgoing.introPresetId, choice);
    assert.equal(outgoing.introStyle, 'cinema');
    assert.equal('weddingIntro' in outgoing, false, 'Other events cannot save wedding settings');
    const rehydrated = buildManageFormFromDashboard(dashboardWith(outgoing));
    assert.equal(rehydrated.introPresetId, choice);
    assert.equal(rehydrated.weddingIntro, undefined);
  }
}

const pcSelection = { ...original, introPresetId: 'intro-01' as const };
const pcDashboard = dashboardWith(pcSelection);
const pcForm = buildManageFormFromDashboard(pcDashboard);
assert.equal(pcForm.introPresetId, 'intro-01');
assert.equal(buildConfigFromForm({ dashboard: pcDashboard, form: pcForm }).introPresetId, 'intro-01',
  'Android content-only edit preserves PC selection');
for (let id = 1; id <= 12; id++) {
  const oldPreset = `intro-${String(id).padStart(2, '0')}` as MobileInvitationSeed['introPresetId'];
  const dashboard = dashboardWith({ ...original, introPresetId: oldPreset, introStyle: 'none' });
  const form = buildManageFormFromDashboard(dashboard);
  assert.equal(form.weddingIntro?.enabled, true);
  assert.equal(form.weddingIntro?.byDesign.hanji, 'type');
  const outgoing = buildConfigFromForm({ dashboard, form: { ...form, introPresetId: 'none' } });
  assert.equal(outgoing.introPresetId, oldPreset);
  assert.equal('weddingIntro' in outgoing, false);
}
const disabled = dashboardWith({ ...original, introPresetId: 'none' });
assert.equal(buildManageFormFromDashboard(disabled).weddingIntro?.enabled, false);
const edited = buildConfigFromForm({ dashboard: pcDashboard, form: { ...pcForm, weddingIntro: createWeddingIntroSettings() } });
assert.deepEqual(edited.weddingIntro, createWeddingIntroSettings(), 'Resetting legacy Hanji writes explicit auto');
const editedDashboard = dashboardWith(edited);
const editedForm = buildManageFormFromDashboard(editedDashboard);

assert.deepEqual(WEDDING_INTRO_CHOICES.filter(choice => choice.startsWith('video-')),
  ['video-aisle', 'video-hanji', 'video-waltz'], 'Android supports the three shared wedding videos');
for (const theme of WEDDING_INTRO_DESIGNS) {
  for (const choice of WEDDING_INTRO_CHOICES) {
    const weddingIntro = createWeddingIntroSettings();
    weddingIntro.byDesign[theme] = choice;
    const outgoing = buildConfigFromForm({ dashboard: editedDashboard, form: { ...editedForm, weddingIntro } });
    assert.deepEqual(outgoing.weddingIntro, weddingIntro);
    assert.equal(outgoing.introStyle, original.introStyle);
    assert.equal(outgoing.introPresetId, pcSelection.introPresetId);
    const restoredDashboard = dashboardWith(outgoing);
    const restored = buildManageFormFromDashboard(restoredDashboard);
    assert.deepEqual(restored.weddingIntro, weddingIntro);
    const off = buildConfigFromForm({
      dashboard: restoredDashboard,
      form: { ...restored, weddingIntro: { ...weddingIntro, enabled: false } },
    });
    assert.deepEqual(off.weddingIntro, { ...weddingIntro, enabled: false });
    assert.deepEqual(buildManageFormFromDashboard(dashboardWith(off)).weddingIntro?.byDesign, weddingIntro.byDesign,
      'Disabling all openings preserves the saved choice for every design after reopening');
    const preview = buildWeddingIntroSamplePreviewUrl('https://user:pass@example.com/private?token=x#slug', theme, choice);
    assert.equal(preview, `https://example.com/mobile-intro-preview/?theme=${theme}&choice=${choice}`);
  }
}
assert.throws(() => buildWeddingIntroSamplePreviewUrl('https://example.com', 'invalid' as never, 'auto'));
assert.throws(() => buildWeddingIntroSamplePreviewUrl('https://example.com', 'garden', 'private' as never));

const unknownConfig = { ...original, introPresetId: 'intro-99' } as unknown as MobileInvitationSeed;
const unknownDashboard = dashboardWith(unknownConfig);
const unknownForm = buildManageFormFromDashboard(unknownDashboard);
assert.equal(unknownForm.introPresetId, undefined, 'Unsupported future ID is not falsely selected');
assert.equal(buildConfigFromForm({ dashboard: unknownDashboard, form: unknownForm }).introPresetId,
  'intro-99', 'Unrelated Android edit must not overwrite unknown future ID');
for (const weddingIntro of [null, { version: 2 } as never]) {
  const futureDashboard = dashboardWith({ ...original, weddingIntro });
  const future = buildManageFormFromDashboard(futureDashboard);
  assert.equal(future.weddingIntro, null, 'An unsupported version is read-only');
  assert.equal('weddingIntro' in buildConfigFromForm({ dashboard: futureDashboard, form: future }), false);
}

const previewUrl = new URL(buildInvitationIntroSamplePreviewUrl('https://example.com/', 'intro-01', 'birthday'));
assert.equal(previewUrl.pathname, '/mobile-gif-intro-preview/');
assert.equal(previewUrl.searchParams.get('preset'), 'intro-01');
assert.equal(previewUrl.searchParams.get('event'), 'birthday');
assert.throws(() => buildInvitationIntroSamplePreviewUrl('https://example.com/', 'intro-10', 'opening'));
assert.throws(() => buildInvitationIntroSamplePreviewUrl('https://example.com/', 'intro-10', 'wedding'));
assert.throws(() => buildInvitationIntroSamplePreviewUrl('https://example.com/', 'intro-01', 'wedding'));
assert.equal(previewUrl.searchParams.has('slug'), false, 'No private customer slug in preview');
assert.equal(previewUrl.searchParams.has('token'), false, 'No customer session token in preview');

const settings = readFileSync('apps/mobile/src/features/manage/components/steps/SettingsEditorStep.tsx', 'utf8');
const wedding = readFileSync('apps/mobile/src/features/manage/components/steps/WeddingIntroEditor.tsx', 'utf8');
const form = readFileSync('apps/mobile/src/features/manage/hooks/useInvitationForm.ts', 'utf8');
const screen = readFileSync('apps/mobile/src/features/screens/manage.tsx', 'utf8');
const webPreview = readFileSync('src/app/mobile-gif-intro-preview/MobileGifIntroPreviewClient.tsx', 'utf8');
const webRoute = readFileSync('src/app/mobile-gif-intro-preview/page.tsx', 'utf8');

const stepContent = readFileSync('apps/mobile/src/features/manage/components/ManageEditorStepContent.tsx', 'utf8');
assert.match(stepContent, /case 'music':[\s\S]+eventType === 'wedding'[\s\S]+<WeddingIntroEditor[\s\S]+<MusicEditorStep/);
assert.match(settings, /eventType === 'wedding'[\s\S]+<WeddingReview[\s\S]+<EventGifEditor/);
assert.match(wedding, /<SectionCard[\s\S]+title="인트로"/);
assert.doesNotMatch(wedding, /<Disclosure|디자인에 맞춤|사용 안 함|첫 화면 연출|디자인별 설정/);
assert.match(wedding, /accessibilityRole="tab"/);
assert.match(wedding, /accessibilityRole="radio"/);
assert.match(wedding, /<Switch/);
assert.match(wedding, /예시 정보로 미리보기/);
assert.match(wedding, /추천값으로 되돌리기/);
assert.match(wedding, /일반/);
assert.match(wedding, /동영상/);
assert.match(wedding, /opening\.kind === 'video'[\s\S]*opening\.poster/);
assert.match(wedding, /onPreview\(design, choice\)/, 'Preview the requested choice without selecting it');
assert.match(wedding, /onPress=\{\(\) => void preview\(choice\)\}/);
assert.match(wedding, /onPress=\{\(\) => choose\(choice\)\}/);
assert.doesNotMatch(wedding, /GIF|posterSrc|setDefaultTheme|saveCurrentPageConfig/);
assert.match(settings, /const options = listAvailableInvitationIntroPresets\(eventType\)/, 'Only event-permitted catalog entries in Android');
assert.match(settings, /const visiblePresets = options\.filter/, 'Filter the available options by group');
assert.match(settings, /visiblePresets\.map\(\(preset\)/, 'Render only filtered catalog entries');
assert.match(settings, /onSetIntroPresetId\('none'\)/);
assert.match(settings, /onPreviewIntroPreset\(preset\.id\)/, 'Preview must be separate from selection');
assert.doesNotMatch(settings, /WEDDING_INTRO_OPTIONS\.map/, 'Do not show legacy options as new GIF choices');
assert.match(settings, /savedIntroPresetId === preset\.id/, 'Saved vs pending state');
assert.match(form, /updateSavedIntroPreset\(nextDashboard\?\.page\.config\.introPresetId\)/,
  'Loading an invitation restores its saved GIF choice');
assert.match(form, /updateSavedIntroPreset\(nextConfig\.introPresetId\)/,
  'Successful save records the chosen GIF preset');
assert.match(form, /updateSavedIntroPreset\(conflictDashboard\.page\.config\.introPresetId\)/,
  'Rebasing a draft reads the saved choice from the latest version');
const closeEditor = form.match(/const closeEditorModal = useCallback\(\(\) => \{([^}]+)\}/)?.[1] ?? '';
assert.match(closeEditor, /setIsContentDirty\(false\)/, 'Closing the editor clears draft content changes');
assert.match(form, /const isFormDirty = isContentDirty \|\| form\.published !== formBaseline\.published/,
  'Only a change from the initial editor selection marks the publication setting as dirty');
assert.match(screen, /WebBrowser\.openBrowserAsync\(url/, 'Use existing Android browser preview flow');
assert.match(webPreview, /prefers-reduced-motion/);
assert.match(webPreview, /preset\.posterSrc/);
assert.match(webPreview, /onError/);
assert.match(webPreview, /replay=/, 'Replay must restart 2s non-looping asset');
assert.match(webRoute, /getInvitationIntroPreset\(preset, eventType\)/,
  'Reject presets unavailable for requested event');
assert.doesNotMatch(webPreview, /setTimeout|router\.push|window\.location/, 'Preview never auto-enters or saves');

console.log('ANDROID_INTRO_OK wedding settings, legacy preservation, %d previews, non-wedding GIFs',
  WEDDING_INTRO_CHOICES.length * WEDDING_INTRO_DESIGNS.length);
