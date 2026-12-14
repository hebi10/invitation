import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

import {
  buildInvitationThemeRoutePath,
  getInvitationThemeDefinition,
  getInvitationThemeSalesPolicy,
  getSelectableInvitationThemeKeys,
  isInvitationThemeKey,
} from '../src/lib/invitationThemes.ts';

const themeKey = 'gyeol';

assert.equal(
  isInvitationThemeKey(themeKey),
  true,
  'GYEOL must be recognized as a valid invitation theme.'
);

if (!isInvitationThemeKey(themeKey)) {
  throw new Error('GYEOL theme registration is missing.');
}

const definition = getInvitationThemeDefinition(themeKey);
assert.equal(definition.label, '클래식형');
assert.equal(definition.pathSuffix, '/gyeol');
assert.equal(
  buildInvitationThemeRoutePath('kim-taehyun-choi-yuna', themeKey),
  '/kim-taehyun-choi-yuna/gyeol'
);
assert.equal(
  definition.preview.sampleUrls.standard.endsWith(
    '/kim-taehyun-choi-yuna/gyeol/'
  ),
  true,
  'GYEOL must expose a working standard sample route.'
);

const policy = getInvitationThemeSalesPolicy(themeKey);
assert.equal(policy.canBeDefault, true, 'GYEOL remains an eligible default for existing invitations.');
assert.equal(policy.isSelectableAtCreation, false);
assert.equal(policy.isPurchasable, false);
assert.equal(policy.allowsAdditionalPurchase, false);
assert.equal(getSelectableInvitationThemeKeys().includes(themeKey), false);

const pagePath = path.resolve(
  process.cwd(),
  'src/app/_components/public-invitations/wedding/gyeol/Page.tsx'
);
const cssPath = path.resolve(
  process.cwd(),
  'src/app/_components/public-invitations/wedding/WeddingBase.module.css'
);
assert.equal(existsSync(pagePath), true, 'GYEOL must own a dedicated page.');
assert.equal(existsSync(cssPath), true, 'GYEOL must own dedicated styles.');

const wrapper = readFileSync(pagePath, 'utf8');
assert.match(wrapper, /<WeddingBase \{\.\.\.props\} theme="gyeol"/);
const pageSource = readFileSync(path.resolve(process.cwd(), 'src/app/_components/public-invitations/wedding/WeddingBase.tsx'), 'utf8');
const cssSource = readFileSync(cssPath, 'utf8');
const registrySource = readFileSync(
  path.resolve(process.cwd(), 'src/app/_components/themeRenderers/registry.ts'),
  'utf8'
);

assert.match(registrySource, /key:\s*['"]gyeol['"][\s\S]*?component:\s*GyeolPage/);
assert.match(pageSource, /useImmediateWeddingPageReveal\(state\)/);
assert.match(pageSource, /<PublicInvitationDateFeature/);
assert.match(pageSource, /<WeddingStoredContent/);
assert.match(pageSource, /<WeddingGallery/);
assert.match(pageSource, /<GiftInfoThemed/);
assert.match(pageSource, /<GuestbookThemed/);

const sectionPositions = [
  'invitation',
  'contact',
  'gallery',
  'schedule',
  'gift',
  'guestbook',
].map((section) => pageSource.indexOf(`data-wedding-section="${section}"`));
assert.equal(sectionPositions.every((position) => position >= 0), true);
assert.match(pageSource, /\{gallery\}/);
assert.match(pageSource, /data-wedding-section="ceremony"/);
assert.match(
  pageSource,
  /const showCalendar = features\.showCountdown\s*&&\s*Number\.isFinite\(calendarInstant\.getTime\(\)\)\s*&&\s*Number\.isFinite\(state\.weddingDate\.getTime\(\)\)/,
  'The calendar disclosure requires countdown support and a valid wedding date.'
);
assert.match(pageSource, /!isBase\s*&&\s*showCalendar\s*\?\s*<details\b/,
  'The GYEOL design keeps its calendar disclosure.');

assert.doesNotMatch(
  cssSource
    .replace(/\.heroCopy\s*\{[^}]*\}/s, '')
    .replace(/\.page\[data-design='romantic'\] \.storyPhoto figcaption\s*\{[^}]*\}/g, ''),
  /(?:linear|radial|conic)-gradient/,
  'Only photographic covers and romantic photo captions may use a contrast scrim; GYEOL sections remain flat.'
);
assert.doesNotMatch(cssSource, /box-shadow/);
assert.doesNotMatch(cssSource, /border-radius:\s*999px/);
assert.match(cssSource, /min-height:\s*44px/);
assert.match(cssSource, /:focus-visible/);
assert.match(cssSource, /@media\s*\(prefers-reduced-motion:\s*reduce\)/);
assert.match(
  cssSource,
  /scrollbar-color:\s*var\(--ink\)\s+var\(--paper\)/,
  'GYEOL must theme the document scrollbar with its own paper and ink colors.'
);
const coverSource = readFileSync(path.resolve(process.cwd(), 'src/app/_components/public-invitations/wedding/WeddingCover.tsx'), 'utf8');
assert.match(coverSource, /theme === 'gyeol'/);
assert.match(coverSource, /styles\.traditional/);
console.log('GYEOL theme registry behavior passed.');
