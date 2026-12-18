import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { listEnabledEventTypes } from '../src/lib/eventTypes.ts';
import { mergeInvitationPageSeed } from '../src/lib/invitationPagePersistence.ts';
import { createWeddingIntroSettings, getWeddingIntroSettings } from '../src/lib/weddingIntroSettings.ts';
import { buildDraftConfigFromSeed } from '../src/services/invitationPageSeedDrafts.ts';
import { resolvePublicInvitationIntro } from '../src/lib/publicInvitationIntro.ts';
import { createInvitationPageFromSeed, getRequiredWeddingPageBySlug } from '../src/config/weddingPages.ts';
import { buildServerTrustedMobileInvitationPageConfigForSave } from '../src/server/invitationContentSavePolicy.ts';
import { buildInvitationIntroSamplePreviewUrl } from '../apps/mobile/src/lib/weddingIntroPreview.ts';

// Keep the policy and its error constructor in the same tsx module cache for instanceof.
const requireApp = createRequire(import.meta.url);
const {
  INVITATION_INTRO_PRESETS,
  listAvailableInvitationIntroGroups,
  listAvailableInvitationIntroPresets,
  getInvitationIntroPreset,
  parseInvitationIntroChoice,
  assertInvitationIntroChoiceForEvent,
  InvitationIntroEventError,
} = requireApp('@/lib/invitationIntroCatalog') as typeof import('../src/lib/invitationIntroCatalog.ts');
const { prepareInvitationIntroForSave } = requireApp('@/lib/invitationIntroSavePolicy') as
  typeof import('../src/lib/invitationIntroSavePolicy.ts');

