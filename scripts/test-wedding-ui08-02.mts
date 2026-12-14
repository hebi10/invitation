import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parse } from 'postcss';
import { getWeddingShareContainer, WEDDING_SHARE_PALETTES } from '../src/app/_components/weddingThemes.ts';
import { WEDDING_INVITATION_THEME_KEYS } from '../src/lib/invitationThemes.ts';

const read = (path: string) => readFileSync(path, 'utf8');
const css = read('src/app/_components/public-invitations/wedding/WeddingBase.module.css');
const intro = read('src/components/sections/WeddingIntro/QuietInvitationTokens.module.css');
const introComponent = read('src/components/sections/WeddingIntro/WeddingIntro.tsx');
function palette(source: string, selector: string) {
  const colors: Record<string, string> = {};
  parse(source).walkRules(selector, rule => {
    rule.walkDecls(/^--/, declaration => {
      const color = declaration.value.toLowerCase().replace(/^white$/, '#ffffff');
      colors[declaration.prop] = color.replace(/^#(.)(.)(.)$/, '#$1$1$2$2$3$3');
    });
  });
  return colors;
}
function contrast(foreground: string, background: string) {
  const lum = (hex: string) => {
    assert.match(hex, /^#[a-f0-9]{6}$/i);
    const rgb = hex.slice(1).match(/.{2}/g)!.map((value) => {
      const v = parseInt(value, 16) / 255;
      return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    });
    return rgb[0] * 0.2126 + rgb[1] * 0.7152 + rgb[2] * 0.0722;
  };
  const a = lum(foreground);
  const b = lum(background);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}
const paper = {
  simple: '#faf9f6', hanji: '#f6f0e4', swiss: '#ffffff',
  magazine: '#111111', garden: '#f3f5f0', postcard: '#f8efe9',
};
assert.deepEqual(Object.keys(WEDDING_SHARE_PALETTES), WEDDING_INVITATION_THEME_KEYS);
for (const key of WEDDING_INVITATION_THEME_KEYS) {
  const page = palette(css, `.page[data-design='${key}']`);
  const modal = palette(intro, `.quietInvitation[data-theme='${key}']`);
  const share = WEDDING_SHARE_PALETTES[key];
  for (const name of ['paper', 'paper-soft', 'ink', 'accent', 'muted', 'line', 'control-line']) {
    assert.ok(page['--' + name], `${key}: missing ${name}`);
  }
  for (const name of ['paper', 'paper-soft', 'ink', 'ink-muted', 'ink-accent', 'line', 'focus']) {
    assert.ok(modal['--qi-' + name], `${key}: missing intro ${name}`);
  }
  assert.equal(page['--paper'], paper[key], key);
  assert.equal(modal['--qi-paper'], paper[key], key);
  assert.equal(getWeddingShareContainer(key)?.style.backgroundColor, paper[key], key);
  assert.ok(contrast(page['--ink'], page['--paper']) >= 4.5, key + ' body contrast');
  assert.ok(contrast(page['--on-accent'] ?? '#ffffff', page['--accent']) >= 4.5, key + ' button contrast');
  assert.ok(contrast(modal['--qi-ink'], modal['--qi-paper']) >= 4.5, key + ' intro contrast');
  assert.ok(contrast(share.ink, share.paper) >= 4.5, key + ' share contrast');
}
assert.ok(introComponent.includes('data-wedding-intro-pending="true"\n          data-theme={theme}'), 'pending intro missing its selected theme');
assert.match(css, /\.imageGrid\s*\{[^}]*display: grid;/);
assert.match(css, /\.imageGrid\[data-photo-count='1'\] \.imageWrapper\s*\{[^}]*grid-column: 1 \/ -1;/);
assert.match(css, /\.overviewCard\s*\{[^}]*color: var\(--ink\);[^}]*background: transparent;/);
assert.match(css, /\.overviewCount\s*\{[^}]*color: var\(--muted\);/);
for (const selector of ['.formSummary', '.submitButton', '.contactActions a']) {
  assert.ok(css.includes(selector), `missing public UI token application for ${selector}`);
}
console.log('UI-08-02: six palettes, intro, share, gallery and CTA contrast contracts passed');
