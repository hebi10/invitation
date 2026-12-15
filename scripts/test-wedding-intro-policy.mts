import assert from 'node:assert/strict';
import { register } from 'node:module';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { sampleWeddingPage } from '../src/config/homeWeddingSample.ts';
import { INVITATION_INTRO_PRESETS } from '../src/lib/invitationIntroCatalog.ts';
import { WEDDING_INVITATION_THEME_KEYS } from '../src/lib/invitationThemes.ts';
import {
  WEDDING_INTRO_DESIGNS, WEDDING_INTRO_CHOICES, createWeddingIntroSettings, getWeddingIntroSettings,
  parseWeddingIntroSettings, resolveWeddingOpening, weddingOpeningKey, shouldPlayWeddingOpening,
} from '../src/lib/weddingIntroSettings.ts';

assert.deepEqual(WEDDING_INTRO_DESIGNS, WEDDING_INVITATION_THEME_KEYS);
assert.deepEqual(WEDDING_INTRO_DESIGNS.map(theme => resolveWeddingOpening(theme, 'auto').duration),
  [1800, 0, 1300, 2100, 2000, 2400]);
const fresh = createWeddingIntroSettings();
assert.deepEqual(parseWeddingIntroSettings(fresh), fresh);
for (const value of [undefined, {}, null, { ...fresh, version: 2 }, { ...fresh, enabled: 1 },
  { ...fresh, byDesign: {} }, { ...fresh, byDesign: { ...fresh.byDesign, garden: 'intro-01' } },
  { ...fresh, byDesign: { ...fresh.byDesign, fake: 'none' } }]) {
  assert.equal(parseWeddingIntroSettings(value), null);
}
assert.equal(getWeddingIntroSettings({}).enabled, false);
assert.equal(getWeddingIntroSettings({ introStyle: 'none' }).enabled, false);
assert.equal(getWeddingIntroSettings({ introPresetId: 'none', introStyle: 'light' }).enabled, false);
assert.equal(getWeddingIntroSettings({ introPresetId: 'unknown' }).enabled, false);
assert.equal(getWeddingIntroSettings({ weddingIntro: { version: 2 }, introStyle:'light' }).enabled, false);
assert.equal(getWeddingIntroSettings({ weddingIntro: fresh, introPresetId: 'none' }).enabled, true);
assert.equal(getWeddingIntroSettings({ weddingIntro: createWeddingIntroSettings(false), introStyle:'light' }).enabled, false);
for (const legacy of [...INVITATION_INTRO_PRESETS.map(p => ({ introPresetId: p.id })),
  ...['light','cinema','envelope'].map(introStyle => ({ introStyle }))]) {
  const settings = getWeddingIntroSettings(legacy);
  assert.equal(settings.enabled, true);
  assert.deepEqual(WEDDING_INTRO_DESIGNS.map(theme => resolveWeddingOpening(theme, settings.byDesign[theme]).kind),
    ['simple','hanji','swiss','magazine','garden','envelope']);
}
for (const theme of WEDDING_INTRO_DESIGNS) {
  assert.equal(resolveWeddingOpening(theme, 'none').kind, 'none');
  assert.equal(resolveWeddingOpening(theme, 'envelope-tap').duration, 3000);
  assert.equal(resolveWeddingOpening(theme, 'envelope-auto').duration, 2400);
  assert.equal(shouldPlayWeddingOpening({ preview:false, hash:'#wedding-location', seen:false, scrollY:0 }),false);
}
assert.equal(shouldPlayWeddingOpening({preview:false, hash:'', seen:true, scrollY:0}),false);
assert.equal(shouldPlayWeddingOpening({preview:false, hash:'', seen:false, scrollY:90}),false);
assert.equal(shouldPlayWeddingOpening({preview:false, hash:'', seen:false, scrollY:0}),true);
assert.equal(shouldPlayWeddingOpening({preview:true, hash:'#abc', seen:true, scrollY:90}),true);
assert.notEqual(weddingOpeningKey('sample','garden'), weddingOpeningKey('sample','simple'));
assert.notEqual(weddingOpeningKey('sample','garden'), weddingOpeningKey('other','garden'));

Object.assign(globalThis, { React });
register(new URL('./test-css-module-loader.mjs', import.meta.url), import.meta.url);
const { default: Overlay } = await import('../src/components/sections/WeddingIntro/WeddingIntroOverlay.tsx');
for (const theme of WEDDING_INTRO_DESIGNS) {
  for (const choice of WEDDING_INTRO_CHOICES) {
    const html = renderToStaticMarkup(React.createElement(Overlay, {
      theme, page:sampleWeddingPage, imageUrl:'/images/home-wedding/portrait.webp', choice, preview:true
    }));
    assert.doesNotMatch(html, /\.gif|legacy-wedding/);
    if (resolveWeddingOpening(theme,choice).kind === 'none') assert.equal(html, '');
    else {
      assert.match(html,/data-wedding-intro-pending/);
      assert.match(html, /<noscript>/);
    }
  }
}
console.log('웨딩 6종 전환, 저장값, 예전 연출, 바로가기, 세션 및 첫 화면 검사 통과');