const ids = Array.from({ length: 12 }, (_, i) => `intro-${String(i+1).padStart(2,'0')}`);
const events = listEnabledEventTypes();
assert.deepEqual(INVITATION_INTRO_PRESETS.map(p => p.id), ids);
const map = [
  ['simple', '심플'], ['emotional', '감성'], ['luxury', '화려'], ['character', '캐릭터'],
];
assert.deepEqual(listAvailableInvitationIntroGroups('wedding').map(x=>[x.id,x.label]), map);
for (const eventType of events) {
  const isWedding = eventType === 'wedding';
  const supported = listAvailableInvitationIntroPresets(eventType);
  assert.deepEqual(supported.map(x=>x.id), isWedding ? ids : ids.slice(0, 6));
  assert.deepEqual(listAvailableInvitationIntroGroups(eventType).map(x=>x.id),
    isWedding ? ['simple', 'emotional', 'luxury', 'character'] : ['simple', 'emotional']);
  for (const id of ids) {
    const allowed = isWedding || Number(id.slice(-2)) < 7;
    assert.equal(getInvitationIntroPreset(id, eventType)?.id ?? null, allowed ? id : null);
    assert.equal(parseInvitationIntroChoice(id, eventType), allowed ? id : null);
    if (isWedding) {
      assert.equal(getWeddingIntroSettings({ introPresetId: id }).byDesign.hanji, 'type');
    } else {
      assert.equal(resolvePublicInvitationIntro(id,'cinema',eventType).kind,
        allowed ? 'gif' : 'none', `${eventType}/${id} public gating`);
    }
    if (allowed) {
      assert.doesNotThrow(() => assertInvitationIntroChoiceForEvent(id,eventType));
    } else {
      assert.throws(() => assertInvitationIntroChoiceForEvent(id,eventType),
        (e) => e instanceof InvitationIntroEventError && e.status === 400 &&
          e.code === 'INTRO_PRESET_EVENT_NOT_ALLOWED');
    }
  }
  assert.equal(resolvePublicInvitationIntro('none','cinema',eventType).kind,'none');
  assert.equal(resolvePublicInvitationIntro('intro-99','none',eventType).kind,'none');
}
const seed = structuredClone(getRequiredWeddingPageBySlug('kim-taehyun-choi-yuna'));
const defaults = createWeddingIntroSettings();
const adjusted = createWeddingIntroSettings();
adjusted.byDesign.magazine = 'envelope-tap';
adjusted.byDesign.simple = 'video-aisle';
adjusted.byDesign.hanji = 'video-hanji';
adjusted.byDesign.postcard = 'video-waltz';
adjusted.byDesign.garden = 'none';
for (const eventType of events) {
  const draft = buildDraftConfigFromSeed({ ...seed, weddingIntro: adjusted }, {
    slug: 'intro-test', eventType, groomName: '신랑', brideName: '신부',
    productTier: 'premium', theme: 'simple',
  });
  assert.deepEqual(draft.weddingIntro, eventType === 'wedding' ? defaults : undefined);
}
const weddingSaved = mergeInvitationPageSeed(seed, { introStyle: 'cinema', introPresetId: 'intro-12' });
assert.equal(weddingSaved?.introPresetId, 'intro-12');
const weddingPage = createInvitationPageFromSeed(weddingSaved!);
assert.equal(weddingPage.weddingIntro, undefined, 'Read-only conversion must not persist a setting');
assert.equal(getWeddingIntroSettings(weddingPage).byDesign.hanji, 'type');
const configured = mergeInvitationPageSeed(weddingSaved!, { weddingIntro: adjusted })!;
assert.deepEqual(createInvitationPageFromSeed(configured).weddingIntro, adjusted);
assert.deepEqual(mergeInvitationPageSeed(configured, { description: '축하' })?.weddingIntro, adjusted);
const omitted = { ...configured, weddingIntro: undefined, introPresetId: undefined, introStyle: undefined };
assert.deepEqual(buildServerTrustedMobileInvitationPageConfigForSave(omitted, configured).weddingIntro, adjusted);
const unchanged = prepareInvitationIntroForSave(omitted, omitted, configured);
assert.deepEqual(unchanged.weddingIntro, adjusted);
assert.equal(unchanged.introPresetId, 'intro-12');
assert.equal(unchanged.introStyle, 'cinema');
assert.deepEqual(prepareInvitationIntroForSave(configured, { weddingIntro: defaults }, configured).weddingIntro, defaults);
assert.equal(prepareInvitationIntroForSave(omitted, {}, weddingSaved!).weddingIntro, undefined);
assert.equal(prepareInvitationIntroForSave(omitted, {}, null).weddingIntro?.enabled, true);
assert.equal(prepareInvitationIntroForSave(omitted, { introPresetId: 'none' }, weddingSaved!).introPresetId, 'none');
assert.equal(prepareInvitationIntroForSave(omitted, { introStyle: 'none' }, weddingSaved!).introPresetId, 'none');
for (const current of [weddingSaved!, configured]) {
  assert.doesNotThrow(() => prepareInvitationIntroForSave(omitted, { introPresetId: 'intro-12', introStyle: 'cinema' }, current));
  for (const changed of [{ introPresetId: 'intro-02' }, { introStyle: 'envelope' }]) {
    assert.throws(() => prepareInvitationIntroForSave(omitted, changed, current),
      (error) => error instanceof InvitationIntroEventError && error.status === 400 && error.message.includes('업데이트'));
  }
}
assert.throws(() => prepareInvitationIntroForSave(omitted, { introPresetId: 'none' }, configured), InvitationIntroEventError);
const futureIntro = { version: 2, enabled: true, byDesign: { custom: 'future' } };
const futureRead = mergeInvitationPageSeed(weddingSaved!, { weddingIntro: futureIntro })!;
assert.equal(futureRead.weddingIntro, null, 'The editor can distinguish unsupported settings from an intentional opt-out');
assert.equal(getWeddingIntroSettings(futureRead).enabled, false);
for (const weddingIntro of [null, futureIntro, { ...defaults, enabled: 1 }, { ...defaults, byDesign: {} }, { ...defaults, extra: true }]) {
  assert.throws(() => prepareInvitationIntroForSave(omitted, { weddingIntro }, configured), InvitationIntroEventError);
}
for (const request of [omitted, futureRead, { weddingIntro: futureIntro }]) {
  assert.deepEqual(prepareInvitationIntroForSave(futureRead, request, { ...weddingSaved!, weddingIntro: futureIntro }).weddingIntro, futureIntro);
}
assert.throws(() => prepareInvitationIntroForSave(futureRead, { weddingIntro: createWeddingIntroSettings(false) },
  { ...weddingSaved!, weddingIntro: futureIntro }), InvitationIntroEventError);
const birthday = { ...seed, eventType: 'birthday' as const, introStyle: 'none' as const, introPresetId: undefined };
assert.throws(() => prepareInvitationIntroForSave(birthday, configured, birthday), InvitationIntroEventError);
assert.equal(mergeInvitationPageSeed(configured, { ...birthday, weddingIntro: adjusted })?.weddingIntro, undefined);
const birthdayStored = mergeInvitationPageSeed(birthday, {introPresetId: 'intro-05'});
assert.equal(birthdayStored?.introPresetId,'intro-05');
assert.equal(mergeInvitationPageSeed(birthdayStored!,{introPresetId:'intro-11'})?.introPresetId,'intro-05',
  'Persistence must not overwrite saved nonwedding ID with wedding-only choice');
