import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path: string) => readFileSync(path, 'utf8');
const base = read('src/app/_components/public-invitations/wedding/WeddingBase.module.css');
const cover = read('src/app/_components/public-invitations/wedding/WeddingCover.module.css');
const sampleRoute = read('src/app/sample-invitation/page.tsx');
const samplePage = read('src/app/sample-invitation/SampleInvitation.tsx');

assert.match(cover, /\.masthead strong \{[^}]*Times New Roman/);
assert.match(cover, /\.garden::before \{[^}]*garden-eucalyptus\.webp/);
assert.match(base, /\.page\[data-design='magazine'\] \.ceremonySection \{[^}]*background: white/);
assert.match(base, /\.page\[data-design='garden'\] \.ceremonySection \{[^}]*background: #354d3e/);
assert.match(base, /counter-increment: part/);
assert.match(base, /\.transportSection \.sectionLabel \{ display: none/);
assert.match(sampleRoute, /query.theme \?\? query.qaTheme/);
assert.match(sampleRoute, /isWeddingInvitationThemeKey\(selection\) \? selection : 'simple'/);
assert.match(samplePage, /WEDDING_INVITATION_THEME_KEYS.map/);
assert.match(samplePage, /!embedded \? <nav/);
assert.match(samplePage, /sampleMap=\{qaUI07 && qaUI07Map === 'off'/);
console.log('Magazine and garden calendar contrast and isolated sample routes passed');
