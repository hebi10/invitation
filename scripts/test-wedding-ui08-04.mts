import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { renderWeddingSample, themes } from './wedding-ui-test-helpers.mts';
import { sampleWeddingPage } from '../src/config/homeWeddingSample.ts';
import { resolveWeddingOpening, WEDDING_INTRO_CHOICES, WEDDING_INTRO_DESIGNS } from '../src/lib/weddingIntroSettings.ts';

const read = (path: string) => readFileSync(path, 'utf8');
const css = read('src/components/sections/WeddingIntro/WeddingIntroOverlay.module.css');
const component = read('src/components/sections/WeddingIntro/WeddingIntroOverlay.tsx');
const scene = read('src/components/sections/WeddingIntro/WeddingOpeningScene.tsx');
const policy = read('src/lib/weddingIntroSettings.ts');
const dialog = read('src/hooks/useDialogLayer.ts');
const { default: WeddingIntroOverlay } = await import('../src/components/sections/WeddingIntro/WeddingIntroOverlay.tsx');
const { default: WeddingOpeningScene } = await import('../src/components/sections/WeddingIntro/WeddingOpeningScene.tsx');

assert.deepEqual(WEDDING_INTRO_DESIGNS, themes);
for (const theme of themes) {
  const palette = theme === 'simple' ? '.layer {' : `.layer[data-intro-design='${theme}']`;
  assert.ok(css.includes(palette), `Missing palette for ${theme}`);
  const sample = await renderWeddingSample(theme, { embed: '0', intro: 'auto' });
  assert.equal(sample.includes('data-wedding-intro-pending="true"'), theme !== 'hanji', theme);
  const toolbar = sample.match(/<nav[^>]*aria-label="첫 화면 미리보기"[^>]*>([\s\S]*?)<\/nav>/)?.[1];
  assert.ok(toolbar);
  assert.equal(toolbar.includes('다시 보기'), theme !== 'hanji', theme + ' sample replay');
  for (const choice of WEDDING_INTRO_CHOICES) {
    const { kind } = resolveWeddingOpening(theme, choice);
    const page = sampleWeddingPage;
    const html = renderToStaticMarkup(React.createElement(WeddingIntroOverlay, {
      page, theme, imageUrl: '', choice, preview: true,
    }));
    if (kind === 'none') {
      assert.equal(html, '', theme + ' direct entry must not mount an overlay');
      continue;
    }
    const pending = html.match(/<div[^>]+data-wedding-intro-pending="true"[^>]*>/)?.[0];
    assert.ok(pending?.includes(`data-intro-design="${theme}"`), theme + ' intro');
    assert.ok(pending?.includes('data-preview="true"'));
    const skip = html.match(/tabindex="-1" data-dialog-initial-focus[^>]*><button[^>]*>(.*?)<\/button>/)?.[1];
    assert.equal(skip?.replace(/<\/?span>/g, ''), '건너뛰기', 'The first button must still skip the opening');
    const content = renderToStaticMarkup(React.createElement(WeddingOpeningScene, {
      page, theme, kind, photo: '', still: true,
      onOpen: choice === 'envelope-tap' ? () => {} : undefined,
    }));
    if (kind === 'video') {
      assert.equal(content, '', 'A video never renders the personalized opening scene');
      assert.ok(!html.includes(page.groomName) && !html.includes(page.brideName));
      assert.doesNotMatch(html, /<video|\.mp4/, 'Do not load video before checking session and motion settings');
      continue;
    }
    assert.ok(content.includes(page.groomName) && content.includes(page.brideName), theme + ' names');
    assert.equal(content.includes('봉투를 눌러 열어 주세요'), choice === 'envelope-tap');
    if (kind === 'hanji') assert.match(content, /혼인/);
    if (kind === 'magazine') assert.match(content, /THE WEDDING/);
    if (kind === 'garden') assert.match(content, /그리고/);
  }
}
for (const animation of ['reveal', 'enter', 'rule', 'stamp', 'unseal', 'unfold', 'lift']) {
  assert.ok(css.includes(`@keyframes ${animation}`), `Missing intro motion: ${animation}`);
}
assert.match(css, /@media \(prefers-reduced-motion: reduce\)[\s\S]*animation: none/);
assert.match(css, /pointer-events: none;/);
assert.match(css, /\.skip\s*\{[^}]*safe-area-inset-top[^}]*min-height: 44px/);
assert.match(scene, /scene\.closest\('\[data-reduced\]'\)/);
assert.match(scene, /onClick=\{onOpen\}/);
assert.match(component, /onClick=\{close\}/);
assert.match(component, /data-opened=\{opened \|\| undefined\}/);
assert.match(component, /useDialogLayer\([\s\S]*onClose: close/);
assert.match(dialog, /event.key === 'Escape'/);
assert.match(component, /sessionStorage\.setItem/);
assert.match(component, /if \(finished\) return null/);
assert.match(policy, /shouldPlayWeddingOpening/);
console.log('UI-08-04: six palettes, static and video choices, escape/reduced motion and completion contracts passed');