const legacyBirthdaySave = buildServerTrustedMobileInvitationPageConfigForSave(
  { ...birthdayStored!, introPresetId: undefined }, birthdayStored!);
assert.equal(legacyBirthdaySave.introPresetId,'intro-05','Older Android omission preserves PC preset');
assert.equal(mergeInvitationPageSeed(birthdayStored!, {description:'Unrelated description'} )?.introPresetId,'intro-05');
const futurePreset = { ...birthdayStored!, introPresetId: 'intro-99' as typeof seed.introPresetId };
assert.equal(mergeInvitationPageSeed(futurePreset, {description:'Unrelated description'})?.introPresetId,'intro-99',
  'Editing unrelated information must not erase an intro ID saved by a newer client');
for (const eventType of events) {
  const base = { ...seed, eventType, introStyle: 'cinema' as const, introPresetId: undefined };
  for (const preset of listAvailableInvitationIntroPresets(eventType)) {
    const saved = mergeInvitationPageSeed(base, { introPresetId: preset.id });
    assert.equal(saved?.introPresetId, preset.id, `${eventType} PC save: ${preset.id}`);
    assert.equal(saved?.introStyle, 'cinema', 'Preserve legacy intro style');
    const restored = buildServerTrustedMobileInvitationPageConfigForSave(
      { ...saved!, introPresetId: undefined }, saved!);
    assert.equal(restored.introPresetId, preset.id, `${eventType}: older Android omission`);
    const page = createInvitationPageFromSeed(saved!);
    if (eventType === 'wedding') {
      assert.equal(getWeddingIntroSettings(page).enabled, true);
    } else {
      assert.equal(resolvePublicInvitationIntro(page.introPresetId, page.introStyle, eventType).kind,
        'gif', `${eventType}: public preview restores saved ${preset.id}`);
    }
  }
}
const preview = new URL(buildInvitationIntroSamplePreviewUrl('https://example.com/','intro-05','opening'));
assert.equal(preview.pathname,'/mobile-gif-intro-preview/');
assert.equal(preview.searchParams.get('preset'),'intro-05');
assert.equal(preview.searchParams.get('event'),'opening');
assert.equal(preview.searchParams.has('slug'),false);
assert.equal(preview.searchParams.has('token'),false);
assert.throws(() => buildInvitationIntroSamplePreviewUrl('https://example.com/','intro-10','opening'));

const read = (p:string) => readFileSync(p,'utf8');
const pcPicker=read('src/components/sections/InvitationIntro/InvitationIntroPicker.tsx');
const pcStep=read('src/app/page-wizard/steps/IntroCatalogSettings.tsx');
const mobile=read('apps/mobile/src/features/manage/components/steps/SettingsEditorStep.tsx');
const mobileContainer=read('apps/mobile/src/features/manage/components/ManageEditorStepContent.tsx');
const screen=read('apps/mobile/src/features/screens/manage.tsx');
const mobileRoute=read('src/app/mobile-gif-intro-preview/page.tsx');
assert.match(pcPicker,/listAvailableInvitationIntroPresets\(eventType\)/);
assert.match(pcPicker,/data-intro-group="all"/);
assert.match(pcPicker,/visiblePresets\.map/);
assert.match(pcStep,/eventType=\{eventType\}/);
assert.match(pcStep,/data-intro-unknown-status/,
  'PC editor must explain when the saved intro ID is newer than its local catalog');
assert.match(mobile,/listAvailableInvitationIntroPresets\(eventType\)/);
assert.match(mobile,/setActiveGroup\(group\.id\)/);
assert.match(mobileContainer,/eventType=\{eventType\}/);
assert.match(screen,/eventType=\{normalizeEventTypeKey\(dashboard\?\.page\.config\.eventType\)\}/);
assert.match(mobileRoute,/getInvitationIntroPreset\(preset, eventType\)/);
for (const route of [
  'src/app/api/customer/events/[slug]/editable/route.ts',
  'src/app/api/mobile/client-editor/pages/[slug]/route.ts',
  'src/app/api/client-editor/pages/[slug]/route.ts',
  'src/app/api/experience/events/[slug]/route.ts',
]) {
  assert.match(read(route), /error instanceof InvitationIntroEventError/,
    `${route} must return safe 400 rather than 500 on unsupported selection`);
}
const publicUI = read('src/components/sections/InvitationIntro/PublicInvitationGifIntro.tsx');
assert.doesNotMatch(publicUI,/setTimeout|setInterval|router\.push/,
  '2s asset length must never trigger automatic entry');
console.log('INTRO_03D_OK wedding settings, 12 legacy presets, 4 other events, PC/Android saves, server 400, preview guard');
